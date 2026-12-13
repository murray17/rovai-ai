//! Add the MiniMax catalog entries without changing existing Run/Session data.
use super::*;

pub(super) fn schema_matches(c: &Connection) -> rusqlite::Result<bool> {
    for (tables, token) in [
        (&DSH_RUNTIME_TABLES[..], "'minimax-code-cli'"),
        (&DSH_SKILL_TABLES[..], "'minimax'"),
    ] {
        for table in tables {
            let sql: String = c.query_row(
                "SELECT sql FROM sqlite_master WHERE type='table' AND name=?1",
                [table],
                |r| r.get(0),
            )?;
            if !sql.contains(token) {
                return Ok(false);
            }
        }
    }
    Ok(true)
}

pub(super) fn rewrite(tx: &Transaction<'_>, reverse: bool) -> Result<()> {
    let triggers = {
        let mut query = tx.prepare("SELECT name,sql FROM sqlite_master WHERE type='trigger' AND sql IS NOT NULL ORDER BY name")?;
        query
            .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?
            .collect::<rusqlite::Result<Vec<_>>>()?
    };
    for (name, _) in &triggers {
        tx.execute_batch(&format!("DROP TRIGGER \"{}\"", name.replace('"', "\"\"")))?;
    }
    for (tables, old, new) in [
        (
            &DSH_RUNTIME_TABLES[..],
            "'command-code-cli'",
            "'command-code-cli', 'minimax-code-cli'",
        ),
        (
            &DSH_SKILL_TABLES[..],
            "'command_code'",
            "'command_code', 'minimax'",
        ),
    ] {
        for table in tables {
            expand_closed_set(
                tx,
                table,
                if reverse { new } else { old },
                if reverse { old } else { new },
            )?;
        }
    }
    for (_, sql) in triggers {
        tx.execute_batch(&sql)?;
    }
    Ok(())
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
            matches!(classify_database_contract(&tx)?,
            DatabaseContractClassification::SupportedMigrationSource(ref marker)
                if marker.contract_version == "v1.72" && marker.projection_schema_version == 154),
            "MiniMax catalog migration requires v1.72/schema 154"
        );
        let tables: Vec<_> = DSH_RUNTIME_TABLES
            .iter()
            .chain(DSH_SKILL_TABLES.iter())
            .copied()
            .collect();
        let counts = tables
            .iter()
            .map(|table| {
                tx.query_row(&format!("SELECT COUNT(*) FROM \"{table}\""), [], |r| {
                    r.get::<_, i64>(0)
                })
            })
            .collect::<rusqlite::Result<Vec<_>>>()?;
        rewrite(&tx, false)?;
        for (table, count) in tables.iter().zip(counts) {
            anyhow::ensure!(
                tx.query_row(&format!("SELECT COUNT(*) FROM \"{table}\""), [], |r| r
                    .get::<_, i64>(0))?
                    == count,
                "MiniMax catalog migration changed {table} rows"
            );
        }
        tx.execute_batch("INSERT INTO schema_migration VALUES(205,datetime('now'));
            UPDATE rovai_data_contract SET projection_schema_version=155,updated_at=datetime('now') WHERE singleton=1;")?;
        validate_migration_foreign_keys(&tx, &tables)?;
        anyhow::ensure!(
            matches!(
                classify_database_contract(&tx)?,
                DatabaseContractClassification::SupportedMigrationSource(ref marker) if marker.projection_schema_version == 155
            ),
            "MiniMax catalog migration failed schema admission"
        );
        tx.commit()?;
        Ok(())
    })();
    let restored = database.connection.execute_batch("PRAGMA foreign_keys=ON;");
    result?;
    restored?;
    Ok(())
}
