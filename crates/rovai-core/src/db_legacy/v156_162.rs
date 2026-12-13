use super::*;

impl Database {
    pub(super) fn migrate_dsh_runtime_v157(&mut self) -> Result<()> {
        self.connection.execute_batch("PRAGMA foreign_keys=OFF;")?;
        let result = (|| -> Result<()> {
            let tx = self
                .connection
                .transaction_with_behavior(TransactionBehavior::Immediate)?;
            anyhow::ensure!(
                matches!(classify_database_contract(&tx)?, DatabaseContractClassification::SupportedMigrationSource(ref marker) if marker.contract_version == "v1.59" && marker.projection_schema_version == 106),
                "DSH migration requires the exact v1.59/schema 106 source"
            );
            apply_dsh_runtime_schema_v157(&tx)?;
            tx.execute(
                "INSERT INTO schema_migration VALUES(157, datetime('now'))",
                [],
            )?;
            tx.execute(
                "UPDATE rovai_data_contract SET projection_schema_version=107,updated_at=datetime('now') WHERE singleton=1",
                [],
            )?;
            anyhow::ensure!(
                matches!(
                    classify_database_contract(&tx)?,
                    DatabaseContractClassification::SupportedMigrationSource(ref marker)
                        if marker.contract_version == "v1.59"
                            && marker.projection_schema_version == 107
                ),
                "DSH migration failed source schema admission"
            );
            validate_migration_foreign_keys(
                &tx,
                &DSH_RUNTIME_TABLES
                    .iter()
                    .chain(DSH_SKILL_TABLES.iter())
                    .copied()
                    .collect::<Vec<_>>(),
            )?;
            tx.commit()?;
            Ok(())
        })();
        self.connection.execute_batch("PRAGMA foreign_keys=ON;")?;
        result
    }
}
