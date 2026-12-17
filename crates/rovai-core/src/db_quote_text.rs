//! Admit new context projections without rewriting frozen inputs.
use super::*;

const OLD_VERSIONS: &str = "38, 39, 40, 41, 42)";
const VERSIONS: &str = "38, 39, 40, 41, 42, 43, 44)";
const EDITED_VERSIONS: &str = "38, 39, 40, 41, 42, 43, 44, 45)";
const INPUT_VERSIONS: &str = "38, 39, 40, 43)";
const EDITED_INPUT_VERSIONS: &str = "38, 39, 40, 43, 45)";
const EDITED_PROFILE: &str =
    "(NEW.context_manifest_version=45 AND NEW.context_delivery_profile_version=15) OR ";
const PROFILE: &str = "(NEW.context_manifest_version=43 AND NEW.context_delivery_profile_version=15) OR (NEW.context_manifest_version=44 AND NEW.context_delivery_profile_version=16) OR ";
const NON_BATCH: &str = "(NEW.source_delivery_id IS NULL AND NEW.context_manifest_version = 44 AND NEW.formatter_version = 44 AND NEW.run_facts_schema_version = 13 AND NEW.context_delivery_profile_version = 16 AND EXISTS(SELECT 1 FROM agent_run r WHERE r.id=NEW.agent_run_id AND r.invocation_kind<>'batch')) OR ";

const DEDUP_VERSIONS: &str = "38, 39, 40, 41, 42, 43, 44, 45, 47, 48)";
const DEDUP_INPUT_VERSIONS: &str = "38, 39, 40, 43, 45, 48)";
const EDITED_FACTS_VERSIONS: &str = "10, 11, 12, 13, 14)";
const DEDUP_FACTS_VERSIONS: &str = "10, 11, 12, 13, 14, 16, 17)";
const DEDUP_PROFILE: &str = "(NEW.context_manifest_version=47 AND NEW.context_delivery_profile_version=16) OR (NEW.context_manifest_version=48 AND NEW.context_delivery_profile_version=15) OR ";
const ROUTING_VERSIONS: &str = "38, 39, 40, 41, 42, 43, 44, 45, 47, 48, 49)";
const ROUTING_INPUT_VERSIONS: &str = "38, 39, 40, 43, 45, 48, 49)";
const ROUTING_PROFILE: &str =
    "(NEW.context_manifest_version=49 AND NEW.context_delivery_profile_version=15) OR ";

const CROSS_THREAD_VERSIONS: &str = "38, 39, 40, 41, 42, 43, 44, 45, 47, 48, 49, 50)";
const CROSS_THREAD_INPUT_VERSIONS: &str = "38, 39, 40, 43, 45, 48, 49, 50)";
const CROSS_THREAD_PROFILE: &str =
    "(NEW.context_manifest_version=50 AND NEW.context_delivery_profile_version=15) OR ";

const NOTE_VERSIONS: &str = "38, 39, 40, 41, 42, 43, 44, 45, 47, 48, 49, 50, 51, 52)";
const NOTE_INPUT_VERSIONS: &str = "38, 39, 40, 43, 45, 48, 49, 50, 51)";
const NOTE_PROFILE: &str = "(NEW.context_manifest_version=51 AND NEW.context_delivery_profile_version=15) OR (NEW.context_manifest_version=52 AND NEW.context_delivery_profile_version=16) OR ";

const GUEST_VERSIONS: &str = "38, 39, 40, 41, 42, 43, 44, 45, 47, 48, 49, 50, 51, 52, 53, 54)";
const GUEST_INPUT_VERSIONS: &str = "38, 39, 40, 43, 45, 48, 49, 50, 51, 53)";
const GUEST_PROFILE: &str = "(NEW.context_manifest_version=53 AND NEW.context_delivery_profile_version=15) OR (NEW.context_manifest_version=54 AND NEW.context_delivery_profile_version=16) OR ";

fn schema(c: &Connection, kind: &str, name: &str) -> rusqlite::Result<String> {
    c.query_row(
        "SELECT sql FROM sqlite_master WHERE type=?1 AND name=?2",
        params![kind, name],
        |r| r.get(0),
    )
}
fn clause(sql: &str, prefix: &str) -> Result<String> {
    let start = sql
        .find(prefix)
        .context("Missing quote format migration clause")?;
    let end = start
        + sql[start..]
            .find("\n OR\n")
            .context("Missing quote format clause boundary")?;
    Ok(sql[start..end].to_owned())
}
fn additions(guard: &str) -> Result<String> {
    let batch = clause(guard, "(NEW.context_manifest_version = 36")?
        .replace("= 36", "= 43")
        .replace("IS NOT 36", "IS NOT 43")
        .replace("profile_version = 13", "profile_version = 15")
        .replace("schema_version = 9", "schema_version = 11");
    let start = guard
        .find("(NEW.source_delivery_id IS NOT NULL AND NEW.context_manifest_version = 40")
        .context("Missing Steer admission")?;
    let end = start
        + guard[start..]
            .find(" OR (NEW.source_delivery_id IS NULL")
            .context("Missing Steer boundary")?;
    let steer = guard[start..end].replace("= 40", "= 43");
    Ok(format!(
        "{NON_BATCH}{steer} OR (NEW.source_delivery_id IS NULL AND {batch}) OR "
    ))
}

pub(super) fn schema_matches(c: &Connection, projection_version: i64) -> rusqlite::Result<bool> {
    let edited_messages = projection_version >= 182;
    let context_dedup = projection_version >= 192;
    let message_routing = projection_version >= 194;
    let cross_thread = projection_version >= 195;
    let notes = projection_version >= 196;
    let guests = projection_version >= 197;
    let (versions, input_guard, input_versions) = if guests {
        (GUEST_VERSIONS, "IS NOT 53", GUEST_INPUT_VERSIONS)
    } else if notes {
        (NOTE_VERSIONS, "IS NOT 51", NOTE_INPUT_VERSIONS)
    } else if cross_thread {
        (
            CROSS_THREAD_VERSIONS,
            "IS NOT 50",
            CROSS_THREAD_INPUT_VERSIONS,
        )
    } else if message_routing {
        (ROUTING_VERSIONS, "IS NOT 49", ROUTING_INPUT_VERSIONS)
    } else if context_dedup {
        (DEDUP_VERSIONS, "IS NOT 48", DEDUP_INPUT_VERSIONS)
    } else if edited_messages {
        (EDITED_VERSIONS, "IS NOT 45", EDITED_INPUT_VERSIONS)
    } else {
        (VERSIONS, "IS NOT 43", INPUT_VERSIONS)
    };
    Ok(schema(c,"table","context_manifest").is_ok_and(|s|s.contains(versions)
        && s.contains("context_manifest_version = 43 AND formatter_version = 43 AND run_facts_schema_version = 11")
        && s.contains("context_manifest_version = 44 AND formatter_version = 44 AND run_facts_schema_version = 13")
        && (!edited_messages || s.contains("context_manifest_version = 45 AND formatter_version = 45 AND run_facts_schema_version = 14"))
        && (!context_dedup || (s.contains(DEDUP_FACTS_VERSIONS)
            && s.contains("context_manifest_version = 47 AND formatter_version = 47 AND run_facts_schema_version = 16")
            && s.contains("context_manifest_version = 48 AND formatter_version = 48 AND run_facts_schema_version = 17")))
        && (!guests || (s.contains("context_manifest_version = 53 AND formatter_version = 53 AND run_facts_schema_version = 17")
            && s.contains("context_manifest_version = 54 AND formatter_version = 54 AND run_facts_schema_version = 16")))
        && (!notes || (s.contains("context_manifest_version = 51 AND formatter_version = 51 AND run_facts_schema_version = 17")
            && s.contains("context_manifest_version = 52 AND formatter_version = 52 AND run_facts_schema_version = 16")))
        && (!cross_thread || s.contains("context_manifest_version = 50 AND formatter_version = 50 AND run_facts_schema_version = 17"))
        && (!message_routing || s.contains("context_manifest_version = 49 AND formatter_version = 49 AND run_facts_schema_version = 17")))
        && schema(c,"trigger","context_manifest_v40_only_insert").is_ok_and(|s|
            s.contains(NON_BATCH)
                && (!context_dedup || dedup_admission(&s).is_ok_and(|admission| s.contains(&admission)))
                && (!message_routing || routing_admission(&s,49).is_ok_and(|admission| s.contains(&admission)))
                && (!guests || routing_admission(&s,53).is_ok_and(|admission| s.contains(&admission)))
                && (!notes || routing_admission(&s,51).is_ok_and(|admission| s.contains(&admission)))
                && (!cross_thread || routing_admission(&s,50).is_ok_and(|admission| s.contains(&admission))))
        && schema(c,"trigger","context_manifest_quote_profile_insert")
            .is_ok_and(|s|s.contains(PROFILE) && (!edited_messages || s.contains(EDITED_PROFILE))
                && (!context_dedup || s.contains(DEDUP_PROFILE))
                && (!message_routing || s.contains(ROUTING_PROFILE)) && (!cross_thread || s.contains(CROSS_THREAD_PROFILE)) && (!notes || s.contains(NOTE_PROFILE))
                && (!guests || s.contains(GUEST_PROFILE)))
        && schema(c,"trigger","agent_run_input_v40_only_insert").is_ok_and(|s|s.contains(input_guard))
        && schema(c,"table","agent_run_input").is_ok_and(|s|s.contains(input_versions))
        && (!context_dedup || schema(c,"trigger","runtime_input_delivery_attachment_auth_insert")
            .is_ok_and(|s|s.contains(versions))))
}

fn rewrite(tx: &Transaction<'_>, reverse: bool) -> Result<()> {
    let mut manifest = schema(tx, "table", "context_manifest")?;
    for (old, new) in [(40, 43), (42, 44)] {
        let base = clause(&manifest, &format!("(context_manifest_version = {old} AND"))?;
        let next = base.replace(&format!("= {old}"), &format!("= {new}"));
        manifest = if reverse {
            manifest.replace(&format!("{next}\n OR\n "), "")
        } else {
            manifest.replace(&base, &format!("{next}\n OR\n {base}"))
        };
    }
    let (from, to) = if reverse {
        (VERSIONS, OLD_VERSIONS)
    } else {
        (OLD_VERSIONS, VERSIONS)
    };
    manifest = manifest.replace(from, to);
    let mut guard = schema(tx, "trigger", "context_manifest_v40_only_insert")?;
    let added = additions(&guard)?;
    guard = if reverse {
        guard.replace(&added, "")
    } else {
        guard.replacen("WHEN NOT (", &format!("WHEN NOT ({added}"), 1)
    };
    let profile = schema(tx, "trigger", "context_manifest_quote_profile_insert")?;
    let profile = if reverse {
        profile.replace(PROFILE, "")
    } else {
        profile.replacen("WHEN NOT (", &format!("WHEN NOT ({PROFILE}"), 1)
    };
    let input = schema(tx, "table", "agent_run_input")?.replace(
        if reverse {
            INPUT_VERSIONS
        } else {
            "38, 39, 40)"
        },
        if reverse {
            "38, 39, 40)"
        } else {
            INPUT_VERSIONS
        },
    );
    let input_guard = schema(tx, "trigger", "agent_run_input_v40_only_insert")?
        .replace(
            if reverse { "IS NOT 43" } else { "IS NOT 40" },
            if reverse { "IS NOT 40" } else { "IS NOT 43" },
        )
        .replace(
            if reverse {
                "use ContextManifest v43"
            } else {
                "use ContextManifest v40"
            },
            if reverse {
                "use ContextManifest v40"
            } else {
                "use ContextManifest v43"
            },
        );
    let attachment = schema(
        tx,
        "trigger",
        "runtime_input_delivery_attachment_auth_insert",
    )?
    .replace(from, to);
    install_context_constraints(
        tx,
        manifest,
        input,
        [guard, profile, input_guard, attachment],
    )
}

fn install_context_constraints(
    tx: &Transaction<'_>,
    manifest: String,
    input: String,
    [guard, profile, input_guard, attachment]: [String; 4],
) -> Result<()> {
    rebuild_table_v171(
        tx,
        "context_manifest",
        &replacement_table_schema_v171(manifest, "context_manifest"),
        &[],
        &[
            "context_manifest_v40_only_insert",
            "context_manifest_quote_profile_insert",
        ],
    )?;
    rebuild_table_v171(
        tx,
        "agent_run_input",
        &replacement_table_schema_v171(input, "agent_run_input"),
        &[],
        &["agent_run_input_v40_only_insert"],
    )?;
    tx.execute_batch(&guard)?;
    tx.execute_batch(&profile)?;
    tx.execute_batch(&input_guard)?;
    tx.execute_batch("DROP TRIGGER runtime_input_delivery_attachment_auth_insert;")?;
    tx.execute_batch(&attachment)?;
    Ok(())
}

fn rewrite_edited_messages(tx: &Transaction<'_>, reverse: bool) -> Result<()> {
    let replace = |sql: String, old: &str, new: &str| {
        if reverse {
            sql.replace(new, old)
        } else {
            sql.replace(old, new)
        }
    };
    let mut manifest = schema(tx, "table", "context_manifest")?;
    let previous = clause(&manifest, "(context_manifest_version = 43 AND")?;
    let edited = previous
        .replace("= 43", "= 45")
        .replace("schema_version = 11", "schema_version = 14");
    manifest = replace(manifest, &previous, &format!("{edited}\n OR\n {previous}"));
    manifest = replace(manifest, VERSIONS, EDITED_VERSIONS);
    manifest = replace(manifest, "10, 11, 12, 13)", "10, 11, 12, 13, 14)");
    let guard = schema(tx, "trigger", "context_manifest_v40_only_insert")?;
    // Clone the existing public batch and Steer admission clauses as a pair.
    let v43 = additions(&guard)?;
    let public = v43
        .strip_prefix(NON_BATCH)
        .context("Missing public admission")?;
    let public = public
        .replace("= 43", "= 45")
        .replace("IS NOT 43", "IS NOT 45")
        .replace("schema_version = 11", "schema_version = 14")
        .replace("schema_version=11", "schema_version=14");
    let guard = replace(guard, "WHEN NOT (", &format!("WHEN NOT ({public}"));
    let profile = replace(
        schema(tx, "trigger", "context_manifest_quote_profile_insert")?,
        "WHEN NOT (",
        &format!("WHEN NOT ({EDITED_PROFILE}"),
    );
    let input = replace(
        schema(tx, "table", "agent_run_input")?,
        INPUT_VERSIONS,
        EDITED_INPUT_VERSIONS,
    );
    let input_guard = replace(
        schema(tx, "trigger", "agent_run_input_v40_only_insert")?,
        "IS NOT 43",
        "IS NOT 45",
    );
    let input_guard = replace(
        input_guard,
        "use ContextManifest v43",
        "use ContextManifest v45",
    );
    let attachment = replace(
        schema(
            tx,
            "trigger",
            "runtime_input_delivery_attachment_auth_insert",
        )?,
        VERSIONS,
        EDITED_VERSIONS,
    );
    install_context_constraints(
        tx,
        manifest,
        input,
        [guard, profile, input_guard, attachment],
    )
}

pub(super) fn migrate_edited_messages(database: &mut Database) -> Result<()> {
    database
        .connection
        .execute_batch("PRAGMA foreign_keys=OFF;")?;
    let result = (|| -> Result<()> {
        let tx = database
            .connection
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        anyhow::ensure!(
            matches!(classify_database_contract(&tx)?, DatabaseContractClassification::SupportedMigrationSource(ref m) if m.projection_schema_version == 181),
            "Edited message context requires schema 181"
        );
        rewrite_edited_messages(&tx, false)?;
        tx.execute_batch("INSERT INTO schema_migration VALUES(232,datetime('now'));
            UPDATE rovai_data_contract SET projection_schema_version=182,updated_at=datetime('now') WHERE singleton=1;")?;
        validate_migration_foreign_keys(
            &tx,
            &[
                "context_manifest",
                "agent_run_input",
                "runtime_input_delivery",
            ],
        )?;
        anyhow::ensure!(
            matches!(
                classify_database_contract(&tx)?,
                DatabaseContractClassification::Current(ref marker)
                    | DatabaseContractClassification::SupportedMigrationSource(ref marker)
                    if marker.projection_schema_version == 182
            ),
            "Edited message context schema admission failed"
        );
        tx.commit()?;
        Ok(())
    })();
    let restored = database.connection.execute_batch("PRAGMA foreign_keys=ON;");
    result?;
    restored?;
    Ok(())
}

fn dedup_public_admission(guard: &str) -> Result<String> {
    // Copy both public branches from v45 as deployed after migration 240.
    // In particular, the Steer branch accepts user and Agent authors.
    Ok(guard
        .find("(NEW.source_delivery_id IS NOT NULL AND NEW.context_manifest_version = 45")
        .and_then(|start| guard[start..].split_once(&format!(" OR {NON_BATCH}")))
        .map(|(public, _)| public)
        .context("Missing deployed v45 public input admission")?
        .replace("= 45", "= 48")
        .replace("IS NOT 45", "IS NOT 48")
        .replace("schema_version=14", "schema_version=17")
        .replace("schema_version = 14", "schema_version = 17"))
}

fn dedup_admission(guard: &str) -> Result<String> {
    let public = dedup_public_admission(guard)?;
    let non_batch = NON_BATCH
        .replace("= 44", "= 47")
        .replace("schema_version = 13", "schema_version = 16");
    Ok(format!("{non_batch}{public} OR "))
}

fn routing_admission(guard: &str, version: i64) -> Result<String> {
    let public = dedup_public_admission(guard)?
        .replace("= 48", &format!("= {version}"))
        .replace("IS NOT 48", &format!("IS NOT {version}"));
    if let Some((_, after)) = non_batch_formats(version) {
        let private = NON_BATCH
            .replace("= 44", &format!("= {after}"))
            .replace("schema_version = 13", "schema_version = 16");
        return Ok(format!("{private}{public} OR "));
    }
    Ok(format!("{public} OR "))
}

fn rewrite_per_run_context(tx: &Transaction<'_>, reverse: bool) -> Result<()> {
    let replace = |sql: String, old: &str, new: &str| {
        if reverse {
            sql.replace(new, old)
        } else {
            sql.replace(old, new)
        }
    };
    let mut manifest = schema(tx, "table", "context_manifest")?;
    for (old, new, old_facts, new_facts) in [(44, 47, 13, 16), (45, 48, 14, 17)] {
        let previous = clause(&manifest, &format!("(context_manifest_version = {old} AND"))?;
        let next = previous
            .replace(&format!("= {old}"), &format!("= {new}"))
            .replace(
                &format!("schema_version = {old_facts}"),
                &format!("schema_version = {new_facts}"),
            );
        manifest = replace(manifest, &previous, &format!("{next}\n OR\n {previous}"));
    }
    let manifest = replace(manifest, EDITED_VERSIONS, DEDUP_VERSIONS);
    let manifest = replace(manifest, EDITED_FACTS_VERSIONS, DEDUP_FACTS_VERSIONS);
    let guard = schema(tx, "trigger", "context_manifest_v40_only_insert")?;
    let admission = dedup_admission(&guard)?;
    let guard = replace(guard, "WHEN NOT (", &format!("WHEN NOT ({admission}"));
    let profile = replace(
        schema(tx, "trigger", "context_manifest_quote_profile_insert")?,
        "WHEN NOT (",
        &format!("WHEN NOT ({DEDUP_PROFILE}"),
    );
    let input = replace(
        schema(tx, "table", "agent_run_input")?,
        EDITED_INPUT_VERSIONS,
        DEDUP_INPUT_VERSIONS,
    );
    let input_guard = replace(
        schema(tx, "trigger", "agent_run_input_v40_only_insert")?,
        "IS NOT 45",
        "IS NOT 48",
    );
    let input_guard = replace(
        input_guard,
        "use ContextManifest v45",
        "use ContextManifest v48",
    );
    let attachment = replace(
        schema(
            tx,
            "trigger",
            "runtime_input_delivery_attachment_auth_insert",
        )?,
        EDITED_VERSIONS,
        DEDUP_VERSIONS,
    );
    install_context_constraints(
        tx,
        manifest,
        input,
        [guard, profile, input_guard, attachment],
    )
}

pub(super) fn migrate_per_run_context(database: &mut Database) -> Result<()> {
    database
        .connection
        .execute_batch("PRAGMA foreign_keys=OFF;")?;
    let result = (|| -> Result<()> {
        let tx = database
            .connection
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        anyhow::ensure!(
            matches!(classify_database_contract(&tx)?, DatabaseContractClassification::SupportedMigrationSource(ref marker) if marker.projection_schema_version == 191),
            "Per-run context migration requires schema 191"
        );
        rewrite_per_run_context(&tx, false)?;
        tx.execute_batch("INSERT INTO schema_migration VALUES(242,datetime('now'));
            UPDATE rovai_data_contract SET projection_schema_version=192,updated_at=datetime('now') WHERE singleton=1;")?;
        validate_migration_foreign_keys(
            &tx,
            &[
                "context_manifest",
                "agent_run_input",
                "runtime_input_delivery",
            ],
        )?;
        anyhow::ensure!(
            matches!(classify_database_contract(&tx)?, DatabaseContractClassification::SupportedMigrationSource(ref marker) if marker.projection_schema_version == 192),
            "Per-run context schema admission failed"
        );
        tx.commit()?;
        Ok(())
    })();
    let restored = database.connection.execute_batch("PRAGMA foreign_keys=ON;");
    result?;
    restored?;
    Ok(())
}

fn rewrite_message_routing(tx: &Transaction<'_>, version: i64, reverse: bool) -> Result<()> {
    let (old_versions, versions, old_inputs, inputs, new_profile) = match version {
        49 => (
            DEDUP_VERSIONS,
            ROUTING_VERSIONS,
            DEDUP_INPUT_VERSIONS,
            ROUTING_INPUT_VERSIONS,
            ROUTING_PROFILE,
        ),
        50 => (
            ROUTING_VERSIONS,
            CROSS_THREAD_VERSIONS,
            ROUTING_INPUT_VERSIONS,
            CROSS_THREAD_INPUT_VERSIONS,
            CROSS_THREAD_PROFILE,
        ),
        51 => (
            CROSS_THREAD_VERSIONS,
            NOTE_VERSIONS,
            CROSS_THREAD_INPUT_VERSIONS,
            NOTE_INPUT_VERSIONS,
            NOTE_PROFILE,
        ),
        53 => (
            NOTE_VERSIONS,
            GUEST_VERSIONS,
            NOTE_INPUT_VERSIONS,
            GUEST_INPUT_VERSIONS,
            GUEST_PROFILE,
        ),
        _ => anyhow::bail!("Unsupported public message format {version}"),
    };
    let old = previous_public_format(version);
    let replace = |sql: String, old: &str, new: &str| {
        if reverse {
            sql.replace(new, old)
        } else {
            sql.replace(old, new)
        }
    };
    let manifest = schema(tx, "table", "context_manifest")?;
    let previous = clause(&manifest, &format!("(context_manifest_version = {old} AND"))?;
    let next = previous.replace(&format!("= {old}"), &format!("= {version}"));
    let mut manifest = replace(manifest, &previous, &format!("{next}\n OR\n {previous}"));
    if let Some((before, after)) = non_batch_formats(version) {
        let private = clause(
            &manifest,
            &format!("(context_manifest_version = {before} AND"),
        )?;
        let next = private.replace(&format!("= {before}"), &format!("= {after}"));
        manifest = replace(manifest, &private, &format!("{next}\n OR\n {private}"));
    }
    let manifest = replace(manifest, old_versions, versions);
    let guard = schema(tx, "trigger", "context_manifest_v40_only_insert")?;
    let admission = routing_admission(&guard, version)?;
    let guard = replace(guard, "WHEN NOT (", &format!("WHEN NOT ({admission}"));
    let profile = replace(
        schema(tx, "trigger", "context_manifest_quote_profile_insert")?,
        "WHEN NOT (",
        &format!("WHEN NOT ({new_profile}"),
    );
    let input = replace(schema(tx, "table", "agent_run_input")?, old_inputs, inputs);
    let input_guard = replace(
        schema(tx, "trigger", "agent_run_input_v40_only_insert")?,
        &format!("IS NOT {old}"),
        &format!("IS NOT {version}"),
    );
    let input_guard = replace(
        input_guard,
        &format!("use ContextManifest v{old}"),
        &format!("use ContextManifest v{version}"),
    );
    let attachment = replace(
        schema(
            tx,
            "trigger",
            "runtime_input_delivery_attachment_auth_insert",
        )?,
        old_versions,
        versions,
    );
    install_context_constraints(
        tx,
        manifest,
        input,
        [guard, profile, input_guard, attachment],
    )
}

// Keep migration 175 intact. Only 245 can reference origin_camp_id.
pub(crate) fn rewrite_notification_round_triggers(
    tx: &Transaction<'_>,
    reverse: bool,
) -> Result<()> {
    let user_root =
        "(SELECT min(id) FROM messages WHERE author_type IN ('user','external_principal'))";
    let cross_thread_root = format!(
        "COALESCE({user_root}, (SELECT min(id) FROM messages WHERE origin_camp_id IS NOT NULL))"
    );
    // A Steer can settle last. With no batch recipient, recheck the sender's round.
    let claimed =
        "INSERT OR IGNORE INTO notification_round_probe VALUES(NEW.claimed_agent_run_id);";
    let recheck_inputs = format!(
        "{claimed}
         INSERT OR IGNORE INTO notification_round_probe
         SELECT run_id FROM (
             SELECT COALESCE(
                 (SELECT agent_run_id FROM agent_run_input WHERE message_id=NEW.message_id LIMIT 1),
                 (SELECT source_agent_run_id FROM camp_message WHERE id=NEW.message_id)
             ) AS run_id
             WHERE NOT EXISTS (
                 SELECT 1 FROM agent_run_input
                 WHERE message_id=NEW.message_id AND agent_run_id=NEW.claimed_agent_run_id
             )
         ) WHERE run_id IS NOT NULL;"
    );
    for (name, old, new) in [
        (
            "notification_round_check",
            user_root,
            cross_thread_root.as_str(),
        ),
        (
            "notification_round_delivery_terminal",
            claimed,
            recheck_inputs.as_str(),
        ),
    ] {
        let trigger = schema(tx, "trigger", name)?;
        let (old, new) = if reverse { (new, old) } else { (old, new) };
        anyhow::ensure!(
            trigger.matches(old).count() == 1,
            "Unexpected {name} trigger"
        );
        tx.execute_batch(&format!("DROP TRIGGER {name}"))?;
        tx.execute_batch(&trigger.replacen(old, new, 1))?;
    }
    Ok(())
}

// Format 52 is reserved for non-batch inputs in v0.5.25.
fn previous_public_format(version: i64) -> i64 {
    if version == 53 { 51 } else { version - 1 }
}

fn non_batch_formats(version: i64) -> Option<(i64, i64)> {
    match version {
        51 => Some((47, 52)),
        53 => Some((52, 54)),
        _ => None,
    }
}

fn public_message_versions(version: i64) -> Result<(i64, i64)> {
    match version {
        49 => Ok((244, 194)),
        50 => Ok((245, 195)),
        51 => Ok((246, 196)),
        53 => Ok((247, 197)),
        _ => anyhow::bail!("Unsupported public message format {version}"),
    }
}

pub(super) fn migrate_message_routing(database: &mut Database, version: i64) -> Result<()> {
    let (migration, projection) = public_message_versions(version)?;
    database
        .connection
        .execute_batch("PRAGMA foreign_keys=OFF;")?;
    let result = (|| -> Result<()> {
        let tx = database
            .connection
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        anyhow::ensure!(
            matches!(classify_database_contract(&tx)?, DatabaseContractClassification::SupportedMigrationSource(ref marker) if marker.projection_schema_version == projection-1),
            "Message routing context migration requires schema {}",
            projection - 1
        );
        rewrite_message_routing(&tx, version, false)?;
        if version == 53 {
            channel_native::rewrite_guests(&tx, false)?;
            validate_migration_foreign_keys(&tx, &["channel_guest_request", "channel_delivery"])?;
        }
        if version == 50 {
            tx.execute_batch(
                "ALTER TABLE camp_message ADD COLUMN origin_camp_id TEXT;
                 CREATE INDEX event_log_accepted_send_run_epoch ON event_log(source_agent_run_id, execution_epoch)
                 WHERE event_type='command.result' AND command_type='thread.message.send'
                   AND result_status='accepted' AND result_code='camp_message.send_accepted';",
            )?;
            rewrite_notification_round_triggers(&tx, false)?;
        }
        tx.execute(
            "INSERT INTO schema_migration VALUES(?1,datetime('now'))",
            [migration],
        )?;
        tx.execute("UPDATE rovai_data_contract SET projection_schema_version=?1,updated_at=datetime('now') WHERE singleton=1", [projection])?;
        validate_migration_foreign_keys(
            &tx,
            &[
                "context_manifest",
                "agent_run_input",
                "runtime_input_delivery",
            ],
        )?;
        let admitted = match classify_database_contract(&tx)? {
            DatabaseContractClassification::Current(marker) => {
                marker.projection_schema_version == projection
            }
            DatabaseContractClassification::SupportedMigrationSource(marker) => {
                projection < CURRENT_PROJECTION_SCHEMA_VERSION
                    && marker.projection_schema_version == projection
            }
            _ => false,
        };
        anyhow::ensure!(
            admitted,
            "Message routing context schema {projection} admission failed (context shape {})",
            schema_matches(&tx, projection)?
        );
        tx.commit()?;
        Ok(())
    })();
    let restored = database.connection.execute_batch("PRAGMA foreign_keys=ON;");
    result?;
    restored?;
    Ok(())
}

#[cfg(test)]
pub(super) fn downgrade_message_routing_for_test(c: &Connection) {
    downgrade_public_format_for_test(c, 53);
    downgrade_public_format_for_test(c, 51);
    downgrade_public_format_for_test(c, 50);
    downgrade_public_format_for_test(c, 49);
}

#[cfg(test)]
pub(super) fn downgrade_public_format_for_test(c: &Connection, version: i64) {
    let (receipt, projection) = public_message_versions(version).unwrap();
    // The approval trigger upgrade adds a receipt without a new context format.
    // Fresh stores have only 248. Roll back that receipt with the guest fixture.
    if !c
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM schema_migration WHERE version=?1 OR (?1=247 AND version=248))",
            [receipt],
            |row| row.get::<_, bool>(0),
        )
        .unwrap()
    {
        return;
    }
    c.execute_batch("PRAGMA foreign_keys=OFF;").unwrap();
    let tx = c.unchecked_transaction().unwrap();
    let manifest_immutable = schema(&tx, "trigger", "context_manifest_version_immutable").unwrap();
    let input_immutable = schema(
        &tx,
        "trigger",
        "agent_run_input_context_projection_immutable",
    )
    .unwrap();
    tx.execute_batch("DROP TRIGGER context_manifest_version_immutable; DROP TRIGGER agent_run_input_context_projection_immutable;").unwrap();
    if version == 53 {
        channel_native::rewrite_guests(&tx, true).unwrap();
    }
    if let Some((before, after)) = non_batch_formats(version) {
        tx.execute("UPDATE context_manifest SET context_manifest_version=?1, formatter_version=?1 WHERE context_manifest_version=?2", params![before, after]).unwrap();
    }
    let prior = previous_public_format(version);
    tx.execute("UPDATE context_manifest SET context_manifest_version=?1,formatter_version=?1 WHERE context_manifest_version=?2", params![prior,version]).unwrap();
    tx.execute(
        "UPDATE agent_run_input SET context_manifest_version=?1 WHERE context_manifest_version=?2",
        params![prior, version],
    )
    .unwrap();
    tx.execute_batch(&manifest_immutable).unwrap();
    tx.execute_batch(&input_immutable).unwrap();
    rewrite_message_routing(&tx, version, true).unwrap();
    if version == 50 {
        rewrite_notification_round_triggers(&tx, true).unwrap();
        tx.execute_batch(
            "DROP INDEX event_log_accepted_send_run_epoch;
             ALTER TABLE camp_message DROP COLUMN origin_camp_id;",
        )
        .unwrap();
    }
    // Fresh stores have only their current receipt. Restore the prior release ledger for rollback fixtures.
    tx.execute(
        "WITH RECURSIVE receipts(v) AS (
            VALUES(214) UNION ALL SELECT v+1 FROM receipts WHERE v < ?1
         ) INSERT OR IGNORE INTO schema_migration
           SELECT v, datetime('now') FROM receipts WHERE v NOT BETWEEN 233 AND 237",
        [receipt - 1],
    )
    .unwrap();
    tx.execute("DELETE FROM schema_migration WHERE version>=?1", [receipt])
        .unwrap();
    tx.execute(
        "UPDATE rovai_data_contract SET projection_schema_version=?1 WHERE singleton=1",
        [projection - 1],
    )
    .unwrap();
    tx.commit().unwrap();
    c.execute_batch("PRAGMA foreign_keys=ON;").unwrap();
}

#[cfg(test)]
pub(super) fn downgrade_per_run_context_for_test(c: &Connection) {
    downgrade_message_routing_for_test(c);
    if !c
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM schema_migration WHERE version=242)",
            [],
            |row| row.get::<_, bool>(0),
        )
        .unwrap()
    {
        return;
    }
    c.execute_batch("PRAGMA foreign_keys=OFF;").unwrap();
    let tx = c.unchecked_transaction().unwrap();
    let manifest_immutable = schema(&tx, "trigger", "context_manifest_version_immutable").unwrap();
    let input_immutable = schema(
        &tx,
        "trigger",
        "agent_run_input_context_projection_immutable",
    )
    .unwrap();
    tx.execute_batch("DROP TRIGGER context_manifest_version_immutable; DROP TRIGGER agent_run_input_context_projection_immutable;
        UPDATE context_manifest SET context_manifest_version=44,formatter_version=44,run_facts_schema_version=13 WHERE context_manifest_version=47;
        UPDATE context_manifest SET context_manifest_version=45,formatter_version=45,run_facts_schema_version=14 WHERE context_manifest_version=48;
        UPDATE agent_run_input SET context_manifest_version=45 WHERE context_manifest_version=48;").unwrap();
    tx.execute_batch(&manifest_immutable).unwrap();
    tx.execute_batch(&input_immutable).unwrap();
    rewrite_per_run_context(&tx, true).unwrap();
    tx.execute_batch("DELETE FROM schema_migration WHERE version=242;
        DROP TRIGGER IF EXISTS host_project_on_thread_activation;
        DROP TRIGGER IF EXISTS host_project_on_private_message;
        DROP TABLE IF EXISTS host_project_directory;
        DROP TABLE IF EXISTS host_project_preferences;
        DELETE FROM schema_migration WHERE version=243;
        UPDATE rovai_data_contract SET projection_schema_version=191 WHERE singleton=1 AND projection_schema_version IN (192,193);").unwrap();
    tx.commit().unwrap();
    c.execute_batch("PRAGMA foreign_keys=ON;").unwrap();
}

#[cfg(test)]
pub(super) fn downgrade_edited_messages_for_test(c: &Connection) {
    super::one_on_one::downgrade_for_test(c);
    if !c
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM schema_migration WHERE version=232)",
            [],
            |r| r.get::<_, bool>(0),
        )
        .unwrap()
    {
        return;
    }
    c.execute_batch("PRAGMA foreign_keys=OFF;").unwrap();
    let tx = c.unchecked_transaction().unwrap();
    let manifest_immutable = schema(&tx, "trigger", "context_manifest_version_immutable").unwrap();
    let input_immutable = schema(
        &tx,
        "trigger",
        "agent_run_input_context_projection_immutable",
    )
    .unwrap();
    tx.execute_batch("DROP TRIGGER context_manifest_version_immutable; DROP TRIGGER agent_run_input_context_projection_immutable;
        UPDATE context_manifest SET context_manifest_version=43,formatter_version=43,run_facts_schema_version=11 WHERE context_manifest_version=45;
        UPDATE agent_run_input SET context_manifest_version=43 WHERE context_manifest_version=45;").unwrap();
    tx.execute_batch(&manifest_immutable).unwrap();
    tx.execute_batch(&input_immutable).unwrap();
    rewrite_edited_messages(&tx, true).unwrap();
    tx.execute_batch(
        "DELETE FROM schema_migration WHERE version=232;
        UPDATE rovai_data_contract SET projection_schema_version=181 WHERE singleton=1;",
    )
    .unwrap();
    tx.commit().unwrap();
    c.execute_batch("PRAGMA foreign_keys=ON;").unwrap();
}

#[cfg(all(test, feature = "slow-tests"))]
pub(crate) fn assert_edited_message_upgrade(db: &mut Database) {
    downgrade_edited_messages_for_test(db.connection());
    let evidence = public_history_claim_preserved_evidence_digest(db.connection()).unwrap();
    db.connection().execute_batch("CREATE TEMP TRIGGER reject_edit_context_receipt BEFORE INSERT ON schema_migration WHEN NEW.version=232 BEGIN SELECT RAISE(ABORT,'edited context rollback'); END;").unwrap();
    assert!(
        migrate_edited_messages(db)
            .unwrap_err()
            .to_string()
            .contains("edited context rollback")
    );
    assert!(schema_matches(db.connection(), 168).unwrap());
    assert_eq!(
        evidence,
        public_history_claim_preserved_evidence_digest(db.connection()).unwrap()
    );
    db.connection()
        .execute_batch("DROP TRIGGER reject_edit_context_receipt")
        .unwrap();
    migrate_edited_messages(db).unwrap();
    assert!(schema_matches(db.connection(), 182).unwrap());
    assert_eq!(
        evidence,
        public_history_claim_preserved_evidence_digest(db.connection()).unwrap()
    );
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
            matches!(classify_database_contract(&tx)?, DatabaseContractClassification::SupportedMigrationSource(ref m) if m.projection_schema_version==167),
            "Quote text format requires schema 167"
        );
        rewrite(&tx, false)?;
        tx.execute_batch("INSERT INTO schema_migration VALUES(218,datetime('now'));
            UPDATE rovai_data_contract SET projection_schema_version=168,updated_at=datetime('now') WHERE singleton=1;")?;
        validate_migration_foreign_keys(
            &tx,
            &[
                "context_manifest",
                "agent_run_input",
                "runtime_input_delivery",
            ],
        )?;
        anyhow::ensure!(
            matches!(
                classify_database_contract(&tx)?,
                DatabaseContractClassification::Current(_)
                    | DatabaseContractClassification::SupportedMigrationSource(_)
            ),
            "Quote text schema admission failed"
        );
        tx.commit()?;
        Ok(())
    })();
    let restored = database.connection.execute_batch("PRAGMA foreign_keys=ON;");
    result?;
    restored?;
    Ok(())
}

// Existing migration owners use synthetic data; product rows never downgrade.
#[cfg(test)]
pub(super) fn downgrade_for_test(c: &Connection) {
    super::subagent::downgrade_for_test(c);
    if !c
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM schema_migration WHERE version=218)",
            [],
            |r| r.get::<_, bool>(0),
        )
        .unwrap()
    {
        return;
    }
    c.execute_batch("PRAGMA foreign_keys=OFF;").unwrap();
    let tx = c.unchecked_transaction().unwrap();
    let immutable = schema(&tx, "trigger", "context_manifest_version_immutable").unwrap();
    let input_immutable = schema(
        &tx,
        "trigger",
        "agent_run_input_context_projection_immutable",
    )
    .unwrap();
    tx.execute_batch("DROP TRIGGER context_manifest_version_immutable; DROP TRIGGER agent_run_input_context_projection_immutable;
        UPDATE context_manifest SET context_manifest_version=40,formatter_version=40 WHERE context_manifest_version=43;
        UPDATE context_manifest SET context_manifest_version=42,formatter_version=42 WHERE context_manifest_version=44;
        UPDATE agent_run_input SET context_manifest_version=40 WHERE context_manifest_version=43;").unwrap();
    tx.execute_batch(&immutable).unwrap();
    tx.execute_batch(&input_immutable).unwrap();
    rewrite(&tx, true).unwrap();
    tx.execute_batch(
        "DELETE FROM schema_migration WHERE version=218;
        UPDATE rovai_data_contract SET projection_schema_version=167 WHERE singleton=1;",
    )
    .unwrap();
    tx.commit().unwrap();
    c.execute_batch("PRAGMA foreign_keys=ON;").unwrap();
}

#[cfg(all(test, feature = "slow-tests"))]
pub(super) fn assert_upgrade(db: &mut Database) {
    // The existing Single Chat context owner supplies real frozen Manifest/Blob data.
    downgrade_for_test(db.connection());
    let evidence = public_history_claim_preserved_evidence_digest(db.connection()).unwrap();
    db.connection().execute_batch("CREATE TEMP TRIGGER reject_quote_text_receipt BEFORE INSERT ON schema_migration WHEN NEW.version=218 BEGIN SELECT RAISE(ABORT,'quote text rollback'); END;").unwrap();
    assert!(
        migrate(db)
            .unwrap_err()
            .to_string()
            .contains("quote text rollback")
    );
    assert_eq!(
        evidence,
        public_history_claim_preserved_evidence_digest(db.connection()).unwrap()
    );
    assert!(
        matches!(classify_database_contract(db.connection()).unwrap(), DatabaseContractClassification::SupportedMigrationSource(ref m) if m.projection_schema_version==167)
    );
    assert_eq!(
        db.connection()
            .query_row("PRAGMA foreign_keys", [], |r| r.get::<_, i64>(0))
            .unwrap(),
        1
    );
    db.connection()
        .execute_batch("DROP TRIGGER reject_quote_text_receipt")
        .unwrap();
    migrate(db).unwrap();
    assert!(schema_matches(db.connection(), 168).unwrap());
    assert_eq!(
        evidence,
        public_history_claim_preserved_evidence_digest(db.connection()).unwrap()
    );
}
