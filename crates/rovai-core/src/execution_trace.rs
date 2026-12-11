//! Bounded, read-only metadata export for rule-based daily analysis.
//! This is a user operation, never an Agent Built-in or an execution path.

use std::collections::{BTreeMap, BTreeSet};

use anyhow::{Context, Result, bail};
use chrono::{DateTime, Duration, Utc};
use rusqlite::{Connection, Statement};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use crate::{
    command::canonical_json_digest, db::Database, runtime_activity_mapping::CLASSIFIER_VERSION,
};

pub const SCHEMA_VERSION: u32 = 2;
const ROW_LIMIT: usize = 5_000;
const BYTE_LIMIT: usize = 3 * 1024 * 1024;

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct TraceExportParams {
    pub since: DateTime<Utc>,
    pub until: DateTime<Utc>,
    #[serde(default)]
    #[serde(rename = "threadIds", alias = "campIds")]
    pub camp_ids: Vec<String>,
    #[serde(default)]
    #[serde(rename = "excludeThreadIds", alias = "excludeCampIds")]
    pub exclude_camp_ids: Vec<String>,
    #[serde(default)]
    pub exclude_automation_ids: Vec<String>,
}

impl TraceExportParams {
    pub fn validate(&self) -> Result<()> {
        if self.until <= self.since || self.until - self.since > Duration::hours(26) {
            bail!("trace_export_invalid_window: expected a positive window of at most 26 hours");
        }
        for ids in [
            &self.camp_ids,
            &self.exclude_camp_ids,
            &self.exclude_automation_ids,
        ] {
            if ids.len() > 100
                || ids.iter().any(|id| {
                    id.is_empty() || id.len() > 128 || id.chars().any(char::is_whitespace)
                })
            {
                bail!("trace_export_invalid_scope: expected at most 100 non-empty IDs per filter");
            }
        }
        Ok(())
    }
}

// Resolve a Thread once, including deliveries which have not been claimed by a Run.
// Older Automation occurrences may be linked only from a CampTurn.
const SCOPE: &str = r#"
WITH legacy_owners AS (
    SELECT t.camp_id, MIN(a.id) AS occurrence_id, MIN(a.automation_id) AS automation_id,
           COUNT(DISTINCT a.id) AS occurrence_count
    FROM camp_turn t JOIN automation_run a ON a.id = t.automation_run_id
    GROUP BY t.camp_id
), thread_owners AS (
    SELECT c.id AS thread_id, COALESCE(a.id, l.occurrence_id) AS automation_run_id,
           COALESCE(a.automation_id, l.automation_id) AS automation_id,
           (a.id IS NULL AND l.occurrence_count > 1) AS ambiguous
    FROM camp c LEFT JOIN automation_run a ON a.camp_id = c.id
    LEFT JOIN legacy_owners l ON l.camp_id = c.id
), thread_scope AS (
    SELECT o.*, CASE
        WHEN json_array_length(:camps) > 0 AND thread_id NOT IN (SELECT value FROM json_each(:camps))
            THEN 'outsideThreadScope'
        WHEN thread_id IN (SELECT value FROM json_each(:excluded_camps)) THEN 'excludedByThread'
        WHEN ambiguous THEN 'unaccounted'
        WHEN automation_id IN (SELECT value FROM json_each(:excluded_automations)) THEN 'excludedByAutomation'
        ELSE 'selected' END AS disposition
    FROM thread_owners o
), run_threads AS (
    SELECT r.id, r.camp_turn_id, COALESCE(r.camp_id, t.camp_id) AS thread_id
    FROM agent_run r LEFT JOIN camp_turn t ON t.id = r.camp_turn_id
), window_runs AS (
    SELECT r.id FROM agent_run r WHERE julianday(r.created_at) < julianday(:until)
      AND (r.ended_at IS NULL OR julianday(r.ended_at) >= julianday(:since))
), eligible_runs AS (
    SELECT r.id, r.camp_turn_id, s.thread_id, s.automation_id, s.automation_run_id
    FROM run_threads r JOIN thread_scope s ON s.thread_id = r.thread_id
    WHERE s.disposition = 'selected'
)
"#;

const POPULATION: &str = r#"
SELECT (SELECT COUNT(*) FROM window_runs),
       COUNT(*) FILTER (WHERE s.disposition = 'outsideThreadScope'),
       COUNT(*) FILTER (WHERE s.disposition = 'excludedByThread'),
       COUNT(*) FILTER (WHERE s.disposition = 'excludedByAutomation'),
       COUNT(*) FILTER (WHERE r.id IS NOT NULL AND r.thread_id IS NULL)
FROM window_runs w LEFT JOIN run_threads r ON r.id = w.id
LEFT JOIN thread_scope s ON s.thread_id = r.thread_id
"#;

const RUNS: &str = r#"
SELECT json_object(
    'agentRunId', r.id, 'threadId', s.thread_id, 'threadTurnId', r.camp_turn_id,
    'automationId', s.automation_id, 'automationRunId', s.automation_run_id,
    'status', r.status, 'waitReason', r.wait_reason,
    'createdAt', r.created_at, 'inputReadyAt', r.input_ready_at,
    'startedAt', r.started_at, 'endedAt', r.ended_at,
    'executionEpoch', r.execution_epoch, 'startReason', r.start_reason,
    'predecessorAgentRunId', r.predecessor_agent_run_id,
    'automaticRetryCount', r.automatic_retry_count,
    'runtimeKind', r.runtime_adapter_kind, 'runtimeVersion', r.runtime_reported_version,
    'observedModelId', r.runtime_observed_model_id,
    'bindingCompatibilityDigest', r.runtime_binding_compatibility_digest,
    'failureOrigin', json_extract(r.public_runtime_failure_json, '$.origin'),
    'failurePhase', json_extract(r.public_runtime_failure_json, '$.phase'),
    'failureCode', json_extract(r.public_runtime_failure_json, '$.code'),
    'evidenceCount', (SELECT COUNT(*) FROM agent_run_execution_evidence e WHERE e.agent_run_id = r.id),
    'evidenceChangeSequence', r.execution_evidence_change_sequence
)
FROM window_runs w JOIN eligible_runs s ON s.id = w.id JOIN agent_run r ON r.id = w.id
ORDER BY r.created_at, r.id LIMIT :row_limit
"#;

const DELIVERIES: &str = r#"
SELECT json_object(
    'deliveryId', d.id, 'threadId', s.thread_id, 'threadTurnId', NULL,
    'automationId', s.automation_id, 'automationRunId', s.automation_run_id,
    'deliveryKind', CASE d.source_kind WHEN 'continuation' THEN 'continuation' WHEN 'message' THEN
        CASE m.author_type WHEN 'agent' THEN 'public_a2a' WHEN 'user' THEN 'user_message'
            WHEN 'system' THEN 'system_message' END END,
    'sourceAgentRunId', m.source_agent_run_id, 'targetAgentRunId', d.claimed_agent_run_id,
    'a2aRootAgentRunId', NULL, 'edgeKind', NULL, 'dispatchDisposition', 'dispatch',
    'status', CASE d.status WHEN 'waiting' THEN 'pending' WHEN 'claimed' THEN 'running' ELSE d.status END,
    'dispatchPhase', NULL, 'waitCondition', CASE WHEN d.status = 'waiting' THEN 'queued' END,
    'targetRunWaitReason', r.wait_reason, 'failureCode', d.failure_code,
    'retryGeneration', NULL, 'dispatchAttemptCount', NULL,
    'createdAt', d.created_at, 'endedAt', d.ended_at, 'updatedAt', d.updated_at
)
FROM camp_message_delivery d JOIN thread_scope s ON s.thread_id = d.camp_id
LEFT JOIN camp_message m ON m.id = d.message_id
LEFT JOIN agent_run r ON r.id = d.claimed_agent_run_id
WHERE s.disposition = 'selected' AND julianday(d.created_at) < julianday(:until)
  AND (d.ended_at IS NULL OR julianday(d.ended_at) >= julianday(:since))
ORDER BY d.created_at, d.id LIMIT :row_limit
"#;

const TOOLS: &str = r#"
SELECT json_object(
    'agentRunId', a.agent_run_id, 'threadId', s.thread_id, 'threadTurnId', s.camp_turn_id,
    'automationId', s.automation_id, 'automationRunId', s.automation_run_id, 'executionEpoch', a.execution_epoch,
    'operationId', a.operation_id, 'classifierVersion', a.classifier_version,
    'activityDomain', a.activity_domain, 'semanticKind', a.semantic_kind,
    'phase', a.phase, 'outcome', a.outcome, 'coverageLevel', a.coverage_level,
    'sourceAuthority', a.source_authority,
    'evidenceRevision', last_e.revision, 'evidenceChangeSequence', last_e.change_sequence,
    'firstEvidenceSequence', a.first_evidence_sequence, 'lastEvidenceSequence', a.last_evidence_sequence,
    'firstObservedAt', first_e.occurred_at,
    'lastObservedAt', COALESCE(last_e.updated_at, last_e.occurred_at),
    'originalTerminalObservedAt', original_e.occurred_at,
    'originalTerminalEvidenceSequence', original_e.sequence,
    'idempotentReplay', CASE WHEN a.source_authority = 'core'
        THEN CASE WHEN original_e.id IS NULL THEN COALESCE(json_extract(last_e.result_preview_json, '$.idempotentReplay'), json_extract(last_e.input_preview_json, '$.idempotentReplay'), json_extract(last_e.payload_preview_json, '$.idempotentReplay')) ELSE COALESCE(json_extract(original_e.result_preview_json, '$.idempotentReplay'), json_extract(original_e.input_preview_json, '$.idempotentReplay'), json_extract(original_e.payload_preview_json, '$.idempotentReplay')) END ELSE NULL END,
    'errorCode', CASE WHEN a.source_authority = 'core'
        THEN CASE WHEN original_e.id IS NULL THEN COALESCE(json_extract(last_e.result_preview_json, '$.errorCode'), json_extract(last_e.input_preview_json, '$.errorCode'), json_extract(last_e.payload_preview_json, '$.errorCode')) ELSE COALESCE(json_extract(original_e.result_preview_json, '$.errorCode'), json_extract(original_e.input_preview_json, '$.errorCode'), json_extract(original_e.payload_preview_json, '$.errorCode')) END ELSE NULL END
)
FROM execution_activity a
JOIN eligible_runs s ON s.id = a.agent_run_id
LEFT JOIN agent_run_execution_evidence first_e
    ON first_e.agent_run_id = a.agent_run_id AND first_e.sequence = a.first_evidence_sequence
LEFT JOIN agent_run_execution_evidence last_e
    ON last_e.agent_run_id = a.agent_run_id AND last_e.sequence = a.last_evidence_sequence
LEFT JOIN agent_run_execution_evidence original_e ON original_e.id = (
    SELECT e.id FROM agent_run_execution_evidence e
    JOIN json_each(a.source_evidence_ids_json) source ON source.value = e.id
    WHERE a.source_authority = 'core' AND e.agent_run_id = a.agent_run_id
      AND e.execution_epoch = a.execution_epoch AND e.phase IN ('completed', 'failed')
      AND CASE WHEN e.storage_version = 1 THEN json_extract(e.payload_preview_json, '$.idempotentReplay') ELSE COALESCE(json_extract(e.result_preview_json, '$.idempotentReplay'), json_extract(e.input_preview_json, '$.idempotentReplay')) END = 0
    ORDER BY e.sequence LIMIT 1
)
WHERE a.classifier_version = :classifier
  AND a.activity_domain IN ('shell', 'file', 'tool')
  AND (first_e.occurred_at IS NULL OR julianday(first_e.occurred_at) < julianday(:until))
  AND (last_e.occurred_at IS NULL OR a.phase <> 'terminal'
       OR julianday(last_e.occurred_at) >= julianday(:since))
ORDER BY a.agent_run_id, a.execution_epoch, a.operation_id LIMIT :row_limit
"#;

pub fn export(database: &mut Database, params: &TraceExportParams) -> Result<Value> {
    params.validate()?;
    let transaction = database.connection_mut().transaction()?;
    let watermark: i64 = transaction.query_row(
        "SELECT last_sequence FROM event_sequence WHERE singleton = 1",
        [],
        |row| row.get(0),
    )?;
    let as_of = Utc::now();
    if params.until > as_of {
        bail!("trace_export_future_window: the window must have ended before export");
    }
    let result = export_snapshot(&transaction, params, as_of, watermark)?;
    transaction.commit()?;
    Ok(result)
}

fn export_snapshot(
    connection: &Connection,
    params: &TraceExportParams,
    as_of: DateTime<Utc>,
    watermark: i64,
) -> Result<Value> {
    let runs = query(connection, RUNS, params)?;
    let deliveries = query(connection, DELIVERIES, params)?;
    let population = run_population(connection, params, runs.len())?;
    let tools = query(connection, TOOLS, params)?;
    let facts =
        json!({"runs": runs, "deliveries": deliveries, "deliveryEvents": null, "tools": tools});
    let result = json!({
        "schemaVersion": SCHEMA_VERSION,
        "window": {"since": params.since, "until": params.until},
        "asOf": as_of, "observedThroughGlobalSequence": watermark,
        "exporter": {
            "corePackageVersion": env!("CARGO_PKG_VERSION"),
            "dataContractVersion": crate::db::CURRENT_DATA_CONTRACT_VERSION,
            "projectionSchemaVersion": crate::db::CURRENT_PROJECTION_SCHEMA_VERSION,
            "classifierVersion": CLASSIFIER_VERSION
        },
        "scope": params,
        "population": population,
        "coverage": {
            "population": "retained_records_in_requested_scope",
            "originClassification": "unclassified_except_explicit_exclusions",
            "perRunRovaiBuild": "unavailable",
            "memoryCounters": "unavailable",
            "deliveryHistory": "current_row_state_only",
            "toolCoverage": "current_classifier_observed_operations_only",
            "runtimeToolErrorCodes": "unavailable",
            "crossSourceOperationDeduplication": "unavailable"
        },
        "metrics": aggregate(&facts, params)?,
        "factsDigest": canonical_json_digest(&facts)?,
        "facts": facts
    });
    if serde_json::to_vec(&result)?.len() > BYTE_LIMIT {
        bail!(
            "trace_export_limit_exceeded: narrow the window or Thread scope; no partial report is returned"
        );
    }
    Ok(result)
}

fn scoped_statement<'a>(
    connection: &'a Connection,
    body: &str,
    params: &TraceExportParams,
) -> Result<Statement<'a>> {
    let sql = format!("{SCOPE} {body}");
    let mut statement = connection.prepare(&sql)?;
    for (name, value) in [
        (":since", params.since.to_rfc3339()),
        (":until", params.until.to_rfc3339()),
        (":camps", serde_json::to_string(&params.camp_ids)?),
        (
            ":excluded_camps",
            serde_json::to_string(&params.exclude_camp_ids)?,
        ),
        (
            ":excluded_automations",
            serde_json::to_string(&params.exclude_automation_ids)?,
        ),
        (":classifier", CLASSIFIER_VERSION.to_string()),
    ] {
        if let Some(index) = statement.parameter_index(name)? {
            statement.raw_bind_parameter(index, value)?;
        }
    }
    Ok(statement)
}

fn run_population(
    connection: &Connection,
    params: &TraceExportParams,
    selected: usize,
) -> Result<Value> {
    let mut statement = scoped_statement(connection, POPULATION, params)?;
    let mut rows = statement.raw_query();
    let row = rows
        .next()?
        .context("trace population counts are missing")?;
    let retained: i64 = row.get(0)?;
    let outside: i64 = row.get(1)?;
    let by_thread: i64 = row.get(2)?;
    let by_automation: i64 = row.get(3)?;
    let without_thread: i64 = row.get(4)?;
    // Use the actual exported rows here so a regression in RUNS cannot certify itself.
    let unaccounted =
        retained - (selected as i64 + outside + by_thread + by_automation + without_thread);
    Ok(
        json!({"retainedRunsInWindow": retained, "selected": selected, "outsideThreadScope": outside,
        "excludedByThread": by_thread, "excludedByAutomation": by_automation,
        "withoutThread": without_thread, "unaccounted": unaccounted}),
    )
}

fn query(connection: &Connection, body: &str, params: &TraceExportParams) -> Result<Vec<Value>> {
    let mut statement = scoped_statement(connection, body, params)?;
    let limit_index = statement
        .parameter_index(":row_limit")?
        .context("trace row limit is missing")?;
    statement.raw_bind_parameter(limit_index, (ROW_LIMIT + 1) as i64)?;
    let mut rows = statement.raw_query();
    let mut result = Vec::new();
    while let Some(row) = rows.next()? {
        if result.len() == ROW_LIMIT {
            bail!(
                "trace_export_limit_exceeded: narrow the window or Thread scope; no partial report is returned"
            );
        }
        let value: String = row.get(0)?;
        result.push(serde_json::from_str(&value).context("invalid trace metadata projection")?);
    }
    Ok(result)
}

fn in_window(value: &Value, params: &TraceExportParams) -> Result<bool> {
    let Some(value) = value.as_str() else {
        return Ok(false);
    };
    let time = DateTime::parse_from_rfc3339(value)
        .context("trace_export_invalid_timestamp: cannot calculate a reliable metric")?
        .with_timezone(&Utc);
    Ok(time >= params.since && time < params.until)
}

fn increment(counts: &mut BTreeMap<String, usize>, value: &Value) {
    *counts
        .entry(value.as_str().unwrap_or("unknown").to_string())
        .or_default() += 1;
}

fn ratio(numerator: usize, denominator: usize) -> Value {
    json!({"numerator": numerator, "denominator": denominator,
        "value": if denominator == 0 { None } else { Some(numerator as f64 / denominator as f64) }})
}

fn aggregate(facts: &Value, params: &TraceExportParams) -> Result<Value> {
    let mut created = 0;
    let mut run_terminals = BTreeMap::new();
    let mut active_runs = BTreeMap::new();
    let mut failures = BTreeMap::new();
    let runs = facts["runs"]
        .as_array()
        .context("trace Run facts are missing")?;
    for run in runs {
        if in_window(&run["createdAt"], params)? {
            created += 1;
        }
        if in_window(&run["endedAt"], params)? {
            increment(&mut run_terminals, &run["status"]);
            if run["status"] == "failed" {
                increment(&mut failures, &run["failureCode"]);
            }
        }
        if matches!(
            run["status"].as_str(),
            Some("queued" | "running" | "waiting")
        ) {
            increment(&mut active_runs, &run["status"]);
        }
    }
    let mut delivery_cohort = BTreeMap::new();
    let mut waits = BTreeMap::new();
    let mut captured_responses = 0;
    for delivery in facts["deliveries"]
        .as_array()
        .context("trace Delivery facts are missing")?
    {
        if delivery["deliveryKind"] != "public_a2a" {
            continue;
        }
        if delivery["dispatchDisposition"] == "gather_captured" {
            if in_window(&delivery["createdAt"], params)? {
                captured_responses += 1;
            }
            continue;
        }
        if delivery["dispatchDisposition"] != "dispatch" {
            continue;
        }
        if in_window(&delivery["createdAt"], params)? {
            increment(&mut delivery_cohort, &delivery["status"]);
        }
        if matches!(delivery["status"].as_str(), Some("pending" | "running")) {
            let reason = if !delivery["waitCondition"].is_null() {
                &delivery["waitCondition"]
            } else {
                &delivery["targetRunWaitReason"]
            };
            increment(&mut waits, reason);
        }
    }
    let count = |key: &str| delivery_cohort.get(key).copied().unwrap_or(0);
    let admitted: usize = delivery_cohort.values().sum();
    let terminal_count = count("settled")
        + count("failed")
        + count("cancelled")
        + count("interrupted_before_dispatch");
    let mut sources: BTreeMap<String, Value> = BTreeMap::new();
    let mut observed_runs = BTreeSet::new();
    for source in ["core", "runtime"] {
        let mut outcomes = BTreeMap::new();
        let mut errors = BTreeMap::new();
        let mut replays = 0;
        let mut unknown_replay = 0;
        let mut active = 0;
        let mut missing_time = 0;
        for tool in facts["tools"]
            .as_array()
            .context("trace Tool facts are missing")?
        {
            if tool["sourceAuthority"] != source {
                continue;
            }
            observed_runs.insert(
                tool["agentRunId"]
                    .as_str()
                    .context("trace Run identity is missing")?,
            );
            if tool["phase"] != "terminal" {
                active += 1;
                continue;
            }
            // A later transport replay must not move the original operation into
            // another day's totals or remove it from its original day.
            let terminal_at = if source == "core" && !tool["originalTerminalObservedAt"].is_null() {
                &tool["originalTerminalObservedAt"]
            } else {
                &tool["lastObservedAt"]
            };
            if terminal_at.is_null() {
                missing_time += 1;
                continue;
            }
            if !in_window(terminal_at, params)? {
                continue;
            }
            if source == "core" {
                if tool["idempotentReplay"] == true || tool["idempotentReplay"] == 1 {
                    replays += 1;
                    continue;
                }
                if tool["idempotentReplay"].is_null() {
                    unknown_replay += 1;
                    continue;
                }
            }
            increment(&mut outcomes, &tool["outcome"]);
            if tool["outcome"] == "failed" {
                increment(&mut errors, &tool["errorCode"]);
            }
        }
        let failed = outcomes.get("failed").copied().unwrap_or(0);
        let succeeded = outcomes.get("succeeded").copied().unwrap_or(0);
        sources.insert(source.to_string(), json!({
            "terminalOutcomesInWindow": outcomes, "failureRate": ratio(failed, failed + succeeded),
            "failureCodes": errors, "inFlightAsOf": active,
            "excludedReplaysInWindow": replays, "unknownReplayIdentityInWindow": unknown_replay,
            "missingTerminalTimestamp": missing_time
        }));
    }
    Ok(json!({
        "definitionVersion": 3,
        "population": "retained_records_after_explicit_exclusions_not_verified_production",
        "runs": {"createdInWindow": created, "terminalOutcomesInWindow": run_terminals,
            "inFlightAsOf": active_runs, "failureCodes": failures,
            "scope": "created_before_window_end"},
        "a2a": {"admittedInWindow": admitted, "cohortOutcomesAsOf": delivery_cohort,
            "capturedResponsesInWindow": captured_responses,
            "failureRate": ratio(count("failed"), count("failed") + count("settled")),
            "terminalCoverage": ratio(terminal_count, admitted),
            "openWaitReasonsAsOf": waits, "eventsInWindow": null},
        "tools": {"bySource": sources,
            "runCoverage": ratio(runs.iter().filter(|run| observed_runs.contains(run["agentRunId"].as_str().unwrap_or(""))).count(), runs.len()),
            "runCoverageMeaning": "selected_runs_with_current_classifier_tool_evidence_in_export",
            "sourcesAreNotAdditive": true},
        "memory": {"bodyReads": null, "formalRevisions": null, "status": "unavailable"}
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn window() -> TraceExportParams {
        serde_json::from_value(json!({
            "since": "2020-01-02T00:00:00+08:00", "until": "2020-01-03T00:00:00+08:00"
        }))
        .unwrap()
    }

    #[test]
    fn export_window_is_explicit_bounded_and_half_open() {
        let params = window();
        params.validate().unwrap();
        assert!(in_window(&json!("2020-01-01T16:00:00Z"), &params).unwrap());
        assert!(!in_window(&json!("2020-01-02T16:00:00Z"), &params).unwrap());
        assert!(in_window(&json!("invalid"), &params).is_err());
        for hours in [0, -1, 25, 27] {
            let mut changed = params.clone();
            changed.until = changed.since + Duration::hours(hours);
            assert_eq!(changed.validate().is_ok(), hours == 25);
        }
        assert!(
            serde_json::from_value::<TraceExportParams>(json!({
                "since": params.since, "until": params.until, "rawSql": "SELECT 1"
            }))
            .is_err()
        );
    }

    #[test]
    fn metrics_separate_terminal_flow_cohort_retries_and_unknowns() {
        let params = window();
        let facts = json!({
            "runs": [
                {"agentRunId":"old", "createdAt":"2019-12-31T16:00:00Z", "endedAt":"2020-01-02T01:00:00Z", "status":"failed"},
                {"agentRunId":"new", "createdAt":"2020-01-01T16:00:00Z", "endedAt":null, "status":"waiting"}
            ],
            "deliveries": [
                {"deliveryId":"d1", "deliveryKind":"public_a2a", "dispatchDisposition":"dispatch", "createdAt":params.since, "status":"settled", "retryGeneration":1},
                {"deliveryId":"d2", "deliveryKind":"public_a2a", "dispatchDisposition":"dispatch", "createdAt":params.since, "status":"pending", "waitCondition":"target_busy"},
                {"deliveryId":"captured", "deliveryKind":"public_a2a", "dispatchDisposition":"gather_captured", "createdAt":params.since, "status":"settled"},
                {"deliveryId":"g", "deliveryKind":"gather_completion", "createdAt":params.since, "status":"failed"}
            ],
            "deliveryEvents": null,
            "tools": [
                {"agentRunId":"old", "sourceAuthority":"runtime", "phase":"terminal", "lastObservedAt":params.since, "outcome":"failed"},
                {"agentRunId":"new", "sourceAuthority":"core", "phase":"terminal", "lastObservedAt":params.since, "outcome":"succeeded", "idempotentReplay":1},
                {"agentRunId":"new", "sourceAuthority":"core", "phase":"terminal", "lastObservedAt":params.since, "outcome":"succeeded"},
                {"agentRunId":"new", "sourceAuthority":"core", "phase":"terminal", "lastObservedAt":params.since, "outcome":"denied", "idempotentReplay":0}
            ]
        });
        let metrics = aggregate(&facts, &params).unwrap();
        assert_eq!(metrics["runs"]["createdInWindow"], 1);
        assert_eq!(metrics["runs"]["terminalOutcomesInWindow"]["failed"], 1);
        assert_eq!(metrics["runs"]["inFlightAsOf"]["waiting"], 1);
        assert_eq!(metrics["a2a"]["admittedInWindow"], 2);
        assert_eq!(metrics["a2a"]["capturedResponsesInWindow"], 1);
        assert_eq!(metrics["a2a"]["failureRate"], ratio(0, 1));
        assert_eq!(metrics["a2a"]["terminalCoverage"], ratio(1, 2));
        assert_eq!(metrics["a2a"]["eventsInWindow"], Value::Null);
        assert_eq!(
            metrics["tools"]["bySource"]["runtime"]["failureRate"],
            ratio(1, 1)
        );
        assert_eq!(
            metrics["tools"]["bySource"]["runtime"]["failureCodes"]["unknown"],
            1
        );
        assert_eq!(
            metrics["tools"]["bySource"]["core"]["failureRate"]["value"],
            Value::Null
        );
        assert_eq!(
            metrics["tools"]["bySource"]["core"]["excludedReplaysInWindow"],
            1
        );
        assert_eq!(
            metrics["tools"]["bySource"]["core"]["unknownReplayIdentityInWindow"],
            1
        );
        assert_eq!(metrics["memory"]["bodyReads"], Value::Null);
    }

    // The database seam owns schema joins, metadata-only disclosure, classifier
    // selection, source filtering and read-only execution. The pure test above
    // owns the larger metric input matrix; this fixture is not a Runtime trial.
    #[cfg(feature = "slow-tests")]
    #[test]
    fn export_queries_current_schema_without_reading_bodies_or_writing_state() {
        use crate::{
            collaboration::{
                CollaborationService, ProjectBindingKind, TestThreadConversationCommand,
                TestThreadMessageAddress,
            },
            command::{ActorRef, CommandEnvelope},
        };
        use rusqlite::{
            hooks::{AuthAction, Authorization},
            params,
        };
        let mut database = crate::test_support::seeded_runtime_database_owned();
        let workspace = database.directory().join("workspace");
        std::fs::create_dir_all(&workspace).unwrap();
        let create_thread = |database: &mut Database, command: &str| {
            CollaborationService::default()
                .create_test_camp_conversation(
                    database,
                    &CommandEnvelope {
                        command_id: command.to_string(),
                        actor: ActorRef::User {
                            user_id: "local_user".to_string(),
                        },
                        camp_id: None,
                        expected_versions: vec![],
                        execution_epoch: None,
                        payload: TestThreadConversationCommand {
                            project_path: workspace.to_string_lossy().to_string(),
                            project_binding_kind: ProjectBindingKind::Directory,
                            body: "PRIVATE_BODY_CANARY".to_string(),
                            address: TestThreadMessageAddress::Default,
                            purpose: "PRIVATE_PURPOSE_CANARY".to_string(),
                        },
                    },
                )
                .unwrap()
        };
        let created = create_thread(&mut database, "trace-ordinary");
        let automation = create_thread(&mut database, "trace-automation");
        let legacy = create_thread(&mut database, "trace-legacy");
        let run_id = created.result.payload["agentRunIds"][0].as_str().unwrap();
        let camp_id = created.result.payload["threadId"].as_str().unwrap();
        let automation_camp = automation.result.payload["threadId"].as_str().unwrap();
        let mut params = window();
        params.exclude_automation_ids.push("daily-analysis".into());
        let since = params.since.to_rfc3339();
        let connection = database.connection();
        connection
            .execute(
                "UPDATE agent_run SET created_at=?1, input_ready_at=?1 WHERE camp_id IN (?2,?3)",
                params![since, camp_id, automation_camp],
            )
            .unwrap();
        connection
            .execute(
                "UPDATE camp_message_delivery SET created_at=?1 WHERE camp_id IN (?2,?3)",
                params![since, camp_id, automation_camp],
            )
            .unwrap();
        connection.execute("INSERT INTO automation_run(id,automation_id,automation_version,trigger_kind,scheduled_for,status,prompt,
            member_id,project_ref_json,notify_channels_json,camp_id,trigger_message_id,trigger_delivery_id,created_at,started_at,updated_at)
            SELECT 'occurrence','daily-analysis',1,'manual',?1,'running','PRIVATE_PROMPT','agent_1','{}','[]',camp_id,message_id,id,?1,?1,?1
            FROM camp_message_delivery WHERE camp_id=?2", params![since,automation_camp]).unwrap();
        connection.execute(r#"INSERT INTO camp_message(id,camp_id,sequence,author_type,author_id,source_agent_run_id,body,
            structured_content_json,content_digest,address_mode,addressed_agent_ids_json,created_at,updated_at)
            VALUES('agent-msg',?1,2,'agent','agent_1',?2,'PRIVATE_AGENT_BODY','[{"kind":"text","text":"PRIVATE_AGENT_BODY"}]',
                'test-digest','explicit','["agent_2"]',?3,?3)"#,
            params![camp_id,run_id,since]).unwrap();
        connection
            .execute(
                "INSERT INTO camp_message_delivery(id,camp_id,message_id,recipient_agent_id,
            recipient_membership_version_at_admission,queue_sequence,created_at,updated_at)
            VALUES('handoff',?1,'agent-msg','agent_2',1,2,?2,?2)",
                params![camp_id, since],
            )
            .unwrap();
        // A historical Run may identify both its Thread and its Automation only through the turn.
        let legacy_run = legacy.result.payload["agentRunIds"][0].as_str().unwrap();
        let legacy_thread = legacy.result.payload["threadId"].as_str().unwrap();
        connection.execute("INSERT INTO automation_run(id,automation_id,automation_version,trigger_kind,scheduled_for,status,reason,
            prompt,member_id,project_ref_json,notify_channels_json,created_at,started_at,ended_at,updated_at)
            VALUES('legacy-occurrence','daily-analysis',1,'manual',?1,'failed','execution_failed','PRIVATE_LEGACY',
                'agent_1','{}','[]',?1,?1,?1,?1)",[(params.since-Duration::days(1)).to_rfc3339()]).unwrap();
        connection.execute("INSERT INTO camp_turn(id,camp_id,trigger_type,trigger_id,status,automation_run_id,created_at,updated_at)
            SELECT 'legacy-turn',camp_id,'camp_message',anchor_message_id,'waiting','legacy-occurrence',?2,?2
            FROM agent_run WHERE id=?1",params![legacy_run,since]).unwrap();
        connection.execute("UPDATE agent_run SET invocation_kind='direct',camp_id=NULL,trigger_camp_message_id=anchor_message_id,
            camp_turn_id='legacy-turn',anchor_message_id=NULL,current_public_tail_sequence=NULL,created_at=?2,
            status='waiting',wait_reason='runtime_delivery' WHERE id=?1",params![legacy_run,since]).unwrap();
        for sequence in 1..=3 {
            database.connection().execute(
                "INSERT INTO agent_run_execution_evidence(id, agent_run_id, execution_epoch, sequence, event_type, kind, phase, payload_preview_json, content_byte_count, is_truncated, occurred_at)
                 VALUES (?1, ?2, 0, ?3, 'runtime.action', 'tool_result', 'completed', ?4, 0, 0, ?5)",
                params![format!("trace-e{sequence}"), run_id, sequence,
                    json!({"idempotentReplay":sequence == 3, "errorCode":null, "rawBody":"PRIVATE_TOOL_CANARY"}).to_string(),
                    if sequence == 3 { params.until.to_rfc3339() } else { params.since.to_rfc3339() }]
            ).unwrap();
        }
        for classifier in [CLASSIFIER_VERSION, "activity-v1"] {
            database.connection().execute(
                "INSERT INTO canonical_runtime_activity(agent_run_id, execution_epoch, operation_id, classifier_version, activity_domain, phase, outcome, credibility, coverage_level, source_authority, source_evidence_ids_json, first_evidence_sequence, last_evidence_sequence, revision, created_at, updated_at)
                 VALUES (?1, 0, 'one-operation', ?2, 'tool', 'terminal', 'succeeded', 'observed', 'fine_grained', 'core', '[\"trace-e1\",\"trace-e2\",\"trace-e3\"]', 1, 3, 3, ?3, ?3)",
                params![run_id, classifier, params.since.to_rfc3339()]
            ).unwrap();
        }
        for format in [3, 4] {
            database.connection().execute("INSERT INTO agent_run_execution_evidence(id,agent_run_id,execution_epoch,sequence,event_type,kind,phase,
                payload_preview_json,content_byte_count,is_truncated,occurred_at,operation_id,revision,storage_version,input_preview_json,result_preview_json,activity_meta_json)
                VALUES(?5,?1,0,?6+1,'runtime.action','tool_result','completed','{}',0,0,?2,?5,1,?6,'{}',?3,?4)",
                params![run_id,params.since.to_rfc3339(),json!({"idempotentReplay":false,"errorCode":null,"rawBody":"PRIVATE_NEW_CANARY"}).to_string(),
                    json!({"classifierVersion":CLASSIFIER_VERSION,"activityDomain":"tool","phase":"terminal","outcome":"succeeded",
                        "coverageLevel":"fine_grained","sourceAuthority":"core","credibility":"core_verified"}).to_string(),format!("trace-new-{format}"),format]).unwrap();
        }
        // Reject body hydration and any DML at SQLite's boundary.
        database
            .connection()
            .authorizer(Some(
                |context: rusqlite::hooks::AuthContext<'_>| match context.action {
                    AuthAction::Insert { .. }
                    | AuthAction::Update { .. }
                    | AuthAction::Delete { .. } => Authorization::Deny,
                    AuthAction::Read {
                        table_name: "managed_blob" | "memory_revision" | "conversation_message",
                        ..
                    } => Authorization::Deny,
                    AuthAction::Read {
                        table_name: "camp_message",
                        column_name,
                    } if !matches!(column_name, "id" | "author_type" | "source_agent_run_id") => {
                        Authorization::Deny
                    }
                    _ => Authorization::Allow,
                },
            ))
            .unwrap();
        let report = export(&mut database, &params).unwrap();
        assert_eq!(report["facts"]["runs"].as_array().unwrap().len(), 1);
        assert_eq!(report["facts"]["tools"].as_array().unwrap().len(), 3);
        assert_eq!(
            run_population(database.connection(), &params, 0).unwrap()["unaccounted"],
            1
        );
        assert_eq!(
            report["metrics"]["tools"]["bySource"]["core"]["terminalOutcomesInWindow"]["succeeded"],
            3
        );
        assert!(!report.to_string().contains("PRIVATE_"));
        assert!(!report.to_string().contains(workspace.to_str().unwrap()));
        assert!(
            database
                .connection()
                .prepare("SELECT body FROM camp_message")
                .is_err()
        );
        assert_eq!(
            report["population"],
            json!({"retainedRunsInWindow":3,"selected":1,"excludedByAutomation":2,
            "excludedByThread":0,"outsideThreadScope":0,"withoutThread":0,"unaccounted":0})
        );
        assert_eq!(report["facts"]["deliveries"].as_array().unwrap().len(), 2);
        assert!(
            report["facts"]["deliveries"]
                .as_array()
                .unwrap()
                .iter()
                .any(|d| d["deliveryKind"] == "user_message")
        );
        let handoff = report["facts"]["deliveries"]
            .as_array()
            .unwrap()
            .iter()
            .find(|d| d["deliveryId"] == "handoff")
            .unwrap();
        assert_eq!(handoff["deliveryKind"], "public_a2a");
        assert_eq!(handoff["sourceAgentRunId"], run_id);
        assert_eq!(handoff["status"], "pending");
        assert_eq!(report["metrics"]["a2a"]["openWaitReasonsAsOf"]["queued"], 1);
        assert_eq!(report["metrics"]["a2a"]["admittedInWindow"], 1);
        assert_eq!(
            report["coverage"]["deliveryHistory"],
            "current_row_state_only"
        );
        let mut only_automation = params.clone();
        only_automation.exclude_automation_ids.clear();
        only_automation.camp_ids.push(automation_camp.into());
        let scoped = export(&mut database, &only_automation).unwrap();
        assert_eq!(scoped["facts"]["runs"][0]["automationId"], "daily-analysis");
        assert_eq!(scoped["facts"]["runs"][0]["automationRunId"], "occurrence");
        assert_eq!(scoped["population"]["outsideThreadScope"], 2);
        assert_eq!(scoped["population"]["unaccounted"], 0);
        only_automation.camp_ids = vec![legacy_thread.into()];
        let historical = export(&mut database, &only_automation).unwrap();
        assert_eq!(historical["facts"]["runs"][0]["agentRunId"], legacy_run);
        assert_eq!(historical["facts"]["runs"][0]["threadId"], legacy_thread);
        assert_eq!(
            historical["facts"]["runs"][0]["automationRunId"],
            "legacy-occurrence"
        );
        let mut excluded = params;
        excluded.exclude_camp_ids.push(camp_id.to_string());
        let filtered = export(&mut database, &excluded).unwrap();
        assert_eq!(filtered["population"]["excludedByThread"], 1);
        assert_eq!(filtered["population"]["unaccounted"], 0);
        assert!(
            filtered["facts"]["deliveries"]
                .as_array()
                .unwrap()
                .is_empty()
        );
        assert!(filtered["facts"]["runs"].as_array().unwrap().is_empty());
        assert!(filtered["facts"]["tools"].as_array().unwrap().is_empty());
    }
}
