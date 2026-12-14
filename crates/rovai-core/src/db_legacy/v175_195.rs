use super::*;

impl Database {
    pub(super) fn migrate_lark_channel_v176(&mut self) -> Result<()> {
        let transaction = self
            .connection
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        anyhow::ensure!(
            matches!(classify_database_contract(&transaction)?,
            DatabaseContractClassification::SupportedMigrationSource(ref marker)
                if marker.contract_version == "v1.71" && marker.projection_schema_version == 125),
            "Lark migration requires the exact v1.71/schema 125 source"
        );
        transaction.execute_batch(include_str!("../lark_channel_v176.sql"))?;
        transaction.execute_batch(
            "INSERT INTO schema_migration(version, applied_at) VALUES (176, datetime('now'));
            UPDATE rovai_data_contract SET contract_version='v1.72', projection_schema_version=126,
                reset_reason=NULL, updated_at=datetime('now') WHERE singleton=1;",
        )?;
        anyhow::ensure!(
            matches!(
                classify_database_contract(&transaction)?,
                DatabaseContractClassification::SupportedMigrationSource(ref marker)
                    if marker.contract_version == "v1.72" && marker.projection_schema_version == 126
            ),
            "Lark migration failed v1.72/schema 126 admission"
        );
        validate_migration_foreign_keys(
            &transaction,
            &[
                "lark_account",
                "lark_owner_identity",
                "lark_owner_app_identity",
                "lark_member_bot",
                "lark_member_bot_publication_intent",
                "channel_credentials",
                "channel_developer_sessions",
                "automation_notification_delivery",
            ],
        )?;
        transaction.commit()?;
        Ok(())
    }

    pub(super) fn migrate_navigation_summary_v177(&mut self) -> Result<()> {
        let tx = self
            .connection
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        anyhow::ensure!(
            matches!(classify_database_contract(&tx)?,
            DatabaseContractClassification::SupportedMigrationSource(ref marker)
                if marker.contract_version == "v1.72" && marker.projection_schema_version == 126),
            "Navigation summary migration requires v1.72/schema 126"
        );
        tx.execute_batch(include_str!("../db_navigation_summary.sql"))?;
        tx.execute_batch("INSERT INTO schema_migration VALUES (177, datetime('now'));
            UPDATE rovai_data_contract SET projection_schema_version=127, updated_at=datetime('now') WHERE singleton=1;")?;
        anyhow::ensure!(
            navigation_summary_schema_matches(&tx)?,
            "Navigation summary schema is incomplete"
        );
        anyhow::ensure!(
            matches!(
                classify_database_contract(&tx)?,
                DatabaseContractClassification::SupportedMigrationSource(ref marker)
                    if marker.contract_version == "v1.72" && marker.projection_schema_version == 127
            ),
            "Navigation summary migration failed v1.72/schema 127 admission"
        );
        tx.commit()?;
        Ok(())
    }

    pub(super) fn migrate_runtime_session_context_v178(&mut self) -> Result<()> {
        let tx = self
            .connection
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        anyhow::ensure!(
            matches!(classify_database_contract(&tx)?,
                DatabaseContractClassification::SupportedMigrationSource(ref marker)
                    if marker.contract_version == "v1.72" && marker.projection_schema_version == 127),
            "Runtime session context migration requires v1.72/schema 127"
        );
        create_runtime_session_context_table(&tx)?;
        tx.execute_batch("INSERT INTO schema_migration VALUES (178, datetime('now'));
            UPDATE rovai_data_contract SET projection_schema_version=128, updated_at=datetime('now') WHERE singleton=1;")?;
        anyhow::ensure!(
            runtime_session_context_schema_matches(&tx)?,
            "Runtime session context schema is incomplete"
        );
        anyhow::ensure!(
            matches!(
                classify_database_contract(&tx)?,
                DatabaseContractClassification::SupportedMigrationSource(ref marker)
                    if marker.contract_version == "v1.72" && marker.projection_schema_version == 128
            ),
            "Runtime session context migration failed schema 128 source admission"
        );
        tx.commit()?;
        Ok(())
    }

    pub(super) fn migrate_runtime_session_context_ratio_v179(&mut self) -> Result<()> {
        let tx = self
            .connection
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        anyhow::ensure!(
            matches!(classify_database_contract(&tx)?,
            DatabaseContractClassification::SupportedMigrationSource(ref marker)
                if marker.contract_version == "v1.72" && marker.projection_schema_version == 128),
            "Runtime context ratio migration requires v1.72/schema 128"
        );
        if !runtime_session_context_schema_matches(&tx)? {
            // Classification above accepts absence only for the complete main v32 layout.
            create_runtime_session_context_table(&tx)?;
        }
        tx.execute_batch(r#"
            ALTER TABLE runtime_session_context_latest ADD COLUMN native_context_ratio REAL
                CHECK(native_context_ratio IS NULL OR (native_context_ratio >= 0 AND native_context_ratio <= 1));
            INSERT INTO schema_migration VALUES (179, datetime('now'));
            UPDATE rovai_data_contract SET projection_schema_version=129, updated_at=datetime('now') WHERE singleton=1;
        "#)?;
        anyhow::ensure!(
            runtime_session_context_ratio_schema_matches(&tx)?,
            "Runtime context ratio schema is incomplete"
        );
        anyhow::ensure!(
            matches!(
                classify_database_contract(&tx)?,
                DatabaseContractClassification::SupportedMigrationSource(ref marker)
                    if marker.contract_version == "v1.72" && marker.projection_schema_version == 129
            ),
            "Runtime context ratio migration failed current schema admission"
        );
        tx.commit()?;
        Ok(())
    }

    pub(super) fn reconcile_main_metrics_lineage(&mut self) -> Result<()> {
        let DatabaseContractClassification::SupportedMigrationSource(marker) =
            classify_database_contract(&self.connection)?
        else {
            return Ok(());
        };
        if !legacy_main_context_source(&self.connection, &marker, load_receipts(&self.connection)?)?
        {
            return Ok(());
        }
        let tx = self
            .connection
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        let before = public_history_claim_preserved_evidence_digest(&tx)?;
        create_runtime_session_context_table(&tx)?;
        tx.execute_batch("ALTER TABLE runtime_session_context_latest ADD COLUMN native_context_ratio REAL
            CHECK(native_context_ratio IS NULL OR (native_context_ratio >= 0 AND native_context_ratio <= 1));")?;
        // Existing receipts retain their timestamps. Add only the missing receipts
        // after proving each already-installed main schema above.
        let (last_receipt, target_schema) = match marker.projection_schema_version {
            128 => (180, 130),
            129 => (181, 131),
            130 => (182, 132),
            _ => unreachable!("source was admitted above"),
        };
        for version in 179..=last_receipt {
            tx.execute(
                "INSERT OR IGNORE INTO schema_migration VALUES (?1, datetime('now'))",
                [version],
            )?;
        }
        tx.execute("UPDATE rovai_data_contract SET projection_schema_version=?1,updated_at=datetime('now') WHERE singleton=1", [target_schema])?;
        anyhow::ensure!(
            before == public_history_claim_preserved_evidence_digest(&tx)?,
            "Main metrics convergence changed frozen evidence"
        );
        anyhow::ensure!(
            matches!(
                classify_database_contract(&tx)?,
                DatabaseContractClassification::Current(_)
                    | DatabaseContractClassification::SupportedMigrationSource(_)
            ),
            "Main metrics convergence failed schema admission"
        );
        tx.commit()?;
        Ok(())
    }

    pub(super) fn migrate_cline_runtime_v184(&mut self) -> Result<()> {
        self.connection.execute_batch("PRAGMA foreign_keys=OFF;")?;
        let result = (|| -> Result<()> {
            let tx = self
                .connection
                .transaction_with_behavior(TransactionBehavior::Immediate)?;
            anyhow::ensure!(
                matches!(
                    classify_database_contract(&tx)?,
                    DatabaseContractClassification::SupportedMigrationSource(ref marker)
                        if marker.contract_version == "v1.72"
                            && marker.projection_schema_version == 133
                ),
                "Cline runtime migration requires the exact v1.72/schema 133 source"
            );
            let tables = DSH_RUNTIME_TABLES
                .iter()
                .chain(DSH_SKILL_TABLES.iter())
                .copied()
                .collect::<Vec<_>>();
            let counts = tables
                .iter()
                .map(|table| {
                    tx.query_row(&format!("SELECT COUNT(*) FROM \"{table}\""), [], |row| {
                        row.get::<_, i64>(0)
                    })
                })
                .collect::<rusqlite::Result<Vec<_>>>()?;
            rewrite_cline_runtime_closed_sets(&tx, false)?;
            anyhow::ensure!(
                cline_runtime_v184_schema_matches(&tx)?,
                "Cline runtime migration did not expand all closed sets"
            );
            for (table, count) in tables.iter().zip(counts) {
                anyhow::ensure!(
                    tx.query_row(&format!("SELECT COUNT(*) FROM \"{table}\""), [], |row| {
                        row.get::<_, i64>(0)
                    })? == count,
                    "Cline runtime migration changed existing {table} rows"
                );
            }
            tx.execute_batch(
                "INSERT INTO schema_migration(version, applied_at) VALUES (184, datetime('now'));\
                 UPDATE rovai_data_contract SET contract_version='v1.72', projection_schema_version=134,\
                     reset_reason=NULL, updated_at=datetime('now') WHERE singleton=1;",
            )?;
            validate_migration_foreign_keys(&tx, &tables)?;
            anyhow::ensure!(
                matches!(
                    classify_database_contract(&tx)?,
                    DatabaseContractClassification::SupportedMigrationSource(ref marker) if marker.projection_schema_version == 134
                ),
                "Cline runtime migration failed current schema admission"
            );
            tx.commit()?;
            Ok(())
        })();
        let foreign_keys_result = self.connection.execute_batch("PRAGMA foreign_keys=ON;");
        result?;
        foreign_keys_result?;
        Ok(())
    }

    pub(super) fn migrate_command_code_runtime_v185(&mut self) -> Result<()> {
        self.connection.execute_batch("PRAGMA foreign_keys=OFF;")?;
        let result = (|| -> Result<()> {
            let tx = self
                .connection
                .transaction_with_behavior(TransactionBehavior::Immediate)?;
            anyhow::ensure!(
                matches!(
                    classify_database_contract(&tx)?,
                    DatabaseContractClassification::SupportedMigrationSource(ref marker)
                        if marker.contract_version == "v1.72"
                            && marker.projection_schema_version == 134
                ),
                "Command Code runtime migration requires the exact v1.72/schema 134 source"
            );
            let tables = DSH_RUNTIME_TABLES
                .iter()
                .chain(DSH_SKILL_TABLES.iter())
                .copied()
                .collect::<Vec<_>>();
            let counts = tables
                .iter()
                .map(|table| {
                    tx.query_row(&format!("SELECT COUNT(*) FROM \"{table}\""), [], |row| {
                        row.get::<_, i64>(0)
                    })
                })
                .collect::<rusqlite::Result<Vec<_>>>()?;
            if !cline_runtime_v184_schema_matches(&tx)? {
                // Main's receipt 184 belongs to continuation, not the Preview
                // catalog. Add both catalog entries atomically under receipt 185.
                rewrite_cline_runtime_closed_sets(&tx, false)?;
            }
            rewrite_command_code_runtime_closed_sets(&tx, false)?;
            anyhow::ensure!(
                command_code_runtime_v185_schema_matches(&tx)?,
                "Command Code runtime migration did not expand all closed sets"
            );
            for (table, count) in tables.iter().zip(counts) {
                anyhow::ensure!(
                    tx.query_row(&format!("SELECT COUNT(*) FROM \"{table}\""), [], |row| {
                        row.get::<_, i64>(0)
                    })? == count,
                    "Command Code runtime migration changed existing {table} rows"
                );
            }
            tx.execute_batch(
                "INSERT INTO schema_migration(version, applied_at) VALUES (185, datetime('now'));\
                 UPDATE rovai_data_contract SET contract_version='v1.72', projection_schema_version=135,\
                     reset_reason=NULL, updated_at=datetime('now') WHERE singleton=1;",
            )?;
            validate_migration_foreign_keys(&tx, &tables)?;
            anyhow::ensure!(
                matches!(
                    classify_database_contract(&tx)?,
                    DatabaseContractClassification::SupportedMigrationSource(ref marker) if marker.projection_schema_version == 135
                ),
                "Command Code runtime migration failed current schema admission"
            );
            tx.commit()?;
            Ok(())
        })();
        let foreign_keys_result = self.connection.execute_batch("PRAGMA foreign_keys=ON;");
        result?;
        foreign_keys_result?;
        Ok(())
    }

    pub(super) fn migrate_async_usage_settlement(&mut self) -> Result<()> {
        let tx = self
            .connection
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        anyhow::ensure!(
            matches!(classify_database_contract(&tx)?,
            DatabaseContractClassification::SupportedMigrationSource(ref marker)
            if marker.contract_version == "v1.72" && marker.projection_schema_version == 143),
            "Async Usage settlement requires v1.72/schema 143"
        );
        tx.execute_batch("DROP TRIGGER runtime_usage_agent_run_terminal;")?;
        tx.execute_batch(crate::monitoring::ASYNC_SETTLEMENT_TRIGGER)?;
        tx.execute_batch("INSERT INTO schema_migration VALUES(194,datetime('now'));
            UPDATE rovai_data_contract SET projection_schema_version=144,updated_at=datetime('now') WHERE singleton=1;")?;
        anyhow::ensure!(
            matches!(
                classify_database_contract(&tx)?,
                DatabaseContractClassification::SupportedMigrationSource(ref marker)
                    if marker.projection_schema_version == 144
            ),
            "Async Usage settlement schema admission failed"
        );
        tx.commit()?;
        Ok(())
    }

    pub(super) fn migrate_run_bootstrap_evidence(&mut self) -> Result<()> {
        // Preserve all audit rows and Blob references; no historical content is
        // read, decrypted or repaired. Only the one-Bootstrap-per-Session index retires.
        self.connection.execute_batch("PRAGMA foreign_keys=OFF;")?;
        let result = (|| -> Result<()> {
            let tx = self
                .connection
                .transaction_with_behavior(TransactionBehavior::Immediate)?;
            anyhow::ensure!(
                matches!(classify_database_contract(&tx)?,
                DatabaseContractClassification::SupportedMigrationSource(ref marker)
                if marker.projection_schema_version == 144),
                "Run Bootstrap requires schema 144"
            );
            let table = "native_session_bootstrap_evidence";
            let mut schema: String = tx.query_row(
                "SELECT sql FROM sqlite_master WHERE type='table' AND name=?1",
                [table],
                |r| r.get(0),
            )?;
            let unique = "UNIQUE(native_binding_id, native_binding_generation)";
            let start = schema
                .find(unique)
                .context("Session Bootstrap uniqueness constraint is missing")?;
            let comma = schema[..start]
                .rfind(',')
                .context("Session Bootstrap constraint delimiter is missing")?;
            schema.replace_range(comma..start + unique.len(), "");
            rebuild_table_v171(
                &tx,
                table,
                &replacement_table_schema_v171(schema, table),
                &[],
                &[],
            )?;
            tx.execute_batch("CREATE INDEX native_session_bootstrap_binding_idx ON native_session_bootstrap_evidence(native_binding_id,native_binding_generation);
                INSERT INTO schema_migration VALUES(195,datetime('now'));
                UPDATE rovai_data_contract SET projection_schema_version=145,updated_at=datetime('now') WHERE singleton=1;")?;
            validate_migration_foreign_keys(&tx, &["native_session_bootstrap_evidence"])?;
            anyhow::ensure!(
                matches!(
                    classify_database_contract(&tx)?,
                    DatabaseContractClassification::Current(_)
                        | DatabaseContractClassification::SupportedMigrationSource(_)
                ),
                "Run Bootstrap schema admission failed"
            );
            tx.commit()?;
            Ok(())
        })();
        self.connection.execute_batch("PRAGMA foreign_keys=ON;")?;
        result
    }
}
