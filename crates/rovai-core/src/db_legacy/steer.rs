use super::*;
use crate::db::steer::{has_unique_columns, input_identity_schema_matches, schema};

pub(super) use crate::db::steer::retained_schema_matches;
const MAIN_VERSIONS: &str = "29, 30, 31, 32, 33, 34, 35, 36, 37, 38)";

const VERSIONS: &str = "29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39)";

const MAIN_INPUT: &str = "29, 30, 31, 32, 33, 34, 36, 38)";

const INPUT: &str = "29, 30, 31, 32, 33, 34, 36, 37, 38, 39)";

/// Main's pre-Steer shape must contain none of the collided branch's input additions.
pub(super) fn pre_steer_schema_matches(c: &Connection) -> bool {
    message_senders::schema_matches(c)
        && has_unique_columns(c, "context_manifest", "agent_run_id")
        && has_unique_columns(c, "runtime_input_delivery", "agent_run_id,execution_epoch")
        && c.query_row("SELECT NOT EXISTS(SELECT 1 FROM pragma_table_info('context_manifest') WHERE name='source_delivery_id')
            AND NOT EXISTS(SELECT 1 FROM pragma_table_info('runtime_input_delivery') WHERE name IN ('input_kind','input_sequence'))
            AND NOT EXISTS(SELECT 1 FROM pragma_table_info('camp_message_delivery') WHERE name IN ('requested_mode','target_execution_epoch'))
            AND NOT EXISTS(SELECT 1 FROM sqlite_master WHERE name IN ('context_manifest_initial_run','context_manifest_source_delivery','runtime_input_initial_native_identity',
                'agent_run_input_v37_only_insert','agent_run_input_v39_only_insert','context_manifest_v37_only_insert','context_manifest_v39_only_insert',
                'context_manifest_source_immutable','runtime_input_source_immutable','runtime_input_source_insert'))", [], |r| r.get::<_,bool>(0)).unwrap_or(false)
}

/// The old branch's 199 is NOT main's 199. Identify the known structure too.
pub(super) fn legacy_schema_matches(c: &Connection) -> bool {
    input_identity_schema_matches(c) && c.query_row("SELECT count(*)=6 FROM sqlite_master WHERE type='trigger' AND name IN
        ('agent_run_input_v37_only_insert','context_manifest_v37_only_insert','context_manifest_source_immutable',
         'runtime_input_source_immutable','runtime_input_source_insert','agent_run_claim_context_immutable')", [], |r|r.get::<_,bool>(0)).unwrap_or(false)
        && schema(c,"table","context_manifest").is_ok_and(|s|s.contains("context_manifest_version = 37 AND formatter_version = 37 AND run_facts_schema_version = 10") && !s.contains("agent_run_id TEXT NOT NULL UNIQUE"))
}

pub(super) fn schema_matches(c: &Connection) -> bool {
    retained_schema_matches(c)
        && c.query_row(
            "SELECT count(*)=2 FROM sqlite_master WHERE type='trigger' AND name IN
            ('agent_run_input_v39_only_insert','context_manifest_v39_only_insert')",
            [],
            |r| r.get::<_, bool>(0),
        )
        .unwrap_or(false)
}

fn clause(sql: &str, prefix: &str) -> Result<String> {
    let start = sql
        .find(prefix)
        .with_context(|| format!("Missing migration clause: {prefix}"))?;
    let end = start
        + sql[start..]
            .find("\n OR\n")
            .context("Missing migration clause boundary")?;
    Ok(sql[start..end].to_owned())
}

fn facts(base: &str, version: i64, facts: i64) -> String {
    base.replace("= 36", &format!("= {version}"))
        .replace("schema_version = 9", &format!("schema_version = {facts}"))
}

fn public_admission(base: &str, version: i64, profile: i64, facts: i64) -> String {
    base.replace("= 36", &format!("= {version}"))
        .replace("IS NOT 36", &format!("IS NOT {version}"))
        .replace(
            "profile_version = 13",
            &format!("profile_version = {profile}"),
        )
        .replace("schema_version = 9", &format!("schema_version = {facts}"))
}

const NON_BATCH: &str = "(NEW.context_manifest_version = 37 AND NEW.formatter_version = 37 AND NEW.run_facts_schema_version = 6 AND NEW.context_delivery_profile_version = 12 AND EXISTS(SELECT 1 FROM agent_run AS run WHERE run.id=NEW.agent_run_id AND run.invocation_kind <> 'batch'))";

const STEER_ADMISSION: &str = "(NEW.source_delivery_id IS NOT NULL AND NEW.context_manifest_version IN (37,39)
    AND NEW.formatter_version=NEW.context_manifest_version AND NEW.run_facts_schema_version=10 AND NEW.context_delivery_profile_version=14
    AND EXISTS(SELECT 1 FROM camp_message_delivery d JOIN camp_message m ON m.id=d.message_id
        JOIN agent_run r ON r.id=d.claimed_agent_run_id WHERE d.id=NEW.source_delivery_id
        AND d.status='claimed' AND d.requested_mode='steer' AND m.author_type='user'
        AND r.id=NEW.agent_run_id AND r.invocation_kind='batch' AND r.execution_epoch=d.target_execution_epoch
        AND r.status IN ('running','waiting') AND r.cancel_requested_at IS NULL
        AND json_array_length(NEW.raw_message_refs_json)=1 AND json_extract(NEW.raw_message_refs_json,'$[0].entityId')=m.id))";

fn guard_tail(sql: &str, legacy: bool) -> Result<String> {
    let start = sql
        .find("(NEW.context_manifest_version = 36")
        .context("Missing v36 guard")?;
    let tail = sql[start..].to_owned();
    Ok(if legacy {
        tail.replacen(")) BEGIN SELECT", "BEGIN SELECT", 1)
    } else {
        tail
    })
}

pub(super) fn migrate(database: &mut Database) -> Result<()> {
    database
        .connection
        .execute_batch("PRAGMA foreign_keys=OFF;")?;
    let result = (|| -> Result<()> {
        let tx = database
            .connection
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        anyhow::ensure!(
            matches!(classify_database_contract(&tx)?, DatabaseContractClassification::SupportedMigrationSource(ref m) if m.projection_schema_version==153),
            "Steer convergence requires a recognized schema 153 source"
        );
        if schema_matches(&tx) {
            // Mission 064 already has Steer under 203; add main's compact format only.
            if !compact_execution::schema_matches(&tx)? {
                compact_execution::apply_schema(&tx)?;
            }
        } else {
            let legacy = legacy_schema_matches(&tx);
            anyhow::ensure!(
                legacy || message_senders::schema_matches(&tx),
                "Unrecognized migration 199 source"
            );
            if !legacy {
                tx.execute_batch("ALTER TABLE context_manifest ADD COLUMN source_delivery_id TEXT REFERENCES camp_message_delivery(id);
                ALTER TABLE runtime_input_delivery ADD COLUMN input_kind TEXT NOT NULL DEFAULT 'start' CHECK(input_kind IN ('start','steer'));
                ALTER TABLE runtime_input_delivery ADD COLUMN input_sequence INTEGER NOT NULL DEFAULT 0 CHECK(input_sequence>=0);
                ALTER TABLE camp_message_delivery ADD COLUMN requested_mode TEXT NOT NULL DEFAULT 'start' CHECK(requested_mode IN ('start','steer'));
                ALTER TABLE camp_message_delivery ADD COLUMN target_execution_epoch INTEGER CHECK(target_execution_epoch>0);")?;
            }
            let old = schema(&tx, "table", "context_manifest")?;
            let base = clause(
                &old,
                "(context_manifest_version = 36 AND formatter_version = 36 AND run_facts_schema_version = 9 AND",
            )?;
            let extra = if legacy {
                vec![
                    facts(&base, 37, 6),
                    facts(&base, 38, 9),
                    facts(&base, 39, 10),
                ]
            } else {
                vec![facts(&base, 37, 10), facts(&base, 39, 10)]
            };
            let old_versions = if legacy {
                "29, 30, 31, 32, 33, 34, 35, 36, 37)"
            } else {
                MAIN_VERSIONS
            };
            anyhow::ensure!(
                old.contains(old_versions),
                "Unexpected Manifest source versions"
            );
            let manifest = replacement_table_schema_v171(old, "context_manifest")
                .replace(
                    "agent_run_id TEXT NOT NULL UNIQUE",
                    "agent_run_id TEXT NOT NULL",
                )
                .replace(old_versions, VERSIONS)
                .replace(
                    "run_facts_schema_version IN (1, 2, 3, 4, 5, 6, 7, 8, 9)",
                    "run_facts_schema_version IN (1, 2, 3, 4, 5, 6, 7, 8, 9, 10)",
                )
                .replace(
                    "profile_version IN (4, 5, 6, 7, 8, 9, 10, 11, 12, 13)",
                    "profile_version IN (4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14)",
                )
                .replace(&base, &format!("{}\n OR\n {base}", extra.join("\n OR\n ")));
            let old_guard_name = if legacy {
                "context_manifest_v37_only_insert"
            } else {
                "context_manifest_v38_only_insert"
            };
            let old_guard = schema(&tx, "trigger", old_guard_name)?;
            let admission = clause(&old_guard, "(NEW.context_manifest_version = 36")?;
            let additions = [
                public_admission(&admission, 37, 14, 10),
                public_admission(&admission, 38, 13, 9),
                public_admission(&admission, 39, 14, 10),
                NON_BATCH.to_owned(),
            ]
            .join("\n OR\n ");
            let tail =
                guard_tail(&old_guard, legacy)?.replacen("BEGIN SELECT", ")) BEGIN SELECT", 1);
            let guard = format!(
                "CREATE TRIGGER context_manifest_v39_only_insert BEFORE INSERT ON context_manifest WHEN NOT ({STEER_ADMISSION} OR (NEW.source_delivery_id IS NULL AND ({additions} OR {tail}"
            );
            let profile=schema(&tx,"trigger","context_manifest_quote_profile_insert")?
            .replacen("WHEN NOT (","WHEN NOT ((NEW.context_manifest_version IN (37,39) AND NEW.context_delivery_profile_version=14) OR (NEW.context_manifest_version=37 AND NEW.context_delivery_profile_version=12) OR (NEW.context_manifest_version=38 AND NEW.context_delivery_profile_version=13) OR ",1);
            rebuild_table_v171(
                &tx,
                "context_manifest",
                &manifest,
                &[],
                &[old_guard_name, "context_manifest_quote_profile_insert"],
            )?;
            tx.execute_batch(&guard)?;
            tx.execute_batch(&profile)?;
            if !legacy {
                tx.execute_batch("CREATE UNIQUE INDEX context_manifest_initial_run ON context_manifest(agent_run_id) WHERE source_delivery_id IS NULL;
                CREATE UNIQUE INDEX context_manifest_source_delivery ON context_manifest(source_delivery_id) WHERE source_delivery_id IS NOT NULL;
                CREATE TRIGGER context_manifest_source_immutable BEFORE UPDATE OF source_delivery_id ON context_manifest BEGIN SELECT RAISE(ABORT,'Manifest source is immutable'); END;")?;
            }
            let old_input = if legacy {
                "29, 30, 31, 32, 33, 34, 36, 37)"
            } else {
                MAIN_INPUT
            };
            let input = replacement_table_schema_v171(
                schema(&tx, "table", "agent_run_input")?,
                "agent_run_input",
            )
            .replace(old_input, INPUT);
            rebuild_table_v171(
                &tx,
                "agent_run_input",
                &input,
                &[],
                &[if legacy {
                    "agent_run_input_v37_only_insert"
                } else {
                    "agent_run_input_v38_only_insert"
                }],
            )?;
            tx.execute_batch("CREATE TRIGGER agent_run_input_v39_only_insert BEFORE INSERT ON agent_run_input WHEN NEW.context_manifest_version IS NOT 39 BEGIN SELECT RAISE(ABORT,'new public Thread AgentRunInput must use ContextManifest v39'); END;")?;
            let attachment = schema(
                &tx,
                "trigger",
                "runtime_input_delivery_attachment_auth_insert",
            )?
            .replace(old_versions, VERSIONS);
            if legacy {
                tx.execute_batch("DROP TRIGGER runtime_input_delivery_attachment_auth_insert;")?;
            } else {
                let old = schema(&tx, "table", "runtime_input_delivery")?;
                anyhow::ensure!(
                    old.contains("UNIQUE(agent_run_id, execution_epoch)"),
                    "Missing initial input uniqueness"
                );
                let input=replacement_table_schema_v171(old,"runtime_input_delivery").replace("UNIQUE(agent_run_id, execution_epoch)","UNIQUE(context_manifest_id, execution_epoch), UNIQUE(agent_run_id, execution_epoch, input_sequence)");
                let index:String=tx.query_row("SELECT il.name FROM pragma_index_list('runtime_input_delivery') il WHERE il.[unique]=1 AND (SELECT group_concat(name,',') FROM pragma_index_info(il.name))='native_binding_id,native_input_id' LIMIT 1",[],|r|r.get(0))?;
                rebuild_table_v171(
                    &tx,
                    "runtime_input_delivery",
                    &input,
                    &[],
                    &["runtime_input_delivery_attachment_auth_insert", &index],
                )?;
                tx.execute_batch("CREATE UNIQUE INDEX runtime_input_initial_native_identity ON runtime_input_delivery(native_binding_id,native_input_id) WHERE native_input_id IS NOT NULL AND input_kind='start';
                CREATE TRIGGER runtime_input_source_insert BEFORE INSERT ON runtime_input_delivery
                WHEN NOT EXISTS(SELECT 1 FROM context_manifest m WHERE m.id=NEW.context_manifest_id AND m.agent_run_id=NEW.agent_run_id
                    AND ((m.source_delivery_id IS NULL AND NEW.input_kind='start' AND NEW.input_sequence=0)
                    OR (m.source_delivery_id IS NOT NULL AND NEW.input_kind='steer' AND NEW.input_sequence>0
                        AND EXISTS(SELECT 1 FROM camp_message_delivery d WHERE d.id=m.source_delivery_id AND d.claimed_agent_run_id=NEW.agent_run_id AND d.target_execution_epoch=NEW.execution_epoch AND d.status='claimed'))))
                BEGIN SELECT RAISE(ABORT,'Runtime input source does not match its Manifest'); END;
                CREATE TRIGGER runtime_input_source_immutable BEFORE UPDATE OF input_kind,input_sequence,context_manifest_id ON runtime_input_delivery BEGIN SELECT RAISE(ABORT,'Runtime input source is immutable'); END;")?;
            }
            tx.execute_batch(&attachment)?;
        }
        tx.execute_batch("INSERT INTO schema_migration VALUES(204,datetime('now')); UPDATE rovai_data_contract SET projection_schema_version=154,updated_at=datetime('now') WHERE singleton=1;")?;
        validate_migration_foreign_keys(
            &tx,
            &[
                "context_manifest",
                "agent_run_input",
                "runtime_input_delivery",
                "camp_message_delivery",
            ],
        )?;
        anyhow::ensure!(
            matches!(
                classify_database_contract(&tx)?,
                DatabaseContractClassification::Current(_)
                    | DatabaseContractClassification::SupportedMigrationSource(_)
            ),
            "Steer convergence admission failed"
        );
        tx.commit()?;
        Ok(())
    })();
    let restored = database.connection.execute_batch("PRAGMA foreign_keys=ON;");
    result?;
    restored?;
    Ok(())
}
