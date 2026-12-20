-- New installations start at projection schema 199 (migration 249).
-- Keep object definitions compatible with the in-place upgrade path.
-- SQLite creates the FTS shadow tables and sqlite_sequence itself.

-- Tables

CREATE TABLE schema_migration (
                version INTEGER PRIMARY KEY,
                applied_at TEXT NOT NULL
            );

CREATE TABLE project (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                kind TEXT NOT NULL DEFAULT 'git',
                root_path TEXT NOT NULL UNIQUE,
                git_common_dir TEXT NOT NULL,
                created_at TEXT NOT NULL,
                last_opened_at TEXT NOT NULL
            );

CREATE TABLE runtime_session (
                id TEXT PRIMARY KEY,
                task_id TEXT NOT NULL REFERENCES task(id),
                provider TEXT NOT NULL,
                native_thread_id TEXT,
                session_generation INTEGER NOT NULL DEFAULT 1,
                codex_version TEXT,
                cwd TEXT NOT NULL,
                status TEXT NOT NULL,
                started_at TEXT NOT NULL,
                last_seen_at TEXT NOT NULL
            );

CREATE TABLE turn (
                id TEXT PRIMARY KEY,
                runtime_session_id TEXT NOT NULL REFERENCES runtime_session(id),
                native_turn_id TEXT,
                user_input TEXT NOT NULL,
                status TEXT NOT NULL,
                started_at TEXT NOT NULL,
                finished_at TEXT,
                error_json TEXT
            );

CREATE TABLE artifact (
                id TEXT PRIMARY KEY,
                task_id TEXT NOT NULL REFERENCES task(id),
                kind TEXT NOT NULL,
                title TEXT NOT NULL,
                uri TEXT NOT NULL,
                metadata_json TEXT NOT NULL,
                created_at TEXT NOT NULL
            );

CREATE TABLE camp_member (
                camp_id TEXT NOT NULL REFERENCES camp(id),
                agent_id TEXT NOT NULL REFERENCES agent_profile(id),
                status TEXT NOT NULL CHECK(status IN ('active', 'left')),
                capability_overrides_json TEXT NOT NULL DEFAULT '{}',
                leave_requested_at TEXT,
                leave_request_command_id TEXT,
                pending_default_lead_successor_agent_id TEXT,
                version INTEGER NOT NULL DEFAULT 1,
                joined_at TEXT NOT NULL,
                left_at TEXT,
                PRIMARY KEY(camp_id, agent_id),
                CHECK (
                    (leave_requested_at IS NULL AND leave_request_command_id IS NULL)
                    OR
                    (leave_requested_at IS NOT NULL AND leave_request_command_id IS NOT NULL)
                )
            );

CREATE TABLE conversation_message (
                id TEXT PRIMARY KEY,
                conversation_id TEXT NOT NULL REFERENCES conversation(id),
                sequence INTEGER NOT NULL,
                author_type TEXT NOT NULL CHECK(author_type IN ('user', 'agent', 'system')),
                author_id TEXT NOT NULL,
                source_agent_run_id TEXT,
                body TEXT NOT NULL,
                source_camp_message_id TEXT REFERENCES camp_message(id),
                source_inbox_message_id TEXT,
                camp_turn_id TEXT REFERENCES camp_turn(id),
                agent_run_id TEXT REFERENCES agent_run(id),
                created_at TEXT NOT NULL, source_attachments_json TEXT NOT NULL DEFAULT '[]'
                    CHECK(json_valid(source_attachments_json)
                        AND json_type(source_attachments_json) = 'array'), quotes_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(quotes_json) AND json_type(quotes_json)='array'),
                UNIQUE(conversation_id, sequence),
                CHECK (
                    source_camp_message_id IS NULL
                    OR source_inbox_message_id IS NULL
                )
            );

CREATE TABLE action_execution (
                id TEXT PRIMARY KEY,
                agent_run_id TEXT NOT NULL REFERENCES agent_run(id),
                action_kind TEXT NOT NULL,
                action_schema_version TEXT NOT NULL,
                action_digest TEXT NOT NULL,
                digest_algorithm TEXT NOT NULL,
                canonicalization_version TEXT NOT NULL,
                canonical_input_json TEXT NOT NULL,
                input_completeness TEXT NOT NULL CHECK(input_completeness IN ('complete', 'partial')),
                action_summary TEXT NOT NULL,
                execution_authority TEXT NOT NULL CHECK(execution_authority IN ('core', 'runtime', 'external')),
                control_mode TEXT NOT NULL CHECK(control_mode IN ('mediated', 'intercepted', 'observed')),
                native_action_id TEXT,
                source_agent_run_execution_epoch INTEGER NOT NULL DEFAULT 0,
                native_request_method TEXT,
                native_request_id_json TEXT,
                native_item_id TEXT,
                native_thread_id TEXT,
                native_turn_id TEXT,
                native_response_context_json TEXT,
                first_observed_at TEXT,
                execute_before TEXT,
                policy_decision TEXT NOT NULL CHECK(policy_decision IN ('allow', 'ask', 'deny', 'observed')),
                policy_version TEXT NOT NULL,
                matched_policy_rule_ids_json TEXT NOT NULL DEFAULT '[]',
                status TEXT NOT NULL
                    CHECK(status IN ('prepared', 'executing', 'succeeded', 'failed', 'unknown', 'not_executed')),
                not_executed_reason TEXT,
                unknown_disposition TEXT CHECK(unknown_disposition IN ('active', 'abandoned')),
                attempt_count INTEGER NOT NULL DEFAULT 0,
                active_attempt_id TEXT,
                active_attempt_number INTEGER,
                action_execution_epoch INTEGER NOT NULL DEFAULT 0,
                agent_run_execution_epoch_at_dispatch INTEGER,
                execution_lease_owner TEXT,
                execution_lease_expires_at TEXT,
                dispatch_may_have_started_at TEXT,
                next_dispatch_at TEXT,
                cancel_requested_at TEXT,
                external_idempotency_key TEXT,
                idempotency_derivation_version TEXT,
                external_operation_id TEXT,
                result_code TEXT,
                result_schema_version TEXT,
                result_summary TEXT,
                result_data_json TEXT,
                result_blob_id TEXT,
                result_digest TEXT,
                effect_disposition TEXT CHECK(effect_disposition IN ('none', 'complete', 'partial', 'unknown')),
                resolution_source TEXT CHECK(resolution_source IN ('executor', 'runtime', 'reconciler', 'user', 'migration')),
                resolution_evidence_refs_json TEXT NOT NULL DEFAULT '[]',
                last_error_code TEXT,
                next_reconcile_at TEXT,
                version INTEGER NOT NULL DEFAULT 1,
                created_at TEXT NOT NULL,
                started_at TEXT,
                ended_at TEXT,
                updated_at TEXT NOT NULL, native_request_digest TEXT,
                UNIQUE(agent_run_id, native_action_id),
                CHECK(control_mode = 'observed' OR input_completeness = 'complete'),
                CHECK(control_mode <> 'observed' OR first_observed_at IS NOT NULL),
                CHECK (
                    (execution_lease_owner IS NULL AND execution_lease_expires_at IS NULL)
                    OR
                    (execution_lease_owner IS NOT NULL AND execution_lease_expires_at IS NOT NULL)
                ),
                CHECK (
                    (status = 'unknown' AND unknown_disposition IS NOT NULL)
                    OR
                    (status <> 'unknown' AND unknown_disposition IS NULL)
                ),
                CHECK (
                    (status = 'not_executed'
                        AND not_executed_reason IS NOT NULL
                        AND effect_disposition = 'none')
                    OR status <> 'not_executed'
                ),
                CHECK (
                    (status IN ('succeeded', 'failed', 'not_executed') AND ended_at IS NOT NULL)
                    OR
                    (status IN ('prepared', 'executing', 'unknown') AND ended_at IS NULL)
                )
            );

CREATE TABLE action_attempt (
                id TEXT PRIMARY KEY,
                action_id TEXT NOT NULL REFERENCES action_execution(id),
                attempt_number INTEGER NOT NULL,
                action_execution_epoch INTEGER NOT NULL,
                lease_owner TEXT NOT NULL,
                dispatch_may_have_started_at TEXT,
                external_operation_id TEXT,
                outcome TEXT CHECK(outcome IN ('succeeded', 'failed', 'unknown', 'not_dispatched')),
                started_at TEXT NOT NULL,
                ended_at TEXT,
                UNIQUE(action_id, attempt_number)
            );

CREATE TABLE runtime_delivery_checkpoint (
                id TEXT PRIMARY KEY,
                agent_run_id TEXT NOT NULL REFERENCES agent_run(id),
                action_id TEXT REFERENCES action_execution(id),
                delivery_kind TEXT NOT NULL
                    CHECK(delivery_kind IN ('authorization_resolution', 'action_result', 'cancellation')),
                payload_digest TEXT NOT NULL,
                payload_json TEXT NOT NULL,
                target_execution_epoch INTEGER NOT NULL,
                native_request_id TEXT,
                status TEXT NOT NULL
                    CHECK(status IN ('pending', 'delivering', 'acked', 'safely_closed', 'failed')),
                attempt_count INTEGER NOT NULL DEFAULT 0,
                available_at TEXT NOT NULL,
                lease_owner TEXT,
                lease_expires_at TEXT,
                acked_at TEXT,
                safely_closed_at TEXT,
                last_error TEXT,
                version INTEGER NOT NULL DEFAULT 1,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                UNIQUE(action_id, delivery_kind, payload_digest),
                CHECK (
                    (lease_owner IS NULL AND lease_expires_at IS NULL)
                    OR
                    (lease_owner IS NOT NULL AND lease_expires_at IS NOT NULL)
                )
            );

CREATE TABLE approval (
                    id TEXT PRIMARY KEY,
                    task_id TEXT REFERENCES task(id),
                    turn_id TEXT,
                    native_request_id TEXT,
                    approval_type TEXT,
                    reason TEXT,
                    request_json TEXT,
                    decision_json TEXT,

                    action_id TEXT UNIQUE REFERENCES action_execution(id),
                    action_kind TEXT,
                    action_digest TEXT,
                    digest_algorithm TEXT,
                    canonicalization_version TEXT,
                    action_summary TEXT,
                    requested_for_user_id TEXT,
                    request_policy_version TEXT,
                    matched_policy_rule_id TEXT,

                    status TEXT NOT NULL
                        CHECK(status IN ('pending', 'approved', 'declined', 'denied', 'cancelled', 'expired')),
                    decision_expires_at TEXT,
                    resolved_by_type TEXT,
                    resolved_by_id TEXT,
                    resolution_code TEXT,
                    resolution_reason TEXT,
                    version INTEGER NOT NULL DEFAULT 1,
                    requested_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    resolved_at TEXT, native_options_json TEXT NOT NULL DEFAULT '[]',

                    CHECK (
                        action_id IS NULL
                        OR (action_kind IS NOT NULL
                            AND action_digest IS NOT NULL
                            AND digest_algorithm IS NOT NULL
                            AND canonicalization_version IS NOT NULL
                            AND action_summary IS NOT NULL
                            AND requested_for_user_id IS NOT NULL
                            AND request_policy_version IS NOT NULL)
                    )
                );

CREATE TABLE event_sequence (
                singleton INTEGER PRIMARY KEY CHECK(singleton = 1),
                last_sequence INTEGER NOT NULL
            );

CREATE TABLE adapter_capability_snapshot (
                installation_id TEXT PRIMARY KEY
                    REFERENCES adapter_installation(id) ON DELETE CASCADE,
                reported_version TEXT,
                executable_fingerprint TEXT,
                authentication_status TEXT NOT NULL,
                probe_status TEXT NOT NULL,
                permission_schema_version INTEGER NOT NULL DEFAULT 1,
                capabilities_json TEXT NOT NULL DEFAULT '[]',
                protocols_json TEXT NOT NULL DEFAULT '[]',
                model_catalog_json TEXT NOT NULL DEFAULT '[]',
                permission_options_json TEXT NOT NULL DEFAULT '[]',
                observed_at TEXT,
                last_attempted_at TEXT NOT NULL,
                stale_at TEXT,
                last_error TEXT
            , permission_schema_digest TEXT NOT NULL DEFAULT 'sha256:unknown', last_successful_probe_at TEXT, native_session_compatibility_key TEXT, model_catalog_succeeded_at TEXT);

CREATE TABLE camp_view_state (
                    camp_id TEXT PRIMARY KEY REFERENCES camp(id),
                    last_seen_global_sequence INTEGER NOT NULL DEFAULT 0,
                    updated_at TEXT NOT NULL
                );

CREATE TABLE legacy_import_map (
                    source_type TEXT NOT NULL,
                    source_id TEXT NOT NULL,
                    target_entity_type TEXT NOT NULL,
                    target_entity_id TEXT NOT NULL,
                    imported_at TEXT NOT NULL,
                    PRIMARY KEY(source_type, source_id),
                    UNIQUE(target_entity_type, target_entity_id)
                );

CREATE TABLE migration_diagnostic (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    migration_version INTEGER NOT NULL,
                    code TEXT NOT NULL,
                    legacy_entity_type TEXT NOT NULL,
                    legacy_entity_id TEXT NOT NULL,
                    detail TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );

CREATE TABLE context_index_meta (
                    singleton INTEGER PRIMARY KEY CHECK(singleton = 1),
                    index_version INTEGER NOT NULL CHECK(index_version >= 1),
                    rebuilt_at TEXT NOT NULL
                );

CREATE TABLE camp_message_reference (
                    camp_message_id TEXT NOT NULL
                        REFERENCES camp_message(id) ON DELETE CASCADE,
                    kind TEXT NOT NULL
                        CHECK(kind IN ('adr', 'pr', 'issue', 'task')),
                    value TEXT NOT NULL,
                    PRIMARY KEY(camp_message_id, kind, value)
                );

CREATE TABLE camp_message_mention (
                    camp_message_id TEXT NOT NULL
                        REFERENCES camp_message(id) ON DELETE CASCADE,
                    agent_id TEXT NOT NULL REFERENCES agent_profile(id),
                    PRIMARY KEY(camp_message_id, agent_id)
                );

CREATE TABLE agent_run_execution_evidence (
                id TEXT PRIMARY KEY,
                agent_run_id TEXT NOT NULL REFERENCES agent_run(id) ON DELETE CASCADE,
                execution_epoch INTEGER NOT NULL CHECK(execution_epoch >= 0),
                sequence INTEGER NOT NULL CHECK(sequence >= 1),
                event_type TEXT NOT NULL,
                kind TEXT NOT NULL CHECK(kind IN (
                    'reasoning_summary', 'narration', 'plan', 'step',
                    'tool_call', 'tool_result', 'command', 'file_change'
                )),
                phase TEXT NOT NULL CHECK(phase IN (
                    'started', 'updated', 'completed', 'failed'
                )),
                source_event_key TEXT,
                payload_preview_json TEXT NOT NULL,
                content_blob_id TEXT REFERENCES managed_blob(id),
                content_byte_count INTEGER NOT NULL CHECK(content_byte_count >= 0),
                is_truncated INTEGER NOT NULL CHECK(is_truncated IN (0, 1)),
                occurred_at TEXT NOT NULL, operation_id TEXT, revision INTEGER
                CHECK(revision IS NULL OR revision >= 1), change_sequence INTEGER
                CHECK(change_sequence IS NULL OR change_sequence >= 1), input_preview_json TEXT
                CHECK(input_preview_json IS NULL OR json_valid(input_preview_json)), input_blob_id TEXT
                REFERENCES managed_blob(id), input_byte_count INTEGER
                CHECK(input_byte_count IS NULL OR input_byte_count >= 0), input_content_state TEXT
                CHECK(input_content_state IS NULL OR input_content_state IN (
                    'inline', 'blob', 'too_large', 'unavailable'
                )), result_preview_json TEXT
                CHECK(result_preview_json IS NULL OR json_valid(result_preview_json)), result_blob_id TEXT
                REFERENCES managed_blob(id), result_byte_count INTEGER
                CHECK(result_byte_count IS NULL OR result_byte_count >= 0), result_content_state TEXT
                CHECK(result_content_state IS NULL OR result_content_state IN (
                    'inline', 'blob', 'too_large', 'unavailable'
                )), updated_at TEXT, output_truncated INTEGER
                    CHECK(output_truncated IS NULL OR output_truncated IN (0, 1)), storage_version INTEGER NOT NULL DEFAULT 1, activity_meta_json TEXT, activity_started_at TEXT, activity_terminal_at TEXT, result_digest TEXT,
                UNIQUE(agent_run_id, sequence)
            );

CREATE TABLE adapter_probe_attempt (
                    id TEXT PRIMARY KEY,
                    installation_id TEXT NOT NULL
                        REFERENCES adapter_installation(id) ON DELETE CASCADE,
                    status TEXT NOT NULL CHECK(status IN ('ready', 'failed')),
                    failure_class TEXT NOT NULL CHECK(failure_class IN (
                        'none', 'transient', 'path_missing', 'identity_changed',
                        'authentication_required', 'incompatible'
                    )),
                    diagnostic_code TEXT,
                    candidate_path TEXT NOT NULL,
                    executable_fingerprint TEXT,
                    attempted_at TEXT NOT NULL,
                    retry_after TEXT
                , public_runtime_failure_json TEXT
                CHECK(
                    public_runtime_failure_json IS NULL
                    OR (
                        json_valid(public_runtime_failure_json)
                        AND json_type(public_runtime_failure_json) = 'object'
                    )
                ));

CREATE TABLE adapter_relocation_audit (
                    id TEXT PRIMARY KEY,
                    installation_id TEXT NOT NULL
                        REFERENCES adapter_installation(id) ON DELETE CASCADE,
                    previous_path TEXT NOT NULL,
                    next_path TEXT,
                    previous_fingerprint TEXT,
                    next_fingerprint TEXT,
                    source TEXT CHECK(source IS NULL OR source IN (
                        'manual', 'env', 'inherited_path', 'login_shell',
                        'known_location', 'custom'
                    )),
                    result TEXT NOT NULL CHECK(result IN ('succeeded', 'failed')),
                    diagnostic_code TEXT,
                    created_at TEXT NOT NULL
                );

CREATE TABLE native_session_resume_attempt (
                    conversation_id TEXT NOT NULL REFERENCES conversation(id) ON DELETE CASCADE,
                    installation_id TEXT NOT NULL REFERENCES adapter_installation(id),
                    installation_generation INTEGER NOT NULL CHECK(installation_generation >= 1),
                    status TEXT NOT NULL CHECK(status IN (
                        'attempting', 'succeeded', 'incompatible', 'ambiguous'
                    )),
                    attempted_at TEXT NOT NULL,
                    completed_at TEXT,
                    PRIMARY KEY(
                        conversation_id, installation_id, installation_generation
                    )
                );

CREATE TABLE runtime_search_environment_state (
                    singleton INTEGER PRIMARY KEY CHECK(singleton = 1),
                    generation INTEGER NOT NULL CHECK(generation >= 0),
                    captured_at TEXT NOT NULL
                );

CREATE TABLE memory_search_state (
                    singleton INTEGER PRIMARY KEY CHECK(singleton = 1),
                    status TEXT NOT NULL CHECK(status IN ('ready', 'unavailable')),
                    index_version INTEGER NOT NULL CHECK(index_version >= 1),
                    diagnostic_code TEXT,
                    rebuilt_at TEXT NOT NULL
                );

CREATE TABLE pending_execution_intent (
                id TEXT PRIMARY KEY,
                request_method TEXT NOT NULL CHECK(request_method = 'camp.messages.send'),
                camp_id TEXT REFERENCES camp(id) ON DELETE CASCADE,
                payload_json TEXT NOT NULL CHECK(length(payload_json) <= 262144),
                dispatch_digest TEXT NOT NULL,
                status TEXT NOT NULL CHECK(status IN (
                    'pending', 'resolving', 'failed', 'cancelled', 'consumed'
                )),
                diagnostic_code TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

CREATE TABLE runtime_resolution_job (
                id TEXT PRIMARY KEY,
                pending_execution_intent_id TEXT NOT NULL UNIQUE
                    REFERENCES pending_execution_intent(id) ON DELETE CASCADE,
                status TEXT NOT NULL CHECK(status IN (
                    'pending', 'running', 'failed', 'cancelled', 'completed'
                )),
                attempt_count INTEGER NOT NULL DEFAULT 0 CHECK(attempt_count >= 0),
                diagnostic_code TEXT,
                retry_after TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

CREATE TABLE runtime_executable_identity (
                installation_id TEXT PRIMARY KEY
                    REFERENCES adapter_installation(id) ON DELETE CASCADE,
                executable_path TEXT NOT NULL,
                executable_fingerprint TEXT NOT NULL,
                byte_size INTEGER NOT NULL CHECK(byte_size >= 0),
                modified_at_unix_nanos INTEGER NOT NULL,
                file_id TEXT,
                verified_at TEXT NOT NULL
            );

CREATE TABLE "camp" (
                    id TEXT PRIMARY KEY,
                    title TEXT NOT NULL,
                    name_origin TEXT NOT NULL DEFAULT 'default'
                        CHECK(name_origin IN ('default', 'generated', 'user')),
                    collaboration_mode TEXT NOT NULL DEFAULT 'peer'
                        CHECK(collaboration_mode IN ('peer', 'lead_coordinated')),
                    project_binding_kind TEXT NOT NULL
                        CHECK(project_binding_kind IN ('quick_chat', 'directory')),
                    project_path TEXT NOT NULL,
                    default_lead_agent_id TEXT,
                    last_message_sequence INTEGER NOT NULL DEFAULT 0,
                    version INTEGER NOT NULL DEFAULT 1,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                , activation_state TEXT NOT NULL DEFAULT 'active'
                CHECK(activation_state IN ('pending', 'active')), membership_generation INTEGER NOT NULL DEFAULT 1
                CHECK(membership_generation >= 1), attachment_revision INTEGER NOT NULL DEFAULT 0
                CHECK(attachment_revision >= 0), deletion_operation_id TEXT, deletion_requested_at TEXT, deletion_attempt_count INTEGER NOT NULL DEFAULT 0
                CHECK(deletion_attempt_count >= 0), deletion_next_attempt_at TEXT, deletion_last_error_code TEXT, deletion_attention_required INTEGER NOT NULL DEFAULT 0
                CHECK(deletion_attention_required IN (0, 1)), deletion_attention_revision INTEGER NOT NULL DEFAULT 0
                CHECK(deletion_attention_revision >= 0), navigation_activity_sequence INTEGER NOT NULL DEFAULT 0 CHECK(navigation_activity_sequence >= 0), navigation_activity_at TEXT, navigation_completion_sequence INTEGER NOT NULL DEFAULT 0 CHECK(navigation_completion_sequence >= 0), last_delivery_sequence INTEGER NOT NULL DEFAULT 0 CHECK(last_delivery_sequence>=0), history_activity_at TEXT, history_activity_message_id TEXT, history_activity_initialized INTEGER NOT NULL DEFAULT 0 CHECK(history_activity_initialized IN (0,1)), archived_at TEXT, conversation_shape TEXT NOT NULL DEFAULT 'group'
            CHECK(conversation_shape IN ('group','one_on_one')));

CREATE TABLE message_attachment (
                    id TEXT PRIMARY KEY,
                    camp_id TEXT NOT NULL REFERENCES camp(id),
                    camp_message_id TEXT REFERENCES camp_message(id),
                    conversation_message_id TEXT REFERENCES conversation_message(id),
                    position INTEGER NOT NULL CHECK(position >= 0),
                    display_name TEXT NOT NULL,
                    media_type TEXT NOT NULL,
                    byte_size INTEGER NOT NULL CHECK(byte_size >= 0),
                    content_digest TEXT NOT NULL,
                    storage_path TEXT NOT NULL UNIQUE,
                    preview_kind TEXT NOT NULL CHECK(preview_kind IN ('image', 'none')),
                    created_by_type TEXT NOT NULL
                        CHECK(created_by_type IN ('user', 'agent', 'system')),
                    created_by_id TEXT NOT NULL,
                    created_at TEXT NOT NULL, runtime_projection_state TEXT NOT NULL DEFAULT 'available'
                    CHECK(runtime_projection_state IN (
                        'pending','available','recovery_required','failed'
                    )), publication_operation_id TEXT
                        REFERENCES camp_attachment_view_operation(id), publication_semantic_revision INTEGER
                        CHECK(publication_semantic_revision IS NULL
                              OR publication_semantic_revision >= 1),
                    CHECK (
                        (camp_message_id IS NOT NULL AND conversation_message_id IS NULL)
                        OR
                        (camp_message_id IS NULL AND conversation_message_id IS NOT NULL)
                    ),
                    UNIQUE(camp_message_id, position),
                    UNIQUE(conversation_message_id, position)
                );

CREATE TABLE skill (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL UNIQUE,
                    origin TEXT NOT NULL CHECK(origin IN ('official', 'imported')),
                    enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0, 1)),
                    lifecycle_status TEXT NOT NULL DEFAULT 'active'
                        CHECK(lifecycle_status IN ('active', 'deleting')),
                    current_revision_id TEXT REFERENCES skill_revision(id),
                    version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    deletion_requested_at TEXT
                );

CREATE TABLE skill_revision (
                    id TEXT PRIMARY KEY,
                    skill_id TEXT NOT NULL REFERENCES skill(id) ON DELETE CASCADE,
                    revision INTEGER NOT NULL CHECK(revision >= 1),
                    name TEXT NOT NULL,
                    description TEXT NOT NULL,
                    source_type TEXT NOT NULL
                        CHECK(source_type IN ('bundled', 'local_folder', 'github')),
                    source_metadata_json TEXT NOT NULL,
                    content_digest TEXT NOT NULL,
                    risk_summary_json TEXT NOT NULL,
                    file_count INTEGER NOT NULL CHECK(file_count >= 1),
                    total_bytes INTEGER NOT NULL CHECK(total_bytes >= 1),
                    installed_at TEXT NOT NULL,
                    UNIQUE(skill_id, revision),
                    UNIQUE(id, skill_id)
                );

CREATE TABLE agent_id_sequence (
                    singleton INTEGER PRIMARY KEY CHECK(singleton = 1),
                    next_value INTEGER NOT NULL CHECK(next_value >= 1)
                );

CREATE TABLE agent_id_alias (
                    legacy_agent_id TEXT PRIMARY KEY,
                    current_agent_id TEXT NOT NULL UNIQUE,
                    migrated_at TEXT NOT NULL
                );

CREATE TABLE canonical_runtime_activity (
                agent_run_id TEXT NOT NULL REFERENCES agent_run(id) ON DELETE CASCADE,
                execution_epoch INTEGER NOT NULL CHECK(execution_epoch >= 0),
                operation_id TEXT NOT NULL,
                classifier_version TEXT NOT NULL,
                activity_domain TEXT NOT NULL,
                semantic_kind TEXT,
                tool_name TEXT,
                presentation_hint TEXT,
                phase TEXT NOT NULL CHECK(phase IN ('started', 'progress', 'terminal')),
                outcome TEXT NOT NULL CHECK(outcome IN ('succeeded', 'failed', 'denied', 'cancelled', 'not_executed', 'unsettled', 'unknown')),
                credibility TEXT NOT NULL,
                coverage_level TEXT NOT NULL CHECK(coverage_level IN ('fine_grained', 'run_level', 'unknown')),
                source_authority TEXT NOT NULL,
                source_evidence_ids_json TEXT NOT NULL,
                first_evidence_sequence INTEGER NOT NULL CHECK(first_evidence_sequence >= 1),
                last_evidence_sequence INTEGER NOT NULL CHECK(last_evidence_sequence >= first_evidence_sequence),
                revision INTEGER NOT NULL CHECK(revision >= 1),
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL, started_at TEXT, terminal_at TEXT, diff_projection_json TEXT,
                PRIMARY KEY(agent_run_id, execution_epoch, operation_id, classifier_version)
            );

CREATE TABLE rovai_data_contract (
                singleton INTEGER PRIMARY KEY CHECK(singleton = 1),
                contract_version TEXT NOT NULL,
                projection_schema_version INTEGER NOT NULL,
                classifier_version TEXT NOT NULL,
                reset_reason TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

CREATE TABLE message_delivery_attempt (
                id TEXT PRIMARY KEY,
                delivery_id TEXT NOT NULL
                    REFERENCES message_delivery(id) ON DELETE CASCADE,
                ordinal INTEGER NOT NULL CHECK(ordinal >= 1),
                retry_generation INTEGER NOT NULL DEFAULT 0
                    CHECK(retry_generation >= 0),
                trigger_kind TEXT NOT NULL CHECK(trigger_kind IN (
                    'accepted', 'target_run_ended', 'runtime_ready',
                    'capacity_released', 'explicit_retry'
                )),
                scheduler_correlation_id TEXT NOT NULL,
                status TEXT NOT NULL CHECK(status IN (
                    'attempting', 'waiting', 'materialized', 'failed', 'cancelled'
                )),
                wait_condition TEXT CHECK(wait_condition IN (
                    'target_busy', 'runtime_unavailable', 'capacity_unavailable'
                )),
                context_manifest_id TEXT,
                target_agent_run_id TEXT UNIQUE REFERENCES agent_run(id),
                failure_code TEXT,
                failure_detail_json TEXT CHECK(
                    failure_detail_json IS NULL OR json_valid(failure_detail_json)
                ),
                started_at TEXT NOT NULL,
                ended_at TEXT,
                UNIQUE(delivery_id, ordinal),
                CHECK(
                    (status = 'attempting' AND ended_at IS NULL)
                    OR (status <> 'attempting' AND ended_at IS NOT NULL)
                ),
                CHECK(
                    (status = 'waiting' AND wait_condition IS NOT NULL)
                    OR (status <> 'waiting' AND wait_condition IS NULL)
                )
            );

CREATE TABLE message_delivery_retry (
                id TEXT PRIMARY KEY,
                delivery_id TEXT NOT NULL
                    REFERENCES message_delivery(id) ON DELETE CASCADE,
                retry_generation INTEGER NOT NULL CHECK(retry_generation >= 1),
                command_id TEXT NOT NULL UNIQUE,
                actor_type TEXT NOT NULL CHECK(actor_type IN ('user', 'agent', 'system')),
                actor_id TEXT NOT NULL,
                reason TEXT,
                created_at TEXT NOT NULL,
                UNIQUE(delivery_id, retry_generation)
            );

CREATE TABLE "context_manifest_history_camp" (
                    context_manifest_id TEXT NOT NULL
                        REFERENCES "context_manifest"(id) ON DELETE CASCADE,
                    camp_id TEXT NOT NULL,
                    camp_title TEXT NOT NULL,
                    last_visible_activity_at TEXT NOT NULL,
                    PRIMARY KEY(context_manifest_id, camp_id)
                );

CREATE TABLE skill_projection_root_state (
                execution_root TEXT PRIMARY KEY,
                access_state TEXT NOT NULL DEFAULT 'active'
                    CHECK(access_state IN ('active', 'removed')),
                dirty INTEGER NOT NULL DEFAULT 0 CHECK(dirty IN (0, 1)),
                cleanup_required INTEGER NOT NULL DEFAULT 0
                    CHECK(cleanup_required IN (0, 1)),
                removed_at TEXT,
                updated_at TEXT NOT NULL,
                CHECK(access_state = 'removed' OR removed_at IS NULL)
            );

CREATE TABLE notification_change_clock (
                singleton INTEGER PRIMARY KEY CHECK(singleton = 1),
                current_sequence INTEGER NOT NULL DEFAULT 0 CHECK(current_sequence >= 0),
                retained_floor_sequence INTEGER NOT NULL DEFAULT 0
                    CHECK(retained_floor_sequence >= 0
                        AND retained_floor_sequence <= current_sequence)
            );

CREATE TABLE notification_episode_disposition (
                episode_id TEXT PRIMARY KEY REFERENCES notification_episode(id) ON DELETE CASCADE,
                cleared_through_attention_revision INTEGER NOT NULL DEFAULT 0
                    CHECK(cleared_through_attention_revision >= 0),
                updated_at TEXT NOT NULL
            );

CREATE TABLE notification_occurrence_disposition (
                occurrence_id TEXT PRIMARY KEY
                    REFERENCES notification_occurrence(id) ON DELETE CASCADE,
                acknowledged_at TEXT,
                satisfied_at TEXT,
                resolved_at TEXT,
                updated_at TEXT NOT NULL
            );

CREATE TABLE notification_preference (
                singleton INTEGER PRIMARY KEY CHECK(singleton = 1),
                heads_up_enabled INTEGER NOT NULL DEFAULT 1
                    CHECK(heads_up_enabled IN (0, 1)),
                approval_heads_up_enabled INTEGER NOT NULL DEFAULT 1
                    CHECK(approval_heads_up_enabled IN (0, 1)),
                user_mention_heads_up_enabled INTEGER NOT NULL DEFAULT 1
                    CHECK(user_mention_heads_up_enabled IN (0, 1)),
                turn_completed_heads_up_enabled INTEGER NOT NULL DEFAULT 1
                    CHECK(turn_completed_heads_up_enabled IN (0, 1)),
                turn_incomplete_heads_up_enabled INTEGER NOT NULL DEFAULT 1
                    CHECK(turn_incomplete_heads_up_enabled IN (0, 1)),
                version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
                updated_at TEXT NOT NULL
            , single_chat_heads_up_enabled INTEGER NOT NULL DEFAULT 1 CHECK(single_chat_heads_up_enabled IN (0,1)), mission_needs_you_heads_up_enabled INTEGER NOT NULL DEFAULT 1 CHECK(mission_needs_you_heads_up_enabled IN (0,1)), mission_status_heads_up_enabled INTEGER NOT NULL DEFAULT 1 CHECK(mission_status_heads_up_enabled IN (0,1)), task_status_heads_up_enabled INTEGER NOT NULL DEFAULT 0 CHECK(task_status_heads_up_enabled IN (0,1)), mission_statuses_json TEXT NOT NULL DEFAULT '["completed"]' CHECK(json_valid(mission_statuses_json) AND json_type(mission_statuses_json)='array'), task_statuses_json TEXT NOT NULL DEFAULT '["completed","blocked","cancelled"]' CHECK(json_valid(task_statuses_json) AND json_type(task_statuses_json)='array'));

CREATE TABLE "memory" (
                    id TEXT PRIMARY KEY,
                    scope_kind TEXT
                        CHECK(scope_kind IN ('hearth', 'companion', 'relationship')),
                    kind TEXT
                        CHECK(kind IN ('preference', 'agreement', 'lesson')),
                    creation_origin TEXT
                        CHECK(creation_origin IN (
                            'user', 'agent', 'accepted_hearth_review'
                        )),
                    companion_agent_id TEXT REFERENCES agent_profile(id),
                    relationship_agent_low_id TEXT REFERENCES agent_profile(id),
                    relationship_agent_high_id TEXT REFERENCES agent_profile(id),
                    relationship_direction TEXT
                        CHECK(relationship_direction IN ('mutual', 'directed')),
                    directed_actor_agent_id TEXT REFERENCES agent_profile(id),
                    lifecycle_status TEXT NOT NULL
                        CHECK(lifecycle_status IN ('active', 'retired', 'forgotten')),
                    current_revision_id TEXT REFERENCES "memory_revision"(id)
                        DEFERRABLE INITIALLY DEFERRED,
                    review_after TEXT,
                    version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    retired_at TEXT,
                    forgotten_at TEXT,
                    CHECK (
                        (
                            lifecycle_status = 'forgotten'
                            AND scope_kind IS NULL
                            AND kind IS NULL
                            AND creation_origin IS NULL
                            AND companion_agent_id IS NULL
                            AND relationship_agent_low_id IS NULL
                            AND relationship_agent_high_id IS NULL
                            AND relationship_direction IS NULL
                            AND directed_actor_agent_id IS NULL
                            AND current_revision_id IS NULL
                            AND review_after IS NULL
                            AND forgotten_at IS NOT NULL
                        )
                        OR
                        (
                            lifecycle_status IN ('active', 'retired')
                            AND scope_kind IS NOT NULL
                            AND kind IS NOT NULL
                            AND creation_origin IS NOT NULL
                            AND current_revision_id IS NOT NULL
                            AND forgotten_at IS NULL
                            AND (
                                (
                                    scope_kind = 'hearth'
                                    AND companion_agent_id IS NULL
                                    AND relationship_agent_low_id IS NULL
                                    AND relationship_agent_high_id IS NULL
                                    AND relationship_direction IS NULL
                                    AND directed_actor_agent_id IS NULL
                                )
                                OR
                                (
                                    scope_kind = 'companion'
                                    AND companion_agent_id IS NOT NULL
                                    AND relationship_agent_low_id IS NULL
                                    AND relationship_agent_high_id IS NULL
                                    AND relationship_direction IS NULL
                                    AND directed_actor_agent_id IS NULL
                                )
                                OR
                                (
                                    scope_kind = 'relationship'
                                    AND companion_agent_id IS NULL
                                    AND relationship_agent_low_id IS NOT NULL
                                    AND relationship_agent_high_id IS NOT NULL
                                    AND relationship_agent_low_id <
                                        relationship_agent_high_id
                                    AND relationship_direction IS NOT NULL
                                    AND kind IN ('agreement', 'lesson')
                                    AND (
                                        (
                                            relationship_direction = 'mutual'
                                            AND directed_actor_agent_id IS NULL
                                        )
                                        OR
                                        (
                                            relationship_direction = 'directed'
                                            AND directed_actor_agent_id IN (
                                                relationship_agent_low_id,
                                                relationship_agent_high_id
                                            )
                                        )
                                    )
                                )
                            )
                        )
                    )
                );

CREATE TABLE "memory_revision" (
                    id TEXT PRIMARY KEY,
                    memory_id TEXT NOT NULL REFERENCES "memory"(id)
                        DEFERRABLE INITIALLY DEFERRED,
                    body TEXT,
                    body_utf8_bytes INTEGER CHECK(
                        body_utf8_bytes IS NULL
                        OR body_utf8_bytes BETWEEN 1 AND 2048
                    ),
                    body_digest TEXT,
                    actor_kind TEXT CHECK(actor_kind IN ('user', 'agent')),
                    actor_id TEXT,
                    source_camp_id TEXT,
                    source_agent_run_id TEXT,
                    source_execution_epoch INTEGER CHECK(
                        source_execution_epoch IS NULL OR source_execution_epoch >= 1
                    ),
                    created_from_hearth_review_item_id TEXT
                        REFERENCES "hearth_review_item"(id)
                        DEFERRABLE INITIALLY DEFERRED,
                    created_at TEXT NOT NULL,
                    cleared_at TEXT,
                    CHECK (
                        (
                            body IS NOT NULL
                            AND length(body) > 0
                            AND body_utf8_bytes IS NOT NULL
                            AND body_digest IS NOT NULL
                            AND actor_kind IS NOT NULL
                            AND actor_id IS NOT NULL
                            AND cleared_at IS NULL
                            AND (
                                (
                                    actor_kind = 'user'
                                    AND source_camp_id IS NULL
                                    AND source_agent_run_id IS NULL
                                    AND source_execution_epoch IS NULL
                                )
                                OR
                                (
                                    actor_kind = 'agent'
                                    AND source_camp_id IS NOT NULL
                                    AND source_agent_run_id IS NOT NULL
                                    AND source_execution_epoch IS NOT NULL
                                )
                            )
                        )
                        OR
                        (
                            body IS NULL
                            AND body_utf8_bytes IS NULL
                            AND body_digest IS NULL
                            AND actor_kind IS NULL
                            AND actor_id IS NULL
                            AND source_camp_id IS NULL
                            AND source_agent_run_id IS NULL
                            AND source_execution_epoch IS NULL
                            AND created_from_hearth_review_item_id IS NULL
                            AND cleared_at IS NOT NULL
                        )
                    )
                );

CREATE TABLE "memory_revision_retrieval_key" (
                    revision_id TEXT NOT NULL
                        REFERENCES "memory_revision"(id) ON DELETE CASCADE,
                    position INTEGER NOT NULL CHECK(position BETWEEN 0 AND 2),
                    normalized_key TEXT NOT NULL CHECK(
                        length(normalized_key) > 0 AND length(normalized_key) <= 24
                    ),
                    PRIMARY KEY(revision_id, position),
                    UNIQUE(revision_id, normalized_key)
                );

CREATE TABLE "hearth_review_item" (
                    id TEXT PRIMARY KEY,
                    requested_action TEXT NOT NULL
                        CHECK(requested_action IN ('add', 'revise')),
                    status TEXT NOT NULL
                        CHECK(status IN ('pending', 'accepted', 'rejected', 'invalidated')),
                    candidate_kind TEXT
                        CHECK(candidate_kind IN ('preference', 'agreement', 'lesson')),
                    candidate_body TEXT,
                    candidate_body_utf8_bytes INTEGER CHECK(
                        candidate_body_utf8_bytes IS NULL
                        OR candidate_body_utf8_bytes BETWEEN 1 AND 2048
                    ),
                    candidate_retrieval_keys_json TEXT,
                    target_memory_id TEXT REFERENCES "memory"(id),
                    base_revision_id TEXT REFERENCES "memory_revision"(id),
                    pending_key_digest TEXT,
                    source_agent_id TEXT NOT NULL,
                    source_camp_id TEXT NOT NULL,
                    source_agent_run_id TEXT NOT NULL,
                    source_execution_epoch INTEGER NOT NULL
                        CHECK(source_execution_epoch >= 1),
                    accepted_memory_id TEXT REFERENCES "memory"(id),
                    accepted_revision_id TEXT REFERENCES "memory_revision"(id),
                    resolved_by_user_id TEXT,
                    invalidation_reason TEXT CHECK(
                        invalidation_reason IN (
                            'target_forgotten', 'exact_candidate_published'
                        )
                    ),
                    edited_before_acceptance INTEGER CHECK(
                        edited_before_acceptance IS NULL
                        OR edited_before_acceptance IN (0, 1)
                    ),
                    version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
                    created_at TEXT NOT NULL,
                    resolved_at TEXT,
                    candidate_cleared_at TEXT,
                    CHECK (
                        (
                            status = 'pending'
                            AND candidate_body IS NOT NULL
                            AND length(candidate_body) > 0
                            AND candidate_body_utf8_bytes IS NOT NULL
                            AND candidate_retrieval_keys_json IS NOT NULL
                            AND candidate_cleared_at IS NULL
                            AND pending_key_digest IS NOT NULL
                            AND resolved_at IS NULL
                            AND accepted_memory_id IS NULL
                            AND accepted_revision_id IS NULL
                            AND resolved_by_user_id IS NULL
                            AND invalidation_reason IS NULL
                            AND edited_before_acceptance IS NULL
                            AND (
                                (
                                    requested_action = 'add'
                                    AND candidate_kind IS NOT NULL
                                    AND target_memory_id IS NULL
                                    AND base_revision_id IS NULL
                                )
                                OR
                                (
                                    requested_action = 'revise'
                                    AND candidate_kind IS NULL
                                    AND target_memory_id IS NOT NULL
                                    AND base_revision_id IS NOT NULL
                                )
                            )
                        )
                        OR
                        (
                            status = 'accepted'
                            AND candidate_kind IS NULL
                            AND candidate_body IS NULL
                            AND candidate_body_utf8_bytes IS NULL
                            AND candidate_retrieval_keys_json IS NULL
                            AND candidate_cleared_at IS NOT NULL
                            AND pending_key_digest IS NULL
                            AND accepted_memory_id IS NOT NULL
                            AND accepted_revision_id IS NOT NULL
                            AND resolved_by_user_id IS NOT NULL
                            AND invalidation_reason IS NULL
                            AND edited_before_acceptance IN (0, 1)
                            AND resolved_at IS NOT NULL
                        )
                        OR
                        (
                            status = 'rejected'
                            AND candidate_kind IS NULL
                            AND candidate_body IS NULL
                            AND candidate_body_utf8_bytes IS NULL
                            AND candidate_retrieval_keys_json IS NULL
                            AND candidate_cleared_at IS NOT NULL
                            AND pending_key_digest IS NULL
                            AND accepted_memory_id IS NULL
                            AND accepted_revision_id IS NULL
                            AND resolved_by_user_id IS NOT NULL
                            AND invalidation_reason IS NULL
                            AND edited_before_acceptance IS NULL
                            AND resolved_at IS NOT NULL
                        )
                        OR
                        (
                            status = 'invalidated'
                            AND candidate_kind IS NULL
                            AND candidate_body IS NULL
                            AND candidate_body_utf8_bytes IS NULL
                            AND candidate_retrieval_keys_json IS NULL
                            AND candidate_cleared_at IS NOT NULL
                            AND pending_key_digest IS NULL
                            AND accepted_memory_id IS NULL
                            AND accepted_revision_id IS NULL
                            AND resolved_by_user_id IS NULL
                            AND invalidation_reason IS NOT NULL
                            AND edited_before_acceptance IS NULL
                            AND resolved_at IS NOT NULL
                        )
                    )
                );

CREATE TABLE "memory_supersession" (
                    predecessor_memory_id TEXT NOT NULL REFERENCES "memory"(id),
                    successor_memory_id TEXT NOT NULL REFERENCES "memory"(id),
                    created_at TEXT NOT NULL,
                    PRIMARY KEY(predecessor_memory_id, successor_memory_id),
                    CHECK(predecessor_memory_id <> successor_memory_id)
                );

CREATE TABLE memory_access_evidence (
                id TEXT PRIMARY KEY,
                native_binding_id TEXT NOT NULL,
                native_binding_generation INTEGER NOT NULL
                    CHECK(native_binding_generation >= 1),
                agent_id TEXT NOT NULL,
                camp_id TEXT NOT NULL,
                evidence_kind TEXT NOT NULL
                    CHECK(evidence_kind IN ('entrypoint', 'view', 'search', 'read')),
                query_digest TEXT,
                memory_id TEXT NOT NULL,
                observed_revision_id TEXT,
                authorization_basis_digest TEXT NOT NULL,
                outcome TEXT NOT NULL CHECK(outcome IN (
                    'current', 'revision_changed', 'inactive', 'deleted',
                    'access_changed', 'unavailable'
                )),
                created_at TEXT NOT NULL
            );

CREATE TABLE gather_record (
                    id TEXT PRIMARY KEY,
                    camp_id TEXT NOT NULL REFERENCES camp(id) ON DELETE CASCADE,
                    camp_turn_id TEXT NOT NULL REFERENCES camp_turn(id) ON DELETE CASCADE,
                    request_message_id TEXT NOT NULL UNIQUE
                        REFERENCES camp_message(id) ON DELETE CASCADE,
                    initiator_agent_id TEXT NOT NULL REFERENCES agent_profile(id),
                    initiator_agent_run_id TEXT NOT NULL REFERENCES agent_run(id),
                    initiator_conversation_id TEXT NOT NULL REFERENCES conversation(id),
                    command_id TEXT NOT NULL UNIQUE,
                    status TEXT NOT NULL CHECK(status IN (
                        'collecting', 'ready', 'completing', 'completed',
                        'completion_failed', 'cancelled'
                    )),
                    completion_input_schema_version INTEGER,
                    completion_input_json TEXT CHECK(
                        completion_input_json IS NULL OR json_valid(completion_input_json)
                    ),
                    completion_input_digest TEXT,
                    completion_delivery_id TEXT UNIQUE,
                    completion_run_id TEXT UNIQUE REFERENCES agent_run(id),
                    cancellation_reason_code TEXT,
                    version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
                    created_at TEXT NOT NULL,
                    ready_at TEXT,
                    completion_started_at TEXT,
                    completed_at TEXT,
                    cancelled_at TEXT,
                    updated_at TEXT NOT NULL,
                    CHECK(
                        (status IN ('ready', 'completing', 'completed', 'completion_failed')
                         AND completion_input_schema_version IS NOT NULL
                         AND completion_input_json IS NOT NULL
                         AND completion_input_digest IS NOT NULL
                         AND completion_delivery_id IS NOT NULL
                         AND ready_at IS NOT NULL)
                        OR status IN ('collecting', 'cancelled')
                    ),
                    CHECK(
                        completion_run_id IS NULL
                        OR status IN ('completing', 'completed', 'completion_failed', 'cancelled')
                    )
                );

CREATE TABLE gather_item (
                    dispatch_delivery_id TEXT PRIMARY KEY
                        REFERENCES message_delivery(id) ON DELETE CASCADE,
                    gather_id TEXT NOT NULL REFERENCES gather_record(id) ON DELETE CASCADE,
                    recipient_agent_id TEXT NOT NULL REFERENCES agent_profile(id),
                    active_retry_generation INTEGER NOT NULL DEFAULT 0
                        CHECK(active_retry_generation >= 0),
                    target_agent_run_id TEXT REFERENCES agent_run(id),
                    status TEXT NOT NULL CHECK(status IN (
                        'pending', 'running', 'succeeded', 'failed',
                        'cancelled', 'interrupted_before_dispatch'
                    )),
                    terminal_source TEXT CHECK(terminal_source IN ('delivery', 'agent_run')),
                    fallback_summary TEXT,
                    fallback_summary_digest TEXT,
                    fallback_summary_original_bytes INTEGER
                        CHECK(fallback_summary_original_bytes IS NULL
                              OR fallback_summary_original_bytes >= 0),
                    fallback_summary_truncated INTEGER NOT NULL DEFAULT 0
                        CHECK(fallback_summary_truncated IN (0, 1)),
                    error_code TEXT,
                    terminal_resolution_source TEXT,
                    terminal_reason_code TEXT,
                    version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
                    created_at TEXT NOT NULL,
                    started_at TEXT,
                    ended_at TEXT,
                    updated_at TEXT NOT NULL,
                    UNIQUE(gather_id, recipient_agent_id),
                    CHECK(
                        (status IN ('pending', 'running')
                         AND terminal_source IS NULL AND ended_at IS NULL)
                        OR (status IN ('succeeded', 'failed', 'cancelled',
                                      'interrupted_before_dispatch')
                            AND terminal_source IS NOT NULL AND ended_at IS NOT NULL)
                    ),
                    CHECK(
                        (status = 'pending' AND target_agent_run_id IS NULL)
                        OR status <> 'pending'
                    ),
                    CHECK(
                        fallback_summary IS NULL
                        OR (fallback_summary_digest IS NOT NULL
                            AND fallback_summary_original_bytes IS NOT NULL)
                    )
                );

CREATE TABLE runtime_usage_collection_state (
                singleton_id INTEGER PRIMARY KEY CHECK(singleton_id = 1),
                schema_version INTEGER NOT NULL CHECK(schema_version = 2),
                collection_epoch TEXT NOT NULL UNIQUE,
                collection_started_at TEXT NOT NULL
            );

CREATE TABLE runtime_usage_run_summary (
                collection_epoch TEXT NOT NULL,
                agent_run_id TEXT NOT NULL,
                runtime_kind TEXT NOT NULL,
                runtime_version TEXT,
                provider_key TEXT,
                model_key TEXT,
                service_tier TEXT,
                parser_version INTEGER NOT NULL CHECK(parser_version >= 1),
                eligible_mask INTEGER NOT NULL CHECK(eligible_mask >= 0),
                input_semantics TEXT NOT NULL CHECK(input_semantics IN (
                    'exclusive_buckets', 'cache_inclusive_total', 'unknown'
                )),
                usage_source TEXT,
                usage_quality TEXT,
                prompt_input_total_tokens INTEGER
                    CHECK(prompt_input_total_tokens IS NULL OR prompt_input_total_tokens >= 0),
                uncached_input_tokens INTEGER
                    CHECK(uncached_input_tokens IS NULL OR uncached_input_tokens >= 0),
                cache_read_tokens INTEGER
                    CHECK(cache_read_tokens IS NULL OR cache_read_tokens >= 0),
                cache_write_tokens INTEGER
                    CHECK(cache_write_tokens IS NULL OR cache_write_tokens >= 0),
                output_tokens INTEGER
                    CHECK(output_tokens IS NULL OR output_tokens >= 0),
                reasoning_output_tokens INTEGER
                    CHECK(reasoning_output_tokens IS NULL OR reasoning_output_tokens >= 0),
                cache_observable_request_count INTEGER
                    CHECK(cache_observable_request_count IS NULL OR cache_observable_request_count >= 0),
                cache_hit_request_count INTEGER
                    CHECK(cache_hit_request_count IS NULL OR cache_hit_request_count >= 0),
                cost_amount_decimal TEXT,
                cost_currency TEXT,
                cost_kind TEXT,
                cost_source TEXT,
                pricing_catalog_version TEXT,
                enrolled_at TEXT NOT NULL,
                first_observed_at TEXT,
                last_observed_at TEXT,
                finalized_at TEXT, observed_service_tier TEXT, display_total_tokens INTEGER
            CHECK(display_total_tokens IS NULL OR (typeof(display_total_tokens)='integer' AND display_total_tokens>=0)),
                PRIMARY KEY(collection_epoch, agent_run_id),
                FOREIGN KEY(collection_epoch)
                    REFERENCES runtime_usage_collection_state(collection_epoch),
                CHECK(
                    (cost_amount_decimal IS NULL AND cost_currency IS NULL
                     AND cost_kind IS NULL AND cost_source IS NULL)
                    OR
                    (cost_amount_decimal IS NOT NULL AND cost_currency IS NOT NULL
                     AND cost_kind IS NOT NULL AND cost_source IS NOT NULL)
                ),
                CHECK(
                    reasoning_output_tokens IS NULL OR output_tokens IS NULL
                    OR reasoning_output_tokens <= output_tokens
                ),
                CHECK(
                    cache_hit_request_count IS NULL
                    OR cache_observable_request_count IS NULL
                    OR cache_hit_request_count <= cache_observable_request_count
                )
            );

CREATE TABLE runtime_usage_hourly (
                collection_epoch TEXT NOT NULL,
                bucket_start_at TEXT NOT NULL,
                runtime_kind TEXT NOT NULL,
                provider_key TEXT,
                model_key TEXT,
                prompt_input_total_tokens INTEGER
                    CHECK(prompt_input_total_tokens IS NULL OR prompt_input_total_tokens >= 0),
                uncached_input_tokens INTEGER
                    CHECK(uncached_input_tokens IS NULL OR uncached_input_tokens >= 0),
                cache_read_tokens INTEGER
                    CHECK(cache_read_tokens IS NULL OR cache_read_tokens >= 0),
                cache_write_tokens INTEGER
                    CHECK(cache_write_tokens IS NULL OR cache_write_tokens >= 0),
                output_tokens INTEGER
                    CHECK(output_tokens IS NULL OR output_tokens >= 0),
                reasoning_output_tokens INTEGER
                    CHECK(reasoning_output_tokens IS NULL OR reasoning_output_tokens >= 0),
                cache_observable_request_count INTEGER
                    CHECK(cache_observable_request_count IS NULL OR cache_observable_request_count >= 0),
                cache_hit_request_count INTEGER
                    CHECK(cache_hit_request_count IS NULL OR cache_hit_request_count >= 0),
                last_updated_at TEXT NOT NULL,
                FOREIGN KEY(collection_epoch)
                    REFERENCES runtime_usage_collection_state(collection_epoch)
            );

CREATE TABLE runtime_cost_reconciliation_bucket (
                collection_epoch TEXT NOT NULL,
                provider_key TEXT NOT NULL,
                billing_scope_digest TEXT NOT NULL,
                currency TEXT NOT NULL,
                bucket_start_at TEXT NOT NULL,
                bucket_end_at TEXT NOT NULL,
                provider_cost_decimal TEXT NOT NULL,
                reconciled_through_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                PRIMARY KEY(
                    collection_epoch, provider_key, billing_scope_digest,
                    currency, bucket_start_at, bucket_end_at
                ),
                FOREIGN KEY(collection_epoch)
                    REFERENCES runtime_usage_collection_state(collection_epoch)
            );

CREATE TABLE runtime_usage_checkpoint (
                collection_epoch TEXT NOT NULL,
                agent_run_id TEXT NOT NULL,
                execution_epoch INTEGER NOT NULL CHECK(execution_epoch >= 1),
                checkpoint_key TEXT NOT NULL,
                runtime_kind TEXT NOT NULL,
                parser_version INTEGER NOT NULL CHECK(parser_version >= 1),
                source_kind TEXT NOT NULL,
                counter_mode TEXT NOT NULL CHECK(counter_mode IN (
                    'delta', 'cumulative', 'gauge'
                )),
                last_event_digest TEXT NOT NULL,
                prompt_input_total_baseline INTEGER,
                uncached_input_baseline INTEGER,
                cache_read_baseline INTEGER,
                cache_write_baseline INTEGER,
                output_baseline INTEGER,
                reasoning_output_baseline INTEGER,
                cache_observable_request_baseline INTEGER,
                cache_hit_request_baseline INTEGER,
                cumulative_cost_baseline_decimal TEXT,
                cumulative_cost_currency TEXT,
                updated_at TEXT NOT NULL,
                expires_at TEXT NOT NULL, native_total_baseline INTEGER,
                PRIMARY KEY(
                    collection_epoch, agent_run_id,
                    execution_epoch, checkpoint_key
                ),
                FOREIGN KEY(collection_epoch, agent_run_id)
                    REFERENCES runtime_usage_run_summary(
                        collection_epoch, agent_run_id
                    ) ON DELETE CASCADE
            );

CREATE TABLE skill_projection_run_registration (
                agent_run_id TEXT PRIMARY KEY
                    REFERENCES agent_run(id) ON DELETE CASCADE,
                execution_epoch INTEGER NOT NULL CHECK(execution_epoch >= 1),
                execution_root TEXT NOT NULL,
                root_identity TEXT NOT NULL CHECK(length(root_identity) = 49),
                registered_at TEXT NOT NULL
            );

CREATE TABLE camp_attachment_view (
                    camp_id TEXT PRIMARY KEY,
                    state TEXT NOT NULL CHECK(state IN (
                        'initializing','ready','mutating','rebuilding',
                        'integrity_failed','cleanup_pending'
                    )),
                    generation INTEGER NOT NULL CHECK(generation >= 0),
                    root_relative_path TEXT NOT NULL,
                    root_identity_digest TEXT NOT NULL,
                    entry_count INTEGER NOT NULL CHECK(entry_count >= 0),
                    aggregate_bytes INTEGER NOT NULL CHECK(aggregate_bytes >= 0),
                    catalog_digest TEXT NOT NULL,
                    active_operation_id TEXT,
                    last_error_code TEXT,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                , catalog_revision INTEGER NOT NULL DEFAULT 0
                        CHECK(catalog_revision >= 0), semantic_catalog_digest TEXT NOT NULL DEFAULT
                        '4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945', semantic_revision INTEGER NOT NULL DEFAULT 0
                        CHECK(semantic_revision >= 0), resolved_revision INTEGER NOT NULL DEFAULT 0
                        CHECK(resolved_revision >= 0 AND resolved_revision <= semantic_revision), resolution_digest TEXT NOT NULL DEFAULT
                        '4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945');

CREATE TABLE camp_attachment_view_entry (
                    camp_id TEXT NOT NULL,
                    attachment_id TEXT NOT NULL,
                    kind TEXT NOT NULL CHECK(kind IN ('file','directory')),
                    byte_size INTEGER NOT NULL CHECK(byte_size >= 0),
                    file_count INTEGER NOT NULL CHECK(file_count >= 0),
                    directory_count INTEGER NOT NULL CHECK(directory_count >= 0),
                    node_count INTEGER NOT NULL CHECK(node_count >= 1),
                    content_digest TEXT NOT NULL,
                    authority_safe_leaf TEXT NOT NULL,
                    root_relative_final_path TEXT NOT NULL,
                    entry_identity_digest TEXT NOT NULL,
                    published_generation INTEGER NOT NULL CHECK(published_generation >= 1),
                    publication_operation_id TEXT NOT NULL,
                    created_at TEXT NOT NULL, published_catalog_revision INTEGER NOT NULL DEFAULT 1
                        CHECK(published_catalog_revision >= 1),
                    PRIMARY KEY(camp_id, attachment_id),
                    UNIQUE(root_relative_final_path)
                );

CREATE TABLE camp_attachment_view_operation (
                    id TEXT PRIMARY KEY,
                    camp_id TEXT NOT NULL,
                    kind TEXT NOT NULL CHECK(kind IN (
                        'publish','initial_backfill','controlled_rebuild','camp_delete_cleanup'
                    )),
                    status TEXT NOT NULL CHECK(status IN (
                        'planned','copying','staged','gated','promoting','promoted',
                        'committing','committed','completed','rolling_back',
                        'rolled_back','recovery_required'
                    )),
                    command_id TEXT NOT NULL,
                    draft_revision INTEGER,
                    reserved_bytes INTEGER NOT NULL CHECK(reserved_bytes >= 0),
                    cleanup_root_relative_path TEXT,
                    cleanup_root_identity_digest TEXT,
                    previous_view_state TEXT CHECK(previous_view_state IS NULL OR previous_view_state IN (
                        'initializing','ready','mutating','rebuilding',
                        'integrity_failed','cleanup_pending'
                    )),
                    error_code TEXT,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    completed_at TEXT, source_kind TEXT NOT NULL DEFAULT 'legacy'
                        CHECK(source_kind IN ('legacy','composer','agent')), camp_message_id TEXT REFERENCES camp_message(id), semantic_revision INTEGER
                        CHECK(semantic_revision IS NULL OR semantic_revision >= 1), resolution_state TEXT NOT NULL DEFAULT 'unresolved'
                        CHECK(resolution_state IN ('unresolved','available','failed')), resolution_ledger_digest TEXT, terminal_failure_code TEXT, deletion_attempt_count INTEGER NOT NULL DEFAULT 0
                    CHECK(deletion_attempt_count >= 0), deletion_next_attempt_at TEXT, deletion_attention_required INTEGER NOT NULL DEFAULT 0
                    CHECK(deletion_attention_required IN (0, 1)), deletion_attention_revision INTEGER NOT NULL DEFAULT 0
                    CHECK(deletion_attention_revision >= 0),
                    CHECK(
                        (kind = 'camp_delete_cleanup'
                         AND cleanup_root_relative_path IS NOT NULL
                         AND previous_view_state IS NOT NULL)
                        OR
                        (kind <> 'camp_delete_cleanup'
                         AND cleanup_root_relative_path IS NULL
                         AND cleanup_root_identity_digest IS NULL
                         AND previous_view_state IS NULL)
                    )
                );

CREATE TABLE camp_attachment_view_operation_entry (
                    operation_id TEXT NOT NULL
                        REFERENCES camp_attachment_view_operation(id) ON DELETE CASCADE,
                    attachment_id TEXT NOT NULL,
                    state TEXT NOT NULL CHECK(state IN (
                        'planned','copied','promoted','committed','rolled_back'
                    )),
                    media_type TEXT NOT NULL,
                    expected_byte_size INTEGER NOT NULL CHECK(expected_byte_size >= 0),
                    expected_content_digest TEXT NOT NULL,
                    authority_storage_path TEXT NOT NULL,
                    authority_safe_leaf TEXT,
                    kind TEXT CHECK(kind IS NULL OR kind IN ('file','directory')),
                    file_count INTEGER CHECK(file_count IS NULL OR file_count >= 0),
                    directory_count INTEGER CHECK(directory_count IS NULL OR directory_count >= 0),
                    node_count INTEGER CHECK(node_count IS NULL OR node_count >= 1),
                    root_relative_staging_path TEXT NOT NULL,
                    root_relative_final_path TEXT NOT NULL,
                    staging_identity_digest TEXT,
                    final_identity_digest TEXT,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    PRIMARY KEY(operation_id, attachment_id)
                );

CREATE TABLE camp_attachment_publication_resolution (
                    camp_id TEXT NOT NULL REFERENCES camp(id) ON DELETE CASCADE,
                    semantic_revision INTEGER NOT NULL CHECK(semantic_revision >= 1),
                    operation_id TEXT REFERENCES camp_attachment_view_operation(id),
                    outcome TEXT NOT NULL CHECK(outcome IN ('available','failed')),
                    entry_digest TEXT,
                    tombstone_digest TEXT,
                    failure_code TEXT,
                    resolved_at TEXT NOT NULL,
                    PRIMARY KEY(camp_id, semantic_revision),
                    CHECK(
                        (outcome = 'available' AND entry_digest IS NOT NULL
                         AND tombstone_digest IS NULL AND failure_code IS NULL)
                        OR
                        (outcome = 'failed' AND entry_digest IS NULL
                         AND tombstone_digest IS NOT NULL AND failure_code IS NOT NULL)
                    )
                );

CREATE TABLE "native_session_compaction_observation" (
                    id TEXT PRIMARY KEY,
                    observer_lease_id TEXT NOT NULL
                        REFERENCES "native_session_compaction_observer_lease"(id),
                    native_binding_id TEXT NOT NULL,
                    native_binding_generation INTEGER NOT NULL
                        CHECK(native_binding_generation >= 1),
                    source_observation_id TEXT NOT NULL,
                    source_signal TEXT NOT NULL,
                    admission_point TEXT NOT NULL,
                    source_event_digest TEXT NOT NULL,
                    requested_revision INTEGER NOT NULL CHECK(requested_revision >= 1),
                    observed_at TEXT NOT NULL,
                    committed_at TEXT NOT NULL,
                    UNIQUE(
                        native_binding_id, native_binding_generation,
                        source_observation_id
                    )
                );

CREATE TABLE runtime_entrypoint_locator_identity (
                installation_id TEXT PRIMARY KEY
                    REFERENCES adapter_installation(id) ON DELETE CASCADE,
                entrypoint_kind TEXT NOT NULL CHECK(entrypoint_kind IN (
                    'npm_cmd_shim', 'pnpm_cmd_shim'
                )),
                canonical_shim_path TEXT NOT NULL,
                shim_content_digest TEXT NOT NULL,
                canonical_interpreter_path TEXT NOT NULL,
                interpreter_fingerprint TEXT NOT NULL,
                resolved_target_path TEXT NOT NULL,
                resolved_target_fingerprint TEXT NOT NULL,
                compatibility_fingerprint TEXT NOT NULL,
                verified_at TEXT NOT NULL
            );

CREATE TABLE camp_membership_source_binding (
                camp_id TEXT NOT NULL REFERENCES camp(id) ON DELETE CASCADE,
                source_namespace TEXT NOT NULL CHECK(length(trim(source_namespace)) > 0),
                binding_id TEXT NOT NULL CHECK(length(trim(binding_id)) > 0),
                trusted_component_id TEXT NOT NULL CHECK(length(trim(trusted_component_id)) > 0),
                last_reconciliation_generation INTEGER NOT NULL DEFAULT 0
                    CHECK(last_reconciliation_generation >= 0),
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                PRIMARY KEY(camp_id, source_namespace, binding_id)
            );

CREATE TABLE camp_membership_reconciliation (
                id TEXT PRIMARY KEY,
                camp_id TEXT NOT NULL REFERENCES camp(id) ON DELETE CASCADE,
                agent_id TEXT NOT NULL REFERENCES agent_profile(id),
                membership_version INTEGER NOT NULL CHECK(membership_version >= 1),
                command_id TEXT NOT NULL,
                status TEXT NOT NULL CHECK(status IN ('reconciling', 'completed')),
                reason_code TEXT NOT NULL CHECK(length(trim(reason_code)) > 0),
                target_run_count INTEGER NOT NULL DEFAULT 0 CHECK(target_run_count >= 0),
                settled_run_count INTEGER NOT NULL DEFAULT 0 CHECK(settled_run_count >= 0),
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                completed_at TEXT,
                UNIQUE(camp_id, command_id),
                UNIQUE(camp_id, agent_id, membership_version),
                CHECK(settled_run_count <= target_run_count),
                CHECK(
                    (status = 'reconciling' AND completed_at IS NULL)
                    OR (status = 'completed' AND completed_at IS NOT NULL
                        AND settled_run_count = target_run_count)
                )
            );

CREATE TABLE camp_membership_reconciliation_run (
                reconciliation_id TEXT NOT NULL
                    REFERENCES camp_membership_reconciliation(id) ON DELETE CASCADE,
                agent_run_id TEXT NOT NULL REFERENCES agent_run(id) ON DELETE CASCADE,
                settled_at TEXT,
                PRIMARY KEY(reconciliation_id, agent_run_id)
            );

CREATE TABLE managed_attachment (
                camp_id TEXT NOT NULL REFERENCES camp(id) ON DELETE CASCADE,
                id TEXT NOT NULL UNIQUE,
                kind TEXT NOT NULL CHECK(kind IN ('file', 'directory')),
                root_relative_payload_path TEXT NOT NULL UNIQUE,
                media_type TEXT NOT NULL,
                byte_size INTEGER NOT NULL CHECK(byte_size >= 0),
                file_count INTEGER NOT NULL CHECK(file_count >= 0),
                directory_count INTEGER NOT NULL CHECK(directory_count >= 0),
                node_count INTEGER NOT NULL CHECK(node_count >= 1),
                content_digest TEXT NOT NULL,
                preview_kind TEXT NOT NULL CHECK(preview_kind IN ('image', 'none')),
                origin TEXT NOT NULL CHECK(origin IN (
                    'composer', 'agent_workspace', 'legacy_reingest'
                )),
                state TEXT NOT NULL CHECK(state IN (
                    'available', 'missing', 'corrupted', 'pending_delete'
                )),
                safe_reason_code TEXT,
                available_revision INTEGER NOT NULL CHECK(available_revision >= 1),
                created_by_type TEXT NOT NULL CHECK(created_by_type IN (
                    'user', 'agent', 'system'
                )),
                created_by_id TEXT NOT NULL,
                created_at TEXT NOT NULL,
                PRIMARY KEY(camp_id, id),
                CHECK(
                    (state = 'available' AND safe_reason_code IS NULL)
                    OR (state <> 'available' AND safe_reason_code IS NOT NULL)
                )
            );

CREATE TABLE camp_message_attachment_ref (
                camp_id TEXT NOT NULL,
                camp_message_id TEXT NOT NULL,
                ordinal INTEGER NOT NULL CHECK(ordinal >= 0),
                attachment_id TEXT NOT NULL,
                display_name_snapshot TEXT NOT NULL,
                created_at TEXT NOT NULL,
                PRIMARY KEY(camp_id, camp_message_id, ordinal),
                UNIQUE(camp_message_id, attachment_id),
                FOREIGN KEY(camp_id, camp_message_id)
                    REFERENCES camp_message(camp_id, id) ON DELETE CASCADE,
                FOREIGN KEY(camp_id, attachment_id)
                    REFERENCES managed_attachment(camp_id, id)
            );

CREATE TABLE managed_attachment_ingest_intent (
                id TEXT PRIMARY KEY,
                camp_id TEXT NOT NULL REFERENCES camp(id) ON DELETE CASCADE,
                command_id TEXT NOT NULL,
                source_kind TEXT NOT NULL CHECK(source_kind IN ('composer', 'agent_workspace')),
                draft_revision INTEGER CHECK(draft_revision IS NULL OR draft_revision >= 0),
                state TEXT NOT NULL CHECK(state IN ('pending', 'committed', 'abandoned')),
                reserved_bytes INTEGER NOT NULL CHECK(reserved_bytes >= 0),
                plan_json TEXT NOT NULL CHECK(json_valid(plan_json)),
                cleanup_state TEXT NOT NULL CHECK(cleanup_state IN (
                    'none', 'pending', 'completed'
                )),
                committed_camp_message_id TEXT REFERENCES camp_message(id),
                failure_code TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                promoted_at TEXT,
                completed_at TEXT,
                UNIQUE(camp_id, command_id, source_kind),
                CHECK(
                    (state = 'pending' AND committed_camp_message_id IS NULL
                     AND completed_at IS NULL)
                    OR (state = 'committed' AND committed_camp_message_id IS NOT NULL
                        AND completed_at IS NOT NULL)
                    OR (state = 'abandoned' AND committed_camp_message_id IS NULL
                        AND completed_at IS NOT NULL)
                )
            );

CREATE TABLE "planned_shutdown_cycle" (
            core_generation TEXT PRIMARY KEY
                CHECK(length(trim(core_generation)) > 0),
            protocol_version INTEGER NOT NULL
                CHECK(protocol_version IN (2, 3)),
            requested_at TEXT NOT NULL,
            settled_at TEXT,
            fenced_agent_run_count INTEGER
                CHECK(fenced_agent_run_count IS NULL OR fenced_agent_run_count >= 0),
            unsettled_effect_agent_run_count INTEGER
                CHECK(
                    unsettled_effect_agent_run_count IS NULL
                    OR unsettled_effect_agent_run_count >= 0
                ),
            CHECK (
                (settled_at IS NULL
                    AND fenced_agent_run_count IS NULL
                    AND unsettled_effect_agent_run_count IS NULL)
                OR
                (settled_at IS NOT NULL
                    AND fenced_agent_run_count IS NOT NULL
                    AND unsettled_effect_agent_run_count IS NOT NULL)
            )
        );

CREATE TABLE agent_run_file_change_projection (
                agent_run_id TEXT NOT NULL REFERENCES agent_run(id) ON DELETE CASCADE,
                execution_epoch INTEGER NOT NULL CHECK(execution_epoch >= 1),
                schema_version INTEGER NOT NULL CHECK(schema_version >= 1),
                status TEXT NOT NULL CHECK(status IN ('complete', 'no_changes')),
                file_count INTEGER NOT NULL CHECK(file_count >= 0),
                operation_count INTEGER NOT NULL CHECK(operation_count >= 0),
                additions INTEGER CHECK(additions IS NULL OR additions >= 0),
                deletions INTEGER CHECK(deletions IS NULL OR deletions >= 0),
                files_summary_json TEXT NOT NULL,
                details_blob_id TEXT REFERENCES managed_blob(id),
                source_evidence_ids_json TEXT NOT NULL,
                completed_at TEXT NOT NULL,
                created_at TEXT NOT NULL, source_change_sequence INTEGER NOT NULL DEFAULT 0
                CHECK(source_change_sequence >= 0), revision INTEGER NOT NULL DEFAULT 1 CHECK(revision >= 1), updated_at TEXT, last_attempted_source_change_sequence INTEGER
                CHECK(last_attempted_source_change_sequence IS NULL
                      OR last_attempted_source_change_sequence >= 0), last_error_code TEXT,
                PRIMARY KEY(agent_run_id, execution_epoch),
                CHECK (
                    (status = 'complete' AND file_count > 0 AND operation_count > 0
                        AND details_blob_id IS NOT NULL)
                    OR
                    (status = 'no_changes' AND file_count = 0 AND operation_count = 0
                        AND additions IS NULL AND deletions IS NULL
                        AND details_blob_id IS NULL)
                )
            );

CREATE TABLE "camp_message" (
                id TEXT PRIMARY KEY,
                camp_id TEXT NOT NULL REFERENCES camp(id),
                sequence INTEGER NOT NULL,
                author_type TEXT NOT NULL CHECK(author_type IN ('user', 'agent', 'system', 'external_principal')),
                author_id TEXT NOT NULL,
                source_agent_run_id TEXT,
                body TEXT NOT NULL,
                address_mode TEXT NOT NULL CHECK(address_mode IN ('default', 'explicit', 'broadcast')),
                addressed_agent_ids_json TEXT NOT NULL,
                reply_to_camp_message_id TEXT REFERENCES "camp_message"(id),
                camp_turn_id TEXT REFERENCES camp_turn(id),
                agent_run_id TEXT REFERENCES agent_run(id),
                tombstoned_at TEXT,
                version INTEGER NOT NULL DEFAULT 1,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL, content_digest TEXT
                        NOT NULL DEFAULT 'sha256:legacy-uncomputed'
                        CHECK(length(content_digest) > 0), presentation_json TEXT, structured_content_json TEXT
                CHECK(
                    structured_content_json IS NULL
                    OR json_valid(structured_content_json)
                ), effective_recipient_ids_json TEXT NOT NULL DEFAULT '[]'
                CHECK(json_valid(effective_recipient_ids_json)), recipient_set_digest TEXT, recipient_presentation_json TEXT NOT NULL DEFAULT '{}'
                CHECK(json_valid(recipient_presentation_json)), source_operation_id TEXT, agent_addressing_mode TEXT
                    CHECK(agent_addressing_mode IN ('automatic', 'public_only')), source_attachments_json TEXT NOT NULL DEFAULT '[]'
                CHECK(json_valid(source_attachments_json)
                    AND json_type(source_attachments_json) = 'array'), quotes_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(quotes_json) AND json_type(quotes_json)='array'), origin_kind TEXT NOT NULL DEFAULT 'legacy'
                    CHECK(origin_kind IN (
                        'legacy', 'local_composer', 'agent', 'automation',
                        'channel', 'mission', 'system'
                    )), recall_state TEXT NOT NULL DEFAULT 'ineligible'
                    CHECK(recall_state IN ('ineligible', 'recallable', 'closed', 'withdrawn')), withdrawn_by_id TEXT, withdrawn_at TEXT, content_revision INTEGER NOT NULL DEFAULT 1 CHECK(content_revision>0), ever_bound_as_steer INTEGER NOT NULL DEFAULT 0 CHECK(ever_bound_as_steer IN (0,1)), origin_camp_id TEXT,
                UNIQUE(camp_id, sequence)
            );

CREATE TABLE external_principal (
                    id TEXT PRIMARY KEY,
                    provider TEXT NOT NULL CHECK(length(trim(provider)) > 0),
                    tenant_key TEXT NOT NULL CHECK(length(trim(tenant_key)) > 0),
                    external_user_id TEXT NOT NULL CHECK(length(trim(external_user_id)) > 0),
                    display_name TEXT NOT NULL CHECK(length(trim(display_name)) > 0),
                    version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    UNIQUE(provider, tenant_key, external_user_id)
                );

CREATE TABLE external_principal_app_identity (
                    principal_id TEXT NOT NULL REFERENCES external_principal(id) ON DELETE CASCADE,
                    provider TEXT NOT NULL CHECK(length(trim(provider)) > 0),
                    app_id TEXT NOT NULL CHECK(length(trim(app_id)) > 0),
                    identity_kind TEXT NOT NULL CHECK(identity_kind IN ('open_id', 'user_id', 'union_id')),
                    external_id TEXT NOT NULL CHECK(length(trim(external_id)) > 0),
                    updated_at TEXT NOT NULL,
                    PRIMARY KEY(principal_id, provider, app_id, identity_kind),
                    UNIQUE(provider, app_id, identity_kind, external_id)
                );

CREATE TABLE channel_conversation (
                    id TEXT PRIMARY KEY,
                    provider TEXT NOT NULL CHECK(length(trim(provider)) > 0),
                    tenant_key TEXT NOT NULL CHECK(length(trim(tenant_key)) > 0),
                    chat_id TEXT NOT NULL CHECK(length(trim(chat_id)) > 0),
                    topic_key TEXT NOT NULL DEFAULT '',
                    bot_scope_app_id TEXT NOT NULL DEFAULT '',
                    conversation_kind TEXT NOT NULL CHECK(conversation_kind IN ('p2p', 'group', 'topic')),
                    display_name TEXT NOT NULL CHECK(length(trim(display_name)) > 0),
                    last_sender_display_name TEXT NOT NULL CHECK(length(trim(last_sender_display_name)) > 0),
                    last_sender_principal_id TEXT REFERENCES external_principal(id),
                    first_seen_at TEXT NOT NULL,
                    last_seen_at TEXT NOT NULL,
                    version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
                    UNIQUE(provider, tenant_key, chat_id, topic_key, bot_scope_app_id),
                    CHECK(
                        (conversation_kind = 'topic' AND length(topic_key) > 0
                            AND bot_scope_app_id = '')
                        OR (conversation_kind = 'group' AND topic_key = ''
                            AND bot_scope_app_id = '')
                        OR (conversation_kind = 'p2p' AND topic_key = ''
                            AND length(bot_scope_app_id) > 0)
                    )
                );

CREATE TABLE feishu_account (
                    id TEXT PRIMARY KEY,
                    identity_digest TEXT NOT NULL CHECK(length(identity_digest) > 0),
                    display_name TEXT NOT NULL CHECK(length(trim(display_name)) > 0),
                    tenant_name TEXT NOT NULL CHECK(length(trim(tenant_name)) > 0),
                    status TEXT NOT NULL CHECK(status IN ('connected', 'disconnected', 'session_expired')),
                    version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    disconnected_at TEXT
                , user_id_digest TEXT, tenant_id TEXT, user_name TEXT, email TEXT, brand TEXT
                CHECK(brand IS NULL OR brand IN ('feishu', 'lark')), connected_at TEXT, last_verified_at TEXT);

CREATE TABLE feishu_member_bot (
                    agent_id TEXT PRIMARY KEY REFERENCES agent_profile(id),
                    account_id TEXT NOT NULL REFERENCES feishu_account(id),
                    app_id TEXT NOT NULL UNIQUE,
                    bot_open_id TEXT,
                    bot_display_name TEXT NOT NULL CHECK(length(trim(bot_display_name)) > 0),
                    credential_ref TEXT NOT NULL UNIQUE CHECK(length(trim(credential_ref)) > 0),
                    status TEXT NOT NULL CHECK(status IN (
                        'provisioning', 'published', 'failed', 'disabled'
                    )),
                    failure_code TEXT,
                    version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    published_at TEXT,
                    CHECK(
                        (status = 'published' AND published_at IS NOT NULL AND failure_code IS NULL)
                        OR status <> 'published'
                    )
                );

CREATE TABLE external_group_bot_roster_state (
                    provider TEXT NOT NULL CHECK(length(trim(provider)) > 0),
                    tenant_key TEXT NOT NULL CHECK(length(trim(tenant_key)) > 0),
                    chat_id TEXT NOT NULL CHECK(length(trim(chat_id)) > 0),
                    generation INTEGER NOT NULL DEFAULT 1 CHECK(generation >= 1),
                    observed_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    PRIMARY KEY(provider, tenant_key, chat_id)
                );

CREATE TABLE external_group_bot_roster (
                    provider TEXT NOT NULL,
                    tenant_key TEXT NOT NULL,
                    chat_id TEXT NOT NULL,
                    app_id TEXT NOT NULL CHECK(length(trim(app_id)) > 0),
                    agent_id TEXT NOT NULL REFERENCES agent_profile(id),
                    status TEXT NOT NULL CHECK(status IN ('present', 'absent')),
                    version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
                    observed_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    PRIMARY KEY(provider, tenant_key, chat_id, app_id),
                    FOREIGN KEY(provider, tenant_key, chat_id)
                        REFERENCES external_group_bot_roster_state(provider, tenant_key, chat_id)
                        ON DELETE CASCADE
                );

CREATE TABLE channel_inbound_aggregate (
                    id TEXT PRIMARY KEY,
                    provider TEXT NOT NULL CHECK(length(trim(provider)) > 0),
                    tenant_key TEXT NOT NULL CHECK(length(trim(tenant_key)) > 0),
                    chat_id TEXT NOT NULL CHECK(length(trim(chat_id)) > 0),
                    topic_key TEXT NOT NULL DEFAULT '',
                    external_message_digest TEXT NOT NULL CHECK(length(external_message_digest) > 0),
                    payload_digest TEXT NOT NULL CHECK(length(payload_digest) > 0),
                    status TEXT NOT NULL CHECK(status IN ('collecting', 'finalized', 'failed')),
                    canonical_mentions_complete INTEGER NOT NULL CHECK(canonical_mentions_complete IN (0, 1)),
                    expected_app_ids_json TEXT NOT NULL,
                    observed_app_ids_json TEXT NOT NULL,
                    frozen_payload_json TEXT NOT NULL,
                    deadline_at TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    finalized_at TEXT,
                    failure_code TEXT,
                    UNIQUE(provider, tenant_key, external_message_digest),
                    CHECK(
                        (status = 'collecting' AND finalized_at IS NULL AND failure_code IS NULL)
                        OR (status = 'finalized' AND finalized_at IS NOT NULL AND failure_code IS NULL)
                        OR (status = 'failed' AND finalized_at IS NOT NULL AND failure_code IS NOT NULL)
                    )
                );

CREATE TABLE channel_inbound_observation (
                    aggregate_id TEXT NOT NULL
                        REFERENCES channel_inbound_aggregate(id) ON DELETE CASCADE,
                    app_id TEXT NOT NULL,
                    observation_digest TEXT NOT NULL,
                    observed_at TEXT NOT NULL,
                    PRIMARY KEY(aggregate_id, app_id)
                );

CREATE TABLE feishu_member_bot_publication_intent (
                id TEXT PRIMARY KEY,
                agent_id TEXT NOT NULL REFERENCES agent_profile(id),
                account_id TEXT NOT NULL REFERENCES feishu_account(id),
                expected_user_id_digest TEXT NOT NULL
                    CHECK(length(trim(expected_user_id_digest)) > 0),
                expected_tenant_id TEXT NOT NULL CHECK(length(trim(expected_tenant_id)) > 0),
                requested_app_name TEXT NOT NULL CHECK(length(trim(requested_app_name)) > 0),
                provisioning_mode TEXT NOT NULL
                    CHECK(provisioning_mode = 'developer_session'),
                state TEXT NOT NULL CHECK(state IN (
                    'created', 'session_verified', 'app_created', 'credentials_read',
                    'bot_configured', 'version_published', 'connection_verified',
                    'completed', 'failed_recoverable', 'failed_unknown_remote_state'
                )),
                remote_app_id TEXT,
                credential_ref TEXT,
                last_completed_step TEXT,
                failure_code TEXT,
                version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                CHECK(
                    (state = 'failed_unknown_remote_state' AND failure_code IS NOT NULL)
                    OR state <> 'failed_unknown_remote_state'
                )
            );

CREATE TABLE project_catalog_item (
                    id TEXT PRIMARY KEY,
                    canonical_path TEXT NOT NULL UNIQUE
                        CHECK(length(trim(canonical_path)) > 0),
                    display_name TEXT NOT NULL CHECK(length(trim(display_name)) > 0),
                    status TEXT NOT NULL CHECK(status IN ('active', 'unavailable', 'archived')),
                    last_opened_at TEXT,
                    version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

CREATE TABLE feishu_owner_identity (
                    account_id TEXT PRIMARY KEY REFERENCES feishu_account(id) ON DELETE CASCADE,
                    tenant_id TEXT NOT NULL CHECK(length(trim(tenant_id)) > 0),
                    canonical_owner_principal_id TEXT NOT NULL UNIQUE,
                    user_id_digest TEXT NOT NULL CHECK(length(trim(user_id_digest)) > 0),
                    union_id_digest TEXT,
                    verified_at TEXT NOT NULL,
                    version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

CREATE TABLE feishu_owner_app_identity (
                    account_id TEXT NOT NULL
                        REFERENCES feishu_owner_identity(account_id) ON DELETE CASCADE,
                    app_id TEXT NOT NULL CHECK(length(trim(app_id)) > 0),
                    open_id_digest TEXT,
                    user_id_digest TEXT,
                    union_id_digest TEXT,
                    verified_at TEXT NOT NULL,
                    version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    PRIMARY KEY(account_id, app_id),
                    CHECK(
                        open_id_digest IS NOT NULL
                        OR user_id_digest IS NOT NULL
                        OR union_id_digest IS NOT NULL
                    )
                );

CREATE TABLE channel_conversation_binding (
                    id TEXT PRIMARY KEY,
                    channel_conversation_id TEXT NOT NULL
                        REFERENCES channel_conversation(id) ON DELETE CASCADE,
                    execution_scope_kind TEXT NOT NULL
                        CHECK(execution_scope_kind IN ('quick_chat', 'project')),
                    project_id TEXT REFERENCES project_catalog_item(id),
                    camp_id TEXT UNIQUE REFERENCES camp(id),
                    status TEXT NOT NULL CHECK(status IN ('active', 'closed')),
                    generation INTEGER NOT NULL CHECK(generation >= 1),
                    version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    closed_at TEXT,
                    CHECK(
                        (execution_scope_kind = 'quick_chat' AND project_id IS NULL)
                        OR (execution_scope_kind = 'project' AND project_id IS NOT NULL)
                    ),
                    CHECK(
                        (status = 'active' AND closed_at IS NULL)
                        OR (status = 'closed' AND closed_at IS NOT NULL)
                    )
                );

CREATE TABLE channel_turn_request (
                    id TEXT PRIMARY KEY,
                    binding_id TEXT NOT NULL REFERENCES channel_conversation_binding(id),
                    aggregate_id TEXT NOT NULL UNIQUE
                        REFERENCES channel_inbound_aggregate(id) ON DELETE CASCADE,
                    external_principal_id TEXT NOT NULL REFERENCES external_principal(id),
                    ack_app_id TEXT NOT NULL,
                    structured_content_json TEXT NOT NULL,
                    addressed_agent_ids_json TEXT NOT NULL,
                    status TEXT NOT NULL CHECK(status IN (
                        'queued', 'admitted', 'completed', 'failed'
                    )),
                    queue_position INTEGER NOT NULL CHECK(queue_position >= 0),
                    camp_id TEXT REFERENCES camp(id),
                    camp_message_id TEXT UNIQUE REFERENCES camp_message(id),
                    camp_turn_id TEXT UNIQUE REFERENCES camp_turn(id),
                    trigger_camp_sequence INTEGER,
                    failure_code TEXT,
                    version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
                    created_at TEXT NOT NULL,
                    admitted_at TEXT,
                    completed_at TEXT,
                    updated_at TEXT NOT NULL, delivery_ids_json TEXT NOT NULL DEFAULT '[]'
                    CHECK(json_valid(delivery_ids_json)
                          AND json_type(delivery_ids_json) = 'array'),
                    CHECK(
                        (status = 'queued' AND admitted_at IS NULL AND completed_at IS NULL
                            AND camp_message_id IS NULL AND camp_turn_id IS NULL)
                        OR (status = 'admitted' AND admitted_at IS NOT NULL
                            AND completed_at IS NULL
                            AND camp_message_id IS NOT NULL AND camp_turn_id IS NOT NULL)
                        OR (status IN ('completed', 'failed') AND completed_at IS NOT NULL)
                    )
                );

CREATE TABLE pending_camp_message (
                    pending_binding_id TEXT NOT NULL
                        REFERENCES pending_camp_binding(id) ON DELETE CASCADE,
                    aggregate_id TEXT NOT NULL UNIQUE
                        REFERENCES channel_inbound_aggregate(id) ON DELETE CASCADE,
                    external_principal_id TEXT NOT NULL REFERENCES external_principal(id),
                    ack_app_id TEXT NOT NULL CHECK(length(trim(ack_app_id)) > 0),
                    structured_content_json TEXT NOT NULL,
                    addressed_agent_ids_json TEXT NOT NULL,
                    queue_position INTEGER NOT NULL CHECK(queue_position >= 1),
                    created_at TEXT NOT NULL,
                    PRIMARY KEY(pending_binding_id, queue_position)
                );

CREATE TABLE dingtalk_owner_identity (
                account_id TEXT PRIMARY KEY
                    REFERENCES dingtalk_account(id) ON DELETE CASCADE,
                corp_id TEXT NOT NULL CHECK(length(trim(corp_id)) > 0),
                canonical_owner_principal_id TEXT NOT NULL UNIQUE,
                user_id_digest TEXT NOT NULL CHECK(length(user_id_digest) > 0),
                version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                UNIQUE(corp_id, user_id_digest)
            );

CREATE TABLE dingtalk_member_bot (
                agent_id TEXT PRIMARY KEY REFERENCES agent_profile(id),
                account_id TEXT NOT NULL REFERENCES dingtalk_account(id),
                unified_app_id TEXT NOT NULL UNIQUE
                    CHECK(length(trim(unified_app_id)) > 0),
                app_key TEXT NOT NULL UNIQUE CHECK(length(trim(app_key)) > 0),
                robot_code TEXT NOT NULL UNIQUE CHECK(length(trim(robot_code)) > 0),
                bot_display_name TEXT NOT NULL CHECK(length(trim(bot_display_name)) > 0),
                credential_ref TEXT NOT NULL UNIQUE CHECK(length(trim(credential_ref)) > 0),
                owner_user_id_digest TEXT NOT NULL CHECK(length(owner_user_id_digest) > 0),
                status TEXT NOT NULL CHECK(status IN ('published', 'disabled')),
                failure_code TEXT,
                version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                published_at TEXT NOT NULL,
                CHECK(status <> 'published' OR failure_code IS NULL)
            );

CREATE TABLE dingtalk_owner_app_identity (
                app_key TEXT PRIMARY KEY,
                account_id TEXT NOT NULL REFERENCES dingtalk_account(id),
                corp_id TEXT NOT NULL CHECK(length(trim(corp_id)) > 0),
                user_id_digest TEXT NOT NULL CHECK(length(user_id_digest) > 0),
                version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                UNIQUE(account_id, app_key)
            );

CREATE TABLE dingtalk_member_bot_publication_intent (
                id TEXT PRIMARY KEY,
                agent_id TEXT NOT NULL REFERENCES agent_profile(id),
                account_id TEXT NOT NULL REFERENCES dingtalk_account(id),
                expected_user_id_digest TEXT NOT NULL
                    CHECK(length(expected_user_id_digest) > 0),
                expected_corp_id TEXT NOT NULL CHECK(length(trim(expected_corp_id)) > 0),
                requested_app_name TEXT NOT NULL CHECK(length(trim(requested_app_name)) > 0),
                provisioning_mode TEXT NOT NULL
                    CHECK(provisioning_mode = 'direct_open_platform'),
                state TEXT NOT NULL CHECK(state IN (
                    'created', 'account_verified', 'app_created', 'credentials_read',
                    'avatar_configured', 'robot_configured', 'permissions_configured',
                    'version_created', 'awaiting_approver_selection',
                    'awaiting_approval', 'version_released', 'stream_verified',
                    'card_verified', 'completed', 'failed_recoverable',
                    'failed_unknown_remote_state'
                )),
                remote_unified_app_id TEXT,
                app_key TEXT,
                robot_code TEXT,
                credential_ref TEXT,
                version_id TEXT,
                approval_mode TEXT CHECK(
                    approval_mode IS NULL
                    OR approval_mode IN ('NO_APPROVAL', 'SELECT_APPROVER', 'AUTO')
                ),
                approver_user_id_digest TEXT,
                last_completed_step TEXT,
                failure_code TEXT,
                version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                completed_at TEXT,
                UNIQUE(agent_id),
                UNIQUE(remote_unified_app_id),
                UNIQUE(app_key),
                UNIQUE(credential_ref),
                CHECK(
                    (state IN ('created', 'account_verified')
                        AND remote_unified_app_id IS NULL)
                    OR state NOT IN ('created', 'account_verified')
                ),
                CHECK(
                    (state = 'completed' AND completed_at IS NOT NULL
                        AND remote_unified_app_id IS NOT NULL
                        AND app_key IS NOT NULL AND robot_code IS NOT NULL
                        AND credential_ref IS NOT NULL AND version_id IS NOT NULL
                        AND failure_code IS NULL)
                    OR state <> 'completed'
                ),
                CHECK(
                    (state IN ('failed_recoverable', 'failed_unknown_remote_state')
                        AND failure_code IS NOT NULL)
                    OR state NOT IN ('failed_recoverable', 'failed_unknown_remote_state')
                )
            );

CREATE TABLE pending_camp_input (
                id TEXT PRIMARY KEY,
                camp_id TEXT NOT NULL REFERENCES camp(id) ON DELETE CASCADE,
                enqueue_sequence INTEGER NOT NULL CHECK(enqueue_sequence > 0),
                revision INTEGER NOT NULL DEFAULT 1 CHECK(revision > 0),
                state TEXT NOT NULL DEFAULT 'queued'
                    CHECK(state IN ('queued', 'needs_repair', 'published', 'cancelled')),
                structured_content_json TEXT NOT NULL,
                reply_to_camp_message_id TEXT,
                recipient_selection_required INTEGER NOT NULL DEFAULT 0
                    CHECK(recipient_selection_required IN (0, 1)),
                execution_json TEXT NOT NULL,
                user_id TEXT NOT NULL,
                published_camp_message_id TEXT,
                published_camp_turn_id TEXT,
                published_at TEXT,
                last_attempt_error_code TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL, source_attachments_json TEXT NOT NULL DEFAULT '[]'
                CHECK(json_valid(source_attachments_json)
                    AND json_type(source_attachments_json) = 'array'), quotes_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(quotes_json) AND json_type(quotes_json)='array'), client_id TEXT NOT NULL DEFAULT 'desktop',
                UNIQUE(camp_id, enqueue_sequence),
                UNIQUE(camp_id, id),
                CHECK((state = 'published') = (published_camp_message_id IS NOT NULL))
            );

CREATE TABLE pending_input_edit_session (
                camp_id TEXT PRIMARY KEY REFERENCES camp(id) ON DELETE CASCADE,
                pending_input_id TEXT NOT NULL UNIQUE,
                edit_token TEXT NOT NULL,
                base_pending_revision INTEGER NOT NULL,
                recovery_required INTEGER NOT NULL DEFAULT 0 CHECK(recovery_required IN (0, 1)), working_source_attachments_json TEXT NOT NULL DEFAULT '[]'
                CHECK(json_valid(working_source_attachments_json)
                    AND json_type(working_source_attachments_json) = 'array'), quotes_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(quotes_json) AND json_type(quotes_json)='array'), quote_trash_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(quote_trash_json) AND json_type(quote_trash_json)='array'), client_id TEXT NOT NULL DEFAULT 'desktop',
                FOREIGN KEY(camp_id, pending_input_id)
                    REFERENCES pending_camp_input(camp_id, id) ON DELETE CASCADE
            );

CREATE TABLE camp_member_fast_preference (
                camp_id TEXT NOT NULL REFERENCES camp(id) ON DELETE CASCADE,
                agent_id TEXT NOT NULL REFERENCES agent_profile(id) ON DELETE CASCADE,
                runtime_binding_revision TEXT NOT NULL,
                fast_override INTEGER CHECK(fast_override IN (0, 1)),
                cwd TEXT NOT NULL,
                executable_fingerprint TEXT NOT NULL,
                eligible INTEGER NOT NULL DEFAULT 0 CHECK(eligible IN (0, 1)),
                runtime_default_fast INTEGER CHECK(runtime_default_fast IN (0, 1)),
                observed_fast_state TEXT NOT NULL DEFAULT 'unknown'
                    CHECK(observed_fast_state IN ('unknown', 'standard', 'fast', 'cooldown')),
                unavailable_reason TEXT,
                PRIMARY KEY(camp_id, agent_id)
            );

CREATE TABLE "pending_camp_binding" (
                    id TEXT PRIMARY KEY,
                    channel_conversation_id TEXT NOT NULL
                        REFERENCES channel_conversation(id) ON DELETE CASCADE,
                    owner_principal_id TEXT NOT NULL REFERENCES external_principal(id),
                    acknowledgement_app_id TEXT NOT NULL CHECK(length(trim(acknowledgement_app_id)) > 0),
                    status TEXT NOT NULL CHECK(status IN (
                        'pending', 'resolving', 'resolved', 'cancelled', 'expired'
                    )),
                    version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
                    nonce_digest TEXT NOT NULL CHECK(length(trim(nonce_digest)) > 0),
                    expires_at TEXT NOT NULL,
                    project_id TEXT REFERENCES project_catalog_item(id),
                    binding_id TEXT UNIQUE REFERENCES channel_conversation_binding(id),
                    camp_id TEXT UNIQUE REFERENCES camp(id),
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    resolved_at TEXT,
                    CHECK(
                        (status IN ('pending', 'resolving')
                            AND project_id IS NULL AND binding_id IS NULL
                            AND camp_id IS NULL AND resolved_at IS NULL)
                        OR (status = 'resolved'
                            AND binding_id IS NOT NULL
                            AND camp_id IS NOT NULL AND resolved_at IS NOT NULL)
                        OR (status IN ('cancelled', 'expired')
                            AND project_id IS NULL AND binding_id IS NULL
                            AND camp_id IS NULL AND resolved_at IS NOT NULL)
                    )
                );

CREATE TABLE agent_run_image (
                id TEXT PRIMARY KEY,
                agent_run_id TEXT NOT NULL REFERENCES agent_run(id) ON DELETE CASCADE,
                execution_epoch INTEGER NOT NULL,
                tool_call_id TEXT NOT NULL,
                source_key TEXT NOT NULL,
                source_path TEXT,
                content_blob_id TEXT REFERENCES managed_blob(id),
                display_name TEXT NOT NULL,
                media_type TEXT NOT NULL,
                byte_size INTEGER NOT NULL CHECK(byte_size > 0 AND byte_size <= 20971530),
                ordinal INTEGER NOT NULL CHECK(ordinal >= 0),
                created_at TEXT NOT NULL, public_display_source TEXT
                CHECK(
                    public_display_source IS NULL
                    OR public_display_source IN (
                        'codex_native_image_generation',
                        'antigravity_native_generate_image'
                    )
                ),
                CHECK((source_path IS NOT NULL) != (content_blob_id IS NOT NULL)),
                UNIQUE(agent_run_id, execution_epoch, tool_call_id, source_key)
             );

CREATE TABLE pi_managed_input_receipt (
                id TEXT PRIMARY KEY,
                runtime_input_delivery_id TEXT NOT NULL UNIQUE,
                agent_run_id TEXT NOT NULL,
                execution_epoch INTEGER NOT NULL CHECK(execution_epoch >= 1),
                native_binding_id TEXT NOT NULL,
                native_binding_generation INTEGER NOT NULL
                    CHECK(native_binding_generation >= 1),
                native_session_id TEXT NOT NULL CHECK(length(trim(native_session_id)) > 0),
                native_prompt_id TEXT NOT NULL CHECK(length(trim(native_prompt_id)) > 0),
                receipt_version INTEGER NOT NULL CHECK(receipt_version IN (1, 2)),
                receipt_json TEXT NOT NULL
                    CHECK(json_valid(receipt_json) AND json_type(receipt_json) = 'object'),
                receipt_digest TEXT NOT NULL CHECK(
                    length(receipt_digest) = 64
                    AND receipt_digest NOT GLOB '*[^0-9a-f]*'
                ),
                commit_nonce TEXT NOT NULL CHECK(
                    length(commit_nonce) = 64
                    AND commit_nonce NOT GLOB '*[^0-9a-f]*'
                ),
                committed_at TEXT NOT NULL,
                FOREIGN KEY(
                    runtime_input_delivery_id, agent_run_id, execution_epoch,
                    native_binding_id, native_binding_generation
                ) REFERENCES runtime_input_delivery(
                    id, agent_run_id, execution_epoch,
                    native_binding_id, native_binding_generation
                ) ON DELETE CASCADE
            );

CREATE TABLE pi_prompt_image_evidence (
                id TEXT PRIMARY KEY,
                runtime_input_delivery_id TEXT NOT NULL
                    REFERENCES runtime_input_delivery(id) ON DELETE CASCADE,
                image_index INTEGER NOT NULL CHECK(image_index >= 0),
                mime_type TEXT NOT NULL CHECK(mime_type IN (
                    'image/png', 'image/jpeg', 'image/gif', 'image/webp'
                )),
                content_digest TEXT NOT NULL CHECK(length(content_digest) = 64),
                byte_length INTEGER NOT NULL CHECK(byte_length > 0),
                evidence_version INTEGER NOT NULL CHECK(evidence_version = 2),
                created_at TEXT NOT NULL,
                UNIQUE(runtime_input_delivery_id, image_index)
            );

CREATE TABLE "conversation" (
                id TEXT PRIMARY KEY,
                camp_id TEXT NOT NULL REFERENCES camp(id),
                agent_id TEXT NOT NULL REFERENCES agent_profile(id),
                provider_override TEXT,
                model_override TEXT,
                action_permission_profile_ref TEXT,
                native_session_id TEXT,
                summary TEXT,
                summary_through_message_sequence INTEGER NOT NULL DEFAULT 0,
                last_message_sequence INTEGER NOT NULL DEFAULT 0,
                version INTEGER NOT NULL DEFAULT 1,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL, native_adapter_installation_id TEXT REFERENCES adapter_installation(id), native_binding_compatibility_digest TEXT, native_binding_id TEXT, native_binding_generation INTEGER NOT NULL DEFAULT 0 CHECK(native_binding_generation >= 0), native_binding_secret_digest TEXT, last_accepted_public_boundary_sequence INTEGER NOT NULL DEFAULT 0 CHECK(last_accepted_public_boundary_sequence >= 0), native_charter_digest TEXT, native_collaboration_state_digest TEXT, native_installation_generation INTEGER, native_session_compatibility_key TEXT, last_input_sequence INTEGER NOT NULL DEFAULT 0 CHECK(last_input_sequence >= 0),
                kind TEXT NOT NULL DEFAULT 'camp_member'
                    CHECK(kind IN ('camp_member', 'single_chat')),
                ended_at TEXT,
                ended_reason TEXT,
                ended_binding_generation INTEGER CHECK(ended_binding_generation >= 0), native_workspace_fact_digest TEXT, mission_details_delivered_version INTEGER CHECK(mission_details_delivered_version IS NULL OR mission_details_delivered_version >= 1),
                CHECK(
                    (kind = 'camp_member'
                        AND ended_at IS NULL
                        AND ended_reason IS NULL
                        AND ended_binding_generation IS NULL)
                    OR
                    (kind = 'single_chat'
                        AND (
                            (ended_at IS NULL
                                AND ended_reason IS NULL
                                AND ended_binding_generation IS NULL)
                            OR
                            (ended_at IS NOT NULL
                                AND ended_reason IS NOT NULL
                                AND ended_binding_generation IS NOT NULL)
                        ))
                )
            );

CREATE TABLE "camp_turn" (
                id TEXT PRIMARY KEY,
                camp_id TEXT NOT NULL REFERENCES camp(id),
                trigger_type TEXT NOT NULL
                    CHECK(trigger_type IN ('camp_message', 'inbox_message', 'system_event', 'conversation_message')),
                trigger_id TEXT NOT NULL,
                status TEXT NOT NULL
                    CHECK(status IN ('running', 'waiting', 'completed', 'failed', 'cancelled')),
                cancel_requested_at TEXT,
                cancel_request_command_id TEXT,
                version INTEGER NOT NULL DEFAULT 1,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                ended_at TEXT, a2a_run_slots_allocated INTEGER NOT NULL DEFAULT 0 CHECK(a2a_run_slots_allocated >= 0 AND a2a_run_slots_allocated <= 16), execution_budget_schema_version INTEGER, execution_budget_accepted_at TEXT, execution_budget_deadline_at TEXT, execution_budget_elapsed_seconds INTEGER, execution_budget_max_agent_run_responsibilities INTEGER, execution_budget_max_accepted_a2a INTEGER, execution_budget_root_agent_run_responsibilities INTEGER, execution_budget_exhausted_at TEXT, execution_budget_exhaustion_reason TEXT, execution_budget_exhaustion_command_id TEXT, aggregate_reason_code TEXT
                CHECK(
                    aggregate_reason_code IS NULL
                    OR aggregate_reason_code = 'required_run_incomplete'
                ), accepted_a2a_allocated INTEGER NOT NULL DEFAULT 0
                    CHECK(accepted_a2a_allocated >= 0 AND accepted_a2a_allocated <= 16), agent_run_responsibilities_allocated INTEGER NOT NULL DEFAULT 0
                    CHECK(agent_run_responsibilities_allocated >= 0 AND agent_run_responsibilities_allocated <= 32),
                kind TEXT NOT NULL DEFAULT 'camp'
                    CHECK(kind IN ('camp', 'single_chat')), automation_run_id TEXT,
                UNIQUE(camp_id, trigger_type, trigger_id),
                CHECK(
                    (kind = 'single_chat' AND trigger_type = 'conversation_message')
                    OR (kind = 'camp' AND trigger_type <> 'conversation_message')
                ),
                CHECK (
                    (cancel_requested_at IS NULL AND cancel_request_command_id IS NULL)
                    OR
                    (cancel_requested_at IS NOT NULL AND cancel_request_command_id IS NOT NULL)
                ),
                CHECK (
                    (status IN ('completed', 'failed', 'cancelled') AND ended_at IS NOT NULL)
                    OR
                    (status IN ('running', 'waiting') AND ended_at IS NULL)
                )
            );

CREATE TABLE single_chat_pending_input_edit_session (
                    conversation_id TEXT PRIMARY KEY
                        REFERENCES conversation(id) ON DELETE CASCADE,
                    pending_input_id TEXT NOT NULL UNIQUE,
                    edit_token TEXT NOT NULL,
                    base_pending_revision INTEGER NOT NULL CHECK(base_pending_revision > 0),
                    recovery_required INTEGER NOT NULL DEFAULT 0
                        CHECK(recovery_required IN (0, 1)),
                    working_body TEXT NOT NULL,
                    working_source_attachments_json TEXT NOT NULL DEFAULT '[]'
                        CHECK(json_valid(working_source_attachments_json)
                            AND json_type(working_source_attachments_json) = 'array'), quotes_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(quotes_json) AND json_type(quotes_json)='array'), quote_trash_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(quote_trash_json) AND json_type(quote_trash_json)='array'), client_id TEXT NOT NULL DEFAULT 'desktop',
                    FOREIGN KEY(conversation_id, pending_input_id)
                        REFERENCES single_chat_pending_input(conversation_id, id)
                        ON DELETE CASCADE
                );

CREATE TABLE automation (
                id TEXT PRIMARY KEY CHECK(length(trim(id)) > 0),
                version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
                name TEXT NOT NULL CHECK(length(trim(name)) > 0),
                prompt TEXT NOT NULL CHECK(length(trim(prompt)) > 0),
                enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0, 1)),
                member_id TEXT NOT NULL CHECK(length(trim(member_id)) > 0),
                project_ref_json TEXT NOT NULL CHECK(
                    json_valid(project_ref_json)
                    AND json_type(project_ref_json) = 'object'
                ),
                schedule_json TEXT NOT NULL CHECK(
                    json_valid(schedule_json)
                    AND json_type(schedule_json) = 'object'
                ),
                notify_channels_json TEXT NOT NULL DEFAULT '[]' CHECK(
                    json_valid(notify_channels_json)
                    AND json_type(notify_channels_json) = 'array'
                ),
                next_run_at TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            , runtime_timeout_seconds INTEGER DEFAULT 3600 CHECK(runtime_timeout_seconds IS NULL OR runtime_timeout_seconds BETWEEN 60 AND 86400), thread_naming_json TEXT NOT NULL
            DEFAULT '{"includeDate":true,"includeTime":true,"dateFormat":"iso","timeFormat":"24","position":"suffix"}'
            CHECK(json_valid(thread_naming_json) AND json_type(thread_naming_json)='object'));

CREATE TABLE "dingtalk_account" (
                id TEXT PRIMARY KEY,
                user_id_digest TEXT NOT NULL CHECK(length(user_id_digest) > 0),
                corp_id TEXT NOT NULL CHECK(length(trim(corp_id)) > 0),
                user_name TEXT CHECK(length(trim(user_name)) > 0),
                corp_name TEXT CHECK(length(trim(corp_name)) > 0),
                oauth_profile_ref TEXT NOT NULL UNIQUE
                    CHECK(length(trim(oauth_profile_ref)) > 0),
                status TEXT NOT NULL
                    CHECK(status IN ('connected', 'disconnected', 'oauth_expired')),
                version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                connected_at TEXT NOT NULL,
                last_verified_at TEXT NOT NULL,
                disconnected_at TEXT,
                UNIQUE(corp_id, user_id_digest),
                CHECK(
                    (status = 'connected' AND disconnected_at IS NULL)
                    OR (status <> 'connected' AND disconnected_at IS NOT NULL)
                )
            );

CREATE TABLE runtime_startup_setting (
            runtime_kind TEXT PRIMARY KEY NOT NULL,
            revision INTEGER NOT NULL CHECK(revision > 0),
            configuration_json TEXT NOT NULL CHECK(json_valid(configuration_json)),
            updated_at TEXT NOT NULL
        );

CREATE TABLE "camp_composer_draft" (
                    camp_id TEXT NOT NULL REFERENCES camp(id) ON DELETE CASCADE, client_id TEXT NOT NULL DEFAULT 'desktop',
                    body TEXT NOT NULL DEFAULT '',
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    expires_at TEXT NOT NULL
                , structured_content_json TEXT NOT NULL DEFAULT '[]'
                CHECK(json_valid(structured_content_json)), revision INTEGER NOT NULL DEFAULT 1
                CHECK(revision >= 1), reply_to_camp_message_id TEXT REFERENCES camp_message(id), recipient_selection_required INTEGER NOT NULL DEFAULT 0
                CHECK(recipient_selection_required IN (0, 1)), continuation_source_message_id TEXT REFERENCES camp_message(id), continuation_suppressed_source_message_id TEXT REFERENCES camp_message(id), recipient_selection_touched INTEGER NOT NULL DEFAULT 0
                CHECK(recipient_selection_touched IN (0, 1)), source_attachments_json TEXT NOT NULL DEFAULT '[]'
                CHECK(json_valid(source_attachments_json)
                    AND json_type(source_attachments_json) = 'array'), quotes_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(quotes_json) AND json_type(quotes_json)='array'), quote_trash_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(quote_trash_json) AND json_type(quote_trash_json)='array'), PRIMARY KEY(camp_id, client_id));

CREATE TABLE "prepared_attachment" (
                    id TEXT PRIMARY KEY,
                    camp_id TEXT NOT NULL, client_id TEXT NOT NULL DEFAULT 'desktop',
                    ordinal INTEGER NOT NULL CHECK(ordinal >= 0),
                    display_name TEXT NOT NULL,
                    media_type TEXT NOT NULL,
                    byte_size INTEGER NOT NULL CHECK(byte_size >= 0),
                    content_digest TEXT NOT NULL,
                    storage_path TEXT NOT NULL UNIQUE,
                    preview_kind TEXT NOT NULL CHECK(preview_kind IN ('image', 'none')),
                    state TEXT NOT NULL CHECK(state IN ('ready', 'error')),
                    last_error_code TEXT,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    UNIQUE(camp_id, ordinal)
                , FOREIGN KEY(camp_id, client_id) REFERENCES camp_composer_draft(camp_id, client_id) ON DELETE CASCADE);

CREATE TABLE web_editor_identity (
                client_id TEXT PRIMARY KEY NOT NULL,
                owner_id TEXT NOT NULL,
                proof_digest BLOB NOT NULL CHECK(length(proof_digest)=32)
            );

CREATE TABLE "single_chat_composer_draft" (
        conversation_id TEXT NOT NULL REFERENCES conversation(id) ON DELETE CASCADE,
        client_id TEXT NOT NULL DEFAULT 'desktop',
        revision INTEGER NOT NULL DEFAULT 0 CHECK(revision >= 0),
        source_attachments_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(source_attachments_json) AND json_type(source_attachments_json)='array'),
        updated_at TEXT NOT NULL,
        quotes_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(quotes_json) AND json_type(quotes_json)='array'),
        quote_trash_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(quote_trash_json) AND json_type(quote_trash_json)='array'),
        PRIMARY KEY(conversation_id,client_id));

CREATE TABLE mission_number_sequence (
    number INTEGER PRIMARY KEY AUTOINCREMENT
);

CREATE TABLE mission (
    id TEXT PRIMARY KEY NOT NULL,
    number INTEGER NOT NULL UNIQUE CHECK(number >= 1),
    camp_id TEXT NOT NULL UNIQUE REFERENCES camp(id) ON DELETE CASCADE,
    title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 200),
    description TEXT NOT NULL CHECK(length(description) <= 12000),
    status TEXT NOT NULL CHECK(status IN ('needs_you','not_started','in_progress','completed')),
    source_message_id TEXT,
    tags_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(tags_json) AND json_type(tags_json)='array'),
    source_attachments_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(source_attachments_json) AND json_type(source_attachments_json)='array'),
    details_version INTEGER NOT NULL DEFAULT 1 CHECK(details_version >= 1),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE mission_activity (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    mission_id TEXT NOT NULL REFERENCES mission(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    actor_type TEXT NOT NULL CHECK(actor_type IN ('user','agent','system')),
    actor_id TEXT NOT NULL,
    changes_json TEXT NOT NULL CHECK(json_valid(changes_json)),
    created_at TEXT NOT NULL
);

CREATE TABLE mission_pr (
    id TEXT PRIMARY KEY NOT NULL,
    mission_id TEXT NOT NULL REFERENCES mission(id) ON DELETE CASCADE,
    url TEXT NOT NULL,
    title TEXT NOT NULL,
    created_at TEXT NOT NULL,
    UNIQUE(mission_id,url)
);

CREATE TABLE mission_execution_host (
    singleton INTEGER PRIMARY KEY CHECK(singleton=1),
    id TEXT NOT NULL UNIQUE
);

CREATE TABLE mission_workspace (
    id TEXT PRIMARY KEY NOT NULL,
    mission_id TEXT NOT NULL,
    camp_id TEXT NOT NULL,
    execution_host_id TEXT NOT NULL,
    source_directory TEXT NOT NULL,
    repository_root TEXT NOT NULL,
    git_common_dir TEXT NOT NULL,
    worktree_path TEXT NOT NULL,
    working_directory TEXT NOT NULL,
    base_branch TEXT,
    branch TEXT NOT NULL,
    base_sha TEXT NOT NULL,
    preparation_token TEXT NOT NULL,
    preparation_kind TEXT NOT NULL DEFAULT 'create' CHECK(preparation_kind IN ('create','restore')),
    generation INTEGER NOT NULL DEFAULT 1 CHECK(generation >= 1),
    state TEXT NOT NULL CHECK(state IN ('preparing','ready','cleanup_pending','cleanup_failed')),
    cleanup_command_id TEXT,
    cleanup_expected_branch_oid TEXT,
    cleanup_worktree_removed INTEGER NOT NULL DEFAULT 0 CHECK(cleanup_worktree_removed IN (0,1)),
    cleanup_branch_removed INTEGER NOT NULL DEFAULT 0 CHECK(cleanup_branch_removed IN (0,1)),
    diagnostic TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE(mission_id,execution_host_id,git_common_dir),
    UNIQUE(worktree_path),
    UNIQUE(execution_host_id,git_common_dir,branch)
);

CREATE TABLE "channel_execution_console" (
                    id TEXT PRIMARY KEY,
                    agent_run_id TEXT NOT NULL UNIQUE
                        REFERENCES agent_run(id) ON DELETE CASCADE,
                    request_id TEXT NOT NULL
                        REFERENCES channel_turn_request(id) ON DELETE CASCADE,
                    channel_conversation_id TEXT NOT NULL
                        REFERENCES channel_conversation(id) ON DELETE CASCADE,
                    camp_turn_id TEXT REFERENCES camp_turn(id) ON DELETE CASCADE,
                    agent_id TEXT NOT NULL REFERENCES agent_profile(id),
                    target_app_id TEXT NOT NULL CHECK(length(trim(target_app_id)) > 0),
                    external_message_id TEXT,
                    latest_sequence INTEGER NOT NULL DEFAULT 1 CHECK(latest_sequence >= 1),
                    delivered_sequence INTEGER NOT NULL DEFAULT 0
                        CHECK(delivered_sequence >= 0 AND delivered_sequence <= latest_sequence),
                    latest_snapshot_digest TEXT NOT NULL
                        CHECK(length(trim(latest_snapshot_digest)) > 0),
                    state TEXT NOT NULL CHECK(state IN (
                        'opening', 'active', 'terminal_pending', 'terminal_sealed',
                        'recall_pending', 'recalled', 'recall_failed'
                    )),
                    failure_code TEXT,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    recalled_at TEXT,
                    terminal_snapshot_json TEXT
                CHECK(terminal_snapshot_json IS NULL OR (
                    json_valid(terminal_snapshot_json)
                    AND json_extract(terminal_snapshot_json, '$.schemaVersion') IS 1
                )),
                    CHECK(
                        (state IN (
                            'opening', 'active', 'terminal_pending', 'terminal_sealed',
                            'recall_pending'
                        ) AND recalled_at IS NULL)
                        OR (state IN ('recalled', 'recall_failed') AND recalled_at IS NOT NULL)
                    )
                );

CREATE TABLE "automation_run" (
                id TEXT PRIMARY KEY CHECK(length(trim(id)) > 0),
                automation_id TEXT NOT NULL CHECK(length(trim(automation_id)) > 0),
                automation_version INTEGER NOT NULL CHECK(automation_version >= 1),
                trigger_kind TEXT NOT NULL CHECK(trigger_kind IN ('scheduled', 'manual')),
                scheduled_for TEXT NOT NULL,
                status TEXT NOT NULL CHECK(status IN (
                    'running', 'cancelling', 'completed', 'failed', 'skipped'
                )),
                reason TEXT CHECK(reason IS NULL OR reason IN (
                    'missed', 'overlap', 'interaction_required', 'timeout',
                    'interrupted', 'no_result', 'execution_failed',
                    'runtime_not_ready', 'dispatch_rejected'
                )),
                prompt TEXT NOT NULL CHECK(length(trim(prompt)) > 0),
                member_id TEXT NOT NULL CHECK(length(trim(member_id)) > 0),
                project_ref_json TEXT NOT NULL CHECK(
                    json_valid(project_ref_json)
                    AND json_type(project_ref_json) = 'object'
                ),
                notify_channels_json TEXT NOT NULL CHECK(
                    json_valid(notify_channels_json)
                    AND json_type(notify_channels_json) = 'array'
                ),
                timeout_at TEXT,
                camp_id TEXT UNIQUE,
                camp_turn_id TEXT UNIQUE,
                root_agent_run_id TEXT UNIQUE,
                result_message_id TEXT,
                trigger_message_id TEXT UNIQUE REFERENCES camp_message(id),
                trigger_delivery_id TEXT UNIQUE REFERENCES camp_message_delivery(id),
                created_at TEXT NOT NULL,
                started_at TEXT,
                ended_at TEXT,
                updated_at TEXT NOT NULL,
                CHECK(
                    (status IN ('running', 'cancelling') AND started_at IS NOT NULL AND ended_at IS NULL)
                    OR (status IN ('completed', 'failed') AND started_at IS NOT NULL AND ended_at IS NOT NULL)
                    OR (status = 'skipped' AND started_at IS NULL AND ended_at IS NOT NULL)
                ),
                CHECK(status <> 'completed' OR (reason IS NULL AND result_message_id IS NOT NULL)),
                CHECK(status NOT IN ('failed', 'skipped') OR reason IS NOT NULL),
                CHECK(
                    (camp_id IS NULL
                        AND camp_turn_id IS NULL
                        AND root_agent_run_id IS NULL
                        AND trigger_message_id IS NULL
                        AND trigger_delivery_id IS NULL)
                    OR
                    (camp_id IS NOT NULL AND (
                        (camp_turn_id IS NOT NULL
                            AND root_agent_run_id IS NOT NULL
                            AND trigger_message_id IS NULL
                            AND trigger_delivery_id IS NULL)
                        OR
                        (camp_turn_id IS NULL
                            AND root_agent_run_id IS NULL
                            AND trigger_message_id IS NOT NULL
                            AND trigger_delivery_id IS NOT NULL)
                    ))
                )
            );

CREATE TABLE "mission_start" (
    message_id TEXT PRIMARY KEY NOT NULL REFERENCES camp_message(id) ON DELETE CASCADE,
    mission_id TEXT NOT NULL REFERENCES mission(id) ON DELETE CASCADE,
    camp_turn_id TEXT UNIQUE REFERENCES camp_turn(id) ON DELETE CASCADE,
    delivery_id TEXT UNIQUE REFERENCES camp_message_delivery(id),
    command_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    CHECK((camp_turn_id IS NOT NULL) <> (delivery_id IS NOT NULL))
);

CREATE TABLE "agent_run" (
                    id TEXT PRIMARY KEY,
                    camp_turn_id TEXT REFERENCES camp_turn(id),
                    conversation_id TEXT NOT NULL REFERENCES conversation(id),
                    task_id TEXT REFERENCES task(id),

                    trigger_conversation_message_id TEXT,
                    input_ready_at TEXT,
                    initial_camp_context_through_sequence INTEGER NOT NULL,
                    initial_conversation_context_through_sequence INTEGER NOT NULL,

                    responsibility_key TEXT NOT NULL,
                    responsibility_generation INTEGER NOT NULL DEFAULT 0,
                    predecessor_agent_run_id TEXT REFERENCES "agent_run"(id),
                    start_reason TEXT NOT NULL CHECK(start_reason IN ('initial', 'retry', 'rework')),
                    purpose TEXT NOT NULL,
                    completion_role TEXT NOT NULL CHECK(completion_role IN ('required', 'optional')),
                    effective_config_json TEXT NOT NULL,
                    workspace_json TEXT,

                    status TEXT NOT NULL CHECK(status IN (
                        'queued', 'running', 'waiting', 'succeeded', 'failed', 'cancelled'
                    )),
                    wait_reason TEXT,
                    wait_deadline_at TEXT,
                    idempotency_key TEXT NOT NULL,
                    automatic_retry_count INTEGER NOT NULL DEFAULT 0,
                    last_error_code TEXT,
                    last_error_details_ref TEXT,
                    manual_retry_allowed INTEGER NOT NULL DEFAULT 0,
                    retry_declined_at TEXT,

                    execution_epoch INTEGER NOT NULL DEFAULT 0,
                    runtime_recovery_required INTEGER NOT NULL DEFAULT 0,
                    execution_lease_owner TEXT,
                    execution_lease_expires_at TEXT,
                    cancel_requested_at TEXT,
                    cancel_reason_code TEXT,
                    cancel_acknowledged_at TEXT,
                    version INTEGER NOT NULL DEFAULT 1,
                    created_at TEXT NOT NULL,
                    started_at TEXT,
                    ended_at TEXT,
                    final_conversation_message_id TEXT,
                    final_camp_message_id TEXT,
                    updated_at TEXT NOT NULL,

                    runtime_adapter_kind TEXT,
                    runtime_installation_id TEXT REFERENCES adapter_installation(id),
                    runtime_reported_version TEXT,
                    runtime_executable_fingerprint TEXT,
                    runtime_capabilities_json TEXT,
                    runtime_model_selection_json TEXT,
                    runtime_permission_config_json TEXT,
                    runtime_binding_compatibility_digest TEXT,
                    runtime_executable_path TEXT,
                    runtime_auth_scope TEXT,
                    runtime_host_config_digest TEXT,
                    runtime_protocol_version TEXT,
                    invocation_kind TEXT NOT NULL DEFAULT 'direct'
                        CHECK(invocation_kind IN ('direct', 'a2a', 'gather_completion', 'single_chat', 'batch')),
                    a2a_parent_agent_run_id TEXT REFERENCES "agent_run"(id),
                    a2a_root_agent_run_id TEXT REFERENCES "agent_run"(id),
                    a2a_depth INTEGER NOT NULL DEFAULT 0 CHECK(a2a_depth >= 0),
                    trigger_camp_message_id TEXT REFERENCES camp_message(id),
                    permission_semantics TEXT NOT NULL DEFAULT 'runtime_managed_v2'
                        CHECK(permission_semantics IN ('core_enforced_v1', 'runtime_managed_v2')),
                    runtime_installation_generation INTEGER,
                    runtime_search_environment_generation INTEGER,
                    runtime_native_session_compatibility_key TEXT,
                    starting_git_observation_json TEXT,
                    ending_git_observation_json TEXT,

                    runtime_compatibility_digest TEXT,
 trigger_message_delivery_id TEXT REFERENCES message_delivery(id), trigger_delivery_generation INTEGER NOT NULL DEFAULT 0 CHECK(trigger_delivery_generation >= 0), assignee_agent_id_at_admission TEXT, runtime_initial_reported_version TEXT, runtime_initial_executable_fingerprint TEXT, runtime_rebind_count INTEGER NOT NULL DEFAULT 0 CHECK(runtime_rebind_count >= 0), terminal_resolution_source TEXT
                CHECK(
                    terminal_resolution_source IS NULL
                    OR terminal_resolution_source IN ('runtime_terminal', 'migration')
                ), terminal_reason_code TEXT
                CHECK(
                    terminal_reason_code IS NULL
                    OR terminal_reason_code IN (
                        'planned_shutdown_completed',
                        'planned_shutdown_failed',
                        'planned_shutdown_cancelled',
                        'camp_attachment_view_v1_clean_break',
                        'camp_message_agent_run_v1_clean_break',
                        'migrated_to_delivery_first_queue',
                        'gather_removed'
                    )
                ), skill_selection_snapshot_json TEXT NOT NULL
                    DEFAULT '{"schemaVersion":1,"entries":[]}', skill_selection_snapshot_digest TEXT NOT NULL
                    DEFAULT 'eaf741c591ae9eb798b55a703ddadfeec7c803b91b3199272a7ccd39e56160c1', public_runtime_failure_json TEXT
                CHECK(
                    public_runtime_failure_json IS NULL
                    OR (
                        json_valid(public_runtime_failure_json)
                        AND json_type(public_runtime_failure_json) = 'object'
                    )
                ), runtime_observed_model_id TEXT,
response_delivery TEXT NOT NULL DEFAULT 'camp_message'
                    CHECK(response_delivery IN ('camp_message', 'conversation_message')),
                operation_policy TEXT NOT NULL DEFAULT 'camp_member_v1'
                    CHECK(operation_policy IN ('camp_member_v1', 'single_chat_v1')),
                operation_policy_version INTEGER NOT NULL DEFAULT 1
                    CHECK(operation_policy_version IN (1, 2)),
                destination_conversation_id TEXT REFERENCES conversation(id),
                camp_id TEXT REFERENCES camp(id),
                anchor_message_id TEXT REFERENCES camp_message(id),
                current_public_tail_sequence INTEGER CHECK(current_public_tail_sequence >= 0),
                workspace_preparing_at TEXT, execution_evidence_change_sequence INTEGER NOT NULL DEFAULT 0
                CHECK(execution_evidence_change_sequence >= 0), claim_previous_public_boundary_sequence INTEGER CHECK(claim_previous_public_boundary_sequence >= 0), claim_has_additional_public_messages INTEGER CHECK(claim_has_additional_public_messages IN (0, 1)),
                CHECK(
                    (invocation_kind = 'single_chat'
                        AND response_delivery = 'conversation_message'
                        AND operation_policy = 'single_chat_v1'
                        AND operation_policy_version IN (1, 2)
                        AND destination_conversation_id = conversation_id)
                    OR
                    (invocation_kind <> 'single_chat'
                        AND response_delivery = 'camp_message'
                        AND operation_policy = 'camp_member_v1'
                        AND operation_policy_version = 1
                        AND destination_conversation_id IS NULL)
                ),
                UNIQUE(camp_turn_id, conversation_id, idempotency_key),
                    UNIQUE(camp_turn_id, responsibility_key, responsibility_generation),
                    CHECK ((status = 'waiting' AND wait_reason IS NOT NULL) OR status <> 'waiting'),
                    CHECK (
                        (execution_lease_owner IS NULL AND execution_lease_expires_at IS NULL)
                        OR
                        (execution_lease_owner IS NOT NULL AND execution_lease_expires_at IS NOT NULL)
                    ),
                    CHECK (
                        (cancel_requested_at IS NULL AND cancel_reason_code IS NULL)
                        OR
                        (cancel_requested_at IS NOT NULL AND cancel_reason_code IS NOT NULL)
                    ),
                    CHECK (
                        (status IN ('succeeded', 'failed', 'cancelled') AND ended_at IS NOT NULL)
                        OR
                        (status IN ('queued', 'running', 'waiting') AND ended_at IS NULL)
                    ),
                    CHECK (
                        (trigger_camp_message_id IS NOT NULL)
                      + (trigger_conversation_message_id IS NOT NULL)
                       <= 1
                    ),
                    CHECK (
                        input_ready_at IS NULL
                        OR invocation_kind = 'batch'
                        OR (
                            (trigger_camp_message_id IS NOT NULL)
                          + (trigger_conversation_message_id IS NOT NULL)
                           = 1
                        )
                    ),
                    CHECK (
                        (invocation_kind = 'batch'
                            AND camp_id IS NOT NULL
                            AND camp_turn_id IS NULL
                            AND anchor_message_id IS NOT NULL
                            AND current_public_tail_sequence IS NOT NULL)
                        OR
                        (invocation_kind <> 'batch'
                            AND camp_id IS NULL
                            AND anchor_message_id IS NULL
                            AND current_public_tail_sequence IS NULL)
                    )
                );

CREATE TABLE "task" (
                    id TEXT PRIMARY KEY,
                    camp_id TEXT NOT NULL REFERENCES camp(id),
                    title TEXT NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 160),
                    description TEXT NOT NULL DEFAULT '' CHECK(length(description) <= 16000),
                    acceptance_criteria_json TEXT NOT NULL DEFAULT '[]'
                        CHECK(json_valid(acceptance_criteria_json)),
                    status TEXT NOT NULL CHECK(status IN (
                        'pending', 'in_progress', 'blocked', 'completed', 'cancelled'
                    )),
                    assignee_agent_id TEXT REFERENCES agent_profile(id),
                    blocked_reason TEXT,
                    completion_summary TEXT,
                    cancel_reason TEXT,
                    created_by_type TEXT NOT NULL CHECK(created_by_type IN ('user', 'agent')),
                    created_by_id TEXT NOT NULL,
                    source_agent_run_id TEXT REFERENCES agent_run(id),
                    closed_by_type TEXT CHECK(closed_by_type IN ('user', 'agent')),
                    closed_by_id TEXT,
                    closed_by_agent_run_id TEXT REFERENCES agent_run(id),
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    closed_at TEXT,
                    CHECK (
                        (created_by_type = 'agent' AND source_agent_run_id IS NOT NULL)
                        OR (created_by_type = 'user' AND source_agent_run_id IS NULL)
                    ),
                    CHECK (
                        (status = 'pending' AND blocked_reason IS NULL
                            AND completion_summary IS NULL AND cancel_reason IS NULL
                            AND closed_by_type IS NULL AND closed_by_id IS NULL
                            AND closed_by_agent_run_id IS NULL AND closed_at IS NULL)
                        OR
                        (status = 'in_progress' AND assignee_agent_id IS NOT NULL
                            AND blocked_reason IS NULL AND completion_summary IS NULL
                            AND cancel_reason IS NULL AND closed_by_type IS NULL
                            AND closed_by_id IS NULL AND closed_by_agent_run_id IS NULL
                            AND closed_at IS NULL)
                        OR
                        (status = 'blocked' AND assignee_agent_id IS NOT NULL
                            AND length(trim(blocked_reason)) BETWEEN 1 AND 4000
                            AND completion_summary IS NULL AND cancel_reason IS NULL
                            AND closed_by_type IS NULL AND closed_by_id IS NULL
                            AND closed_by_agent_run_id IS NULL AND closed_at IS NULL)
                        OR
                        (status = 'completed' AND length(trim(completion_summary)) BETWEEN 1 AND 4000
                            AND blocked_reason IS NULL AND cancel_reason IS NULL
                            AND closed_by_type IS NOT NULL AND closed_by_id IS NOT NULL
                            AND closed_at IS NOT NULL)
                        OR
                        (status = 'cancelled' AND length(trim(cancel_reason)) BETWEEN 1 AND 4000
                            AND blocked_reason IS NULL AND completion_summary IS NULL
                            AND closed_by_type IS NOT NULL AND closed_by_id IS NOT NULL
                            AND closed_at IS NOT NULL)
                    ),
                    CHECK (
                        (closed_by_type = 'agent' AND closed_by_agent_run_id IS NOT NULL)
                        OR (closed_by_type = 'user' AND closed_by_agent_run_id IS NULL)
                        OR closed_by_type IS NULL
                    )
                );

CREATE TABLE agent_run_execution_epoch_state (
                agent_run_id TEXT NOT NULL REFERENCES agent_run(id) ON DELETE CASCADE,
                execution_epoch INTEGER NOT NULL CHECK(execution_epoch >= 0),
                file_facts_change_sequence INTEGER NOT NULL DEFAULT 0
                    CHECK(file_facts_change_sequence >= 0),
                updated_at TEXT NOT NULL,
                PRIMARY KEY(agent_run_id, execution_epoch)
            );

CREATE TABLE "message_delivery" (
                    id TEXT PRIMARY KEY,
                    camp_id TEXT NOT NULL REFERENCES camp(id) ON DELETE CASCADE,
                    camp_turn_id TEXT NOT NULL REFERENCES camp_turn(id) ON DELETE CASCADE,
                    message_id TEXT NOT NULL REFERENCES camp_message(id) ON DELETE CASCADE,
                    recipient_agent_id TEXT NOT NULL REFERENCES agent_profile(id),
                    recipient_canonical_position INTEGER
                        CHECK(recipient_canonical_position IS NULL OR recipient_canonical_position >= 0),
                    recipient_digest TEXT,
                    message_body_digest TEXT,
                    reply_to_camp_message_id TEXT REFERENCES camp_message(id),
                    task_id TEXT REFERENCES task(id),

                    assignee_agent_id_at_admission TEXT REFERENCES agent_profile(id),
                    source_agent_run_id TEXT NOT NULL REFERENCES agent_run(id),
                    edge_kind TEXT CHECK(edge_kind IN ('forward', 'return')),
                    target_parent_agent_run_id TEXT REFERENCES agent_run(id),
                    return_to_agent_run_id TEXT REFERENCES agent_run(id),
                    a2a_root_agent_run_id TEXT REFERENCES agent_run(id),
                    a2a_depth INTEGER NOT NULL DEFAULT 0 CHECK(a2a_depth BETWEEN 0 AND 5),
                    ancestor_agent_ids_json TEXT CHECK(
                        ancestor_agent_ids_json IS NULL OR json_valid(ancestor_agent_ids_json)
                    ),
                    recipient_presentation_snapshot_json TEXT CHECK(
                        recipient_presentation_snapshot_json IS NULL
                        OR json_valid(recipient_presentation_snapshot_json)
                    ),
                    frozen_snapshot_json TEXT NOT NULL CHECK(json_valid(frozen_snapshot_json)),
                    delivery_kind TEXT NOT NULL DEFAULT 'public_a2a'
                        CHECK(delivery_kind IN ('public_a2a', 'gather_completion')),
                    dispatch_disposition TEXT NOT NULL DEFAULT 'dispatch'
                        CHECK(dispatch_disposition IN ('dispatch', 'gather_captured')),
                    completion_role TEXT DEFAULT 'required'
                        CHECK(completion_role IN ('required', 'optional')),
                    gather_id TEXT REFERENCES gather_record(id) ON DELETE CASCADE,
                    gather_dispatch_delivery_id TEXT REFERENCES "message_delivery"(id),
                    pre_dispatch_gate TEXT
                        CHECK(pre_dispatch_gate IS NULL OR pre_dispatch_gate = 'attachment_projection'),
                    projection_operation_id TEXT
                        REFERENCES camp_attachment_view_operation(id),
                    target_conversation_id TEXT REFERENCES conversation(id),
                    camp_message_boundary_sequence INTEGER NOT NULL DEFAULT 0
                        CHECK(camp_message_boundary_sequence >= 0),
                    queue_sequence INTEGER NOT NULL CHECK(queue_sequence >= 1),
                    status TEXT NOT NULL CHECK(status IN (
                        'pending', 'running', 'settled', 'failed', 'cancelled',
                        'interrupted_before_dispatch'
                    )),
                    dispatch_phase TEXT NOT NULL CHECK(dispatch_phase IN (
                        'never_attempted', 'attempting', 'attempted_waiting',
                        'materialized', 'projection_blocked', 'terminal'
                    )),
                    wait_condition TEXT CHECK(wait_condition IN (
                        'target_busy', 'runtime_unavailable', 'capacity_unavailable'
                    )),
                    dispatch_attempt_count INTEGER NOT NULL DEFAULT 0
                        CHECK(dispatch_attempt_count >= 0),
                    active_dispatch_attempt_id TEXT,
                    scheduler_correlation_id TEXT,
                    context_manifest_id TEXT,
                    target_agent_run_id TEXT UNIQUE REFERENCES agent_run(id),
                    retry_generation INTEGER NOT NULL DEFAULT 0 CHECK(retry_generation >= 0),
                    manual_intervention_required INTEGER NOT NULL DEFAULT 0
                        CHECK(manual_intervention_required IN (0, 1)),
                    failure_code TEXT,
                    failure_detail_json TEXT CHECK(
                        failure_detail_json IS NULL OR json_valid(failure_detail_json)
                    ),
                    version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    ended_at TEXT, recipient_membership_version_at_admission INTEGER
                CHECK(
                    recipient_membership_version_at_admission IS NULL
                    OR recipient_membership_version_at_admission >= 1
                ),
                    UNIQUE(message_id, recipient_agent_id),
                    UNIQUE(camp_id, recipient_agent_id, queue_sequence),
                    CHECK(
                        (dispatch_attempt_count = 0 AND dispatch_phase IN ('never_attempted', 'projection_blocked'))
                    OR (status = 'failed' AND dispatch_attempt_count = 0
                        AND dispatch_phase = 'terminal'
                        AND failure_code = 'attachment_projection_failed')
                        OR (status = 'cancelled' AND dispatch_attempt_count = 0
                        AND dispatch_phase = 'terminal')
                    OR (status = 'interrupted_before_dispatch' AND dispatch_attempt_count = 0)
                        OR dispatch_attempt_count > 0
                        OR dispatch_disposition = 'gather_captured'
                    ),
                    CHECK(
                        (status = 'pending' AND target_agent_run_id IS NULL AND ended_at IS NULL)
                        OR (status = 'running' AND target_agent_run_id IS NOT NULL
                            AND dispatch_phase = 'materialized' AND ended_at IS NULL)
                        OR (status IN ('settled', 'failed', 'cancelled',
                                      'interrupted_before_dispatch')
                            AND dispatch_phase = 'terminal' AND ended_at IS NOT NULL)
                    ),
                    CHECK(
                        (dispatch_phase = 'attempted_waiting' AND wait_condition IS NOT NULL)
                        OR (dispatch_phase <> 'attempted_waiting' AND wait_condition IS NULL)
                    ),
                    CHECK(
                        status <> 'interrupted_before_dispatch'
                        OR (manual_intervention_required = 1 AND dispatch_attempt_count = 0)
                    ),
                    CHECK(
                        (delivery_kind = 'public_a2a'
                         AND recipient_canonical_position IS NOT NULL
                         AND recipient_digest IS NOT NULL
                         AND message_body_digest IS NOT NULL
                         AND edge_kind IS NOT NULL
                         AND a2a_root_agent_run_id IS NOT NULL
                         AND ancestor_agent_ids_json IS NOT NULL
                         AND recipient_presentation_snapshot_json IS NOT NULL
                         AND target_conversation_id IS NULL)
                        OR
                        (delivery_kind = 'gather_completion'
                         AND dispatch_disposition = 'dispatch'
                         AND completion_role = 'required'
                         AND gather_id IS NOT NULL
                         AND target_conversation_id IS NOT NULL
                         AND recipient_canonical_position IS NULL
                         AND recipient_digest IS NULL
                         AND message_body_digest IS NULL
                         AND reply_to_camp_message_id IS NULL
                         AND task_id IS NULL

                         AND assignee_agent_id_at_admission IS NULL
                         AND edge_kind IS NULL
                         AND target_parent_agent_run_id IS NULL
                         AND return_to_agent_run_id IS NULL
                         AND a2a_root_agent_run_id IS NULL
                         AND a2a_depth = 0
                         AND ancestor_agent_ids_json IS NULL
                         AND recipient_presentation_snapshot_json IS NULL)
                    ),
                    CHECK(
                        (dispatch_disposition = 'dispatch' AND completion_role IS NOT NULL
                         AND gather_dispatch_delivery_id IS NULL)
                        OR
                        (dispatch_disposition = 'gather_captured'
                         AND delivery_kind = 'public_a2a'
                         AND edge_kind = 'return'
                         AND completion_role IS NULL
                         AND gather_id IS NOT NULL
                         AND gather_dispatch_delivery_id IS NOT NULL
                         AND status = 'settled'
                         AND dispatch_phase = 'terminal'
                         AND target_agent_run_id IS NULL)
                    ),
                    CHECK(
                        delivery_kind <> 'public_a2a'
                        OR (edge_kind = 'forward'
                            AND target_parent_agent_run_id = source_agent_run_id
                            AND return_to_agent_run_id IS NULL
                            AND a2a_depth BETWEEN 1 AND 5)
                        OR (edge_kind = 'return'
                            AND return_to_agent_run_id IS NOT NULL
                            AND a2a_depth BETWEEN 0 AND 4)
                    )
                );

CREATE TABLE member_toolbox_skill (
                    agent_id TEXT NOT NULL REFERENCES agent_profile(id) ON DELETE CASCADE,
                    skill_name TEXT NOT NULL CHECK(skill_name IN (
                        'campfire', 'grill-duo', 'grill-duo-with-docs', 'member-studio', 'review-duo'
                    )),
                    updated_at TEXT NOT NULL,
                    PRIMARY KEY(agent_id, skill_name)
                );

CREATE TABLE native_skill_reference (
                    id TEXT PRIMARY KEY, name TEXT NOT NULL,
                    entry_path TEXT NOT NULL, canonical_path TEXT NOT NULL,
                    source_scope TEXT NOT NULL CHECK(source_scope IN ('user', 'project')),
                    adapter_kind TEXT NOT NULL, discovered_at TEXT NOT NULL
                );

CREATE TABLE native_session_platform_skills_evidence (
                    bootstrap_evidence_id TEXT PRIMARY KEY
                        REFERENCES native_session_bootstrap_evidence(id) ON DELETE CASCADE,
                    section_text TEXT NOT NULL, section_digest TEXT NOT NULL
                );

CREATE TABLE "notification_episode" (
                id TEXT PRIMARY KEY,
                aggregation_key TEXT NOT NULL UNIQUE,
                recipient_user_id TEXT NOT NULL CHECK(recipient_user_id = 'local_user'),
                kind TEXT NOT NULL CHECK(kind IN ('collaboration', 'message', 'approval', 'round', 'mission', 'task', 'single_chat')),
                camp_id TEXT NOT NULL REFERENCES camp(id) ON DELETE CASCADE,
                camp_turn_id TEXT,
                agent_run_id TEXT,
                source_message_id TEXT,
                approval_generation INTEGER,
                version INTEGER NOT NULL DEFAULT 0 CHECK(version >= 0),
                attention_revision INTEGER NOT NULL DEFAULT 0 CHECK(attention_revision >= 0),
                created_change_sequence INTEGER NOT NULL CHECK(created_change_sequence >= 1),
                last_change_sequence INTEGER NOT NULL CHECK(last_change_sequence >= 1),
                sort_at TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL, subject_id TEXT,
                CHECK (
                    (kind = 'collaboration'
                        AND ((camp_turn_id IS NOT NULL) <> (agent_run_id IS NOT NULL))
                        AND source_message_id IS NULL AND approval_generation IS NULL)
                    OR
                    (kind = 'message' AND camp_turn_id IS NULL AND agent_run_id IS NULL
                        AND source_message_id IS NOT NULL AND approval_generation IS NULL)
                    OR
                    (kind = 'approval' AND camp_turn_id IS NULL AND agent_run_id IS NULL
                        AND source_message_id IS NULL AND approval_generation >= 1)
                 OR (kind IN ('round','mission','task','single_chat') AND subject_id IS NOT NULL)
));

CREATE TABLE notification_round (
    id TEXT PRIMARY KEY,
    camp_id TEXT NOT NULL REFERENCES camp(id) ON DELETE CASCADE,
    last_agent_run_id TEXT NOT NULL,
    source_message_id TEXT,
    run_ids_json TEXT NOT NULL CHECK(json_valid(run_ids_json)),
    created_at TEXT NOT NULL
);

CREATE TABLE notification_round_probe (agent_run_id TEXT PRIMARY KEY);

CREATE TABLE lark_account (
                    id TEXT PRIMARY KEY,
                    identity_digest TEXT NOT NULL CHECK(length(identity_digest) > 0),
                    display_name TEXT NOT NULL CHECK(length(trim(display_name)) > 0),
                    tenant_name TEXT NOT NULL CHECK(length(trim(tenant_name)) > 0),
                    status TEXT NOT NULL CHECK(status IN ('connected', 'disconnected', 'session_expired')),
                    version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    disconnected_at TEXT
                , user_id_digest TEXT, tenant_id TEXT, user_name TEXT, email TEXT, brand TEXT NOT NULL CHECK(brand = 'lark'), connected_at TEXT, last_verified_at TEXT);

CREATE TABLE lark_owner_identity (
                    account_id TEXT PRIMARY KEY REFERENCES lark_account(id) ON DELETE CASCADE,
                    tenant_id TEXT NOT NULL CHECK(length(trim(tenant_id)) > 0),
                    canonical_owner_principal_id TEXT NOT NULL UNIQUE,
                    user_id_digest TEXT NOT NULL CHECK(length(trim(user_id_digest)) > 0),
                    union_id_digest TEXT,
                    verified_at TEXT NOT NULL,
                    version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

CREATE TABLE lark_owner_app_identity (
                    account_id TEXT NOT NULL
                        REFERENCES lark_owner_identity(account_id) ON DELETE CASCADE,
                    app_id TEXT NOT NULL CHECK(length(trim(app_id)) > 0),
                    open_id_digest TEXT,
                    user_id_digest TEXT,
                    union_id_digest TEXT,
                    verified_at TEXT NOT NULL,
                    version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    PRIMARY KEY(account_id, app_id),
                    CHECK(
                        open_id_digest IS NOT NULL
                        OR user_id_digest IS NOT NULL
                        OR union_id_digest IS NOT NULL
                    )
                );

CREATE TABLE lark_member_bot (
                    agent_id TEXT PRIMARY KEY REFERENCES agent_profile(id),
                    account_id TEXT NOT NULL REFERENCES lark_account(id),
                    app_id TEXT NOT NULL UNIQUE,
                    bot_open_id TEXT,
                    bot_display_name TEXT NOT NULL CHECK(length(trim(bot_display_name)) > 0),
                    credential_ref TEXT NOT NULL UNIQUE CHECK(length(trim(credential_ref)) > 0),
                    status TEXT NOT NULL CHECK(status IN (
                        'provisioning', 'published', 'failed', 'disabled'
                    )),
                    failure_code TEXT,
                    version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    published_at TEXT,
                    CHECK(
                        (status = 'published' AND published_at IS NOT NULL AND failure_code IS NULL)
                        OR status <> 'published'
                    )
                );

CREATE TABLE lark_member_bot_publication_intent (
                id TEXT PRIMARY KEY,
                agent_id TEXT NOT NULL REFERENCES agent_profile(id),
                account_id TEXT NOT NULL REFERENCES lark_account(id),
                expected_user_id_digest TEXT NOT NULL
                    CHECK(length(trim(expected_user_id_digest)) > 0),
                expected_tenant_id TEXT NOT NULL CHECK(length(trim(expected_tenant_id)) > 0),
                requested_app_name TEXT NOT NULL CHECK(length(trim(requested_app_name)) > 0),
                provisioning_mode TEXT NOT NULL
                    CHECK(provisioning_mode = 'developer_session'),
                state TEXT NOT NULL CHECK(state IN (
                    'created', 'session_verified', 'app_created', 'credentials_read',
                    'bot_configured', 'version_published', 'connection_verified',
                    'completed', 'failed_recoverable', 'failed_unknown_remote_state'
                )),
                remote_app_id TEXT,
                credential_ref TEXT,
                last_completed_step TEXT,
                failure_code TEXT,
                version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                CHECK(
                    (state = 'failed_unknown_remote_state' AND failure_code IS NOT NULL)
                    OR state <> 'failed_unknown_remote_state'
                )
            );

CREATE TABLE "channel_credentials" (
                credential_ref TEXT PRIMARY KEY NOT NULL
                    CHECK(length(trim(credential_ref)) > 0 AND length(credential_ref) <= 128),
                provider TEXT NOT NULL CHECK(provider IN ('feishu', 'dingtalk', 'lark')),
                credential_kind TEXT NOT NULL CHECK(credential_kind = 'member_bot'),
                remote_app_id TEXT NOT NULL
                    CHECK(length(trim(remote_app_id)) > 0 AND length(remote_app_id) <= 512),
                payload_json TEXT NOT NULL
                    CHECK(length(payload_json) > 0 AND length(payload_json) <= 65536),
                schema_version INTEGER NOT NULL DEFAULT 1 CHECK(schema_version = 1),
                revision INTEGER NOT NULL DEFAULT 1 CHECK(revision >= 1),
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL,
                UNIQUE(provider, credential_kind, remote_app_id)
            );

CREATE TABLE "channel_developer_sessions" (
                provider TEXT PRIMARY KEY NOT NULL CHECK(provider IN ('feishu', 'dingtalk', 'lark')),
                account_id TEXT NOT NULL
                    CHECK(length(trim(account_id)) > 0 AND length(account_id) <= 128),
                identity_json TEXT NOT NULL
                    CHECK(length(identity_json) > 0 AND length(identity_json) <= 65536),
                session_json TEXT NOT NULL
                    CHECK(length(session_json) > 0 AND length(session_json) <= 1048576),
                schema_version INTEGER NOT NULL DEFAULT 1 CHECK(schema_version = 1),
                revision INTEGER NOT NULL DEFAULT 1 CHECK(revision >= 1),
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL
            );

CREATE TABLE "automation_notification_delivery" (
                id TEXT PRIMARY KEY CHECK(length(trim(id)) > 0),
                automation_run_id TEXT NOT NULL
                    REFERENCES automation_run(id) ON DELETE CASCADE,
                provider TEXT NOT NULL CHECK(provider IN ('feishu', 'dingtalk', 'lark')),
                member_id TEXT NOT NULL CHECK(length(trim(member_id)) > 0),
                payload_json TEXT NOT NULL CHECK(
                    json_valid(payload_json)
                    AND json_type(payload_json) = 'object'
                ),
                status TEXT NOT NULL CHECK(status IN ('pending', 'attempting', 'sent', 'failed')),
                attempt_count INTEGER NOT NULL DEFAULT 0 CHECK(attempt_count BETWEEN 0 AND 3),
                available_at TEXT NOT NULL,
                lease_owner TEXT,
                lease_expires_at TEXT,
                external_delivery_message_id TEXT,
                failure_code TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                ended_at TEXT,
                UNIQUE(automation_run_id, provider),
                CHECK(
                    (status = 'attempting' AND lease_owner IS NOT NULL AND lease_expires_at IS NOT NULL)
                    OR (status <> 'attempting' AND lease_owner IS NULL AND lease_expires_at IS NULL)
                ),
                CHECK(
                    (status IN ('pending', 'attempting') AND ended_at IS NULL)
                    OR (status IN ('sent', 'failed') AND ended_at IS NOT NULL)
                )
            );

CREATE TABLE runtime_session_context_latest (
                conversation_id TEXT NOT NULL REFERENCES conversation(id) ON DELETE CASCADE,
                native_binding_id TEXT NOT NULL,
                native_binding_generation INTEGER NOT NULL CHECK(native_binding_generation >= 1),
                native_session_id TEXT NOT NULL,
                runtime_kind TEXT NOT NULL,
                runtime_version TEXT,
                model_key TEXT,
                effective_config_digest TEXT,
                context_used_tokens INTEGER CHECK(context_used_tokens IS NULL OR context_used_tokens >= 0),
                context_window_tokens INTEGER CHECK(context_window_tokens IS NULL OR context_window_tokens > 0),
                source TEXT NOT NULL,
                dialect_id TEXT NOT NULL,
                observed_at TEXT NOT NULL,
                source_agent_run_id TEXT NOT NULL,
                source_execution_epoch INTEGER NOT NULL CHECK(source_execution_epoch >= 1), native_context_ratio REAL
                CHECK(native_context_ratio IS NULL OR (native_context_ratio >= 0 AND native_context_ratio <= 1)),
                PRIMARY KEY(conversation_id),
                CHECK(context_used_tokens IS NULL OR context_window_tokens IS NULL
                    OR context_used_tokens <= context_window_tokens)
            );

CREATE TABLE member_creation (
        creation_id TEXT PRIMARY KEY NOT NULL,
        camp_id TEXT NOT NULL REFERENCES camp(id) ON DELETE CASCADE,
        snapshot_json TEXT NOT NULL CHECK(json_valid(snapshot_json)),
        created_at TEXT NOT NULL
    );

CREATE TABLE member_creation_preference (
        singleton INTEGER PRIMARY KEY CHECK(singleton=1),
        helper_agent_id TEXT NOT NULL
    );

CREATE TABLE pending_camp_draft_presence (
        camp_id TEXT NOT NULL REFERENCES camp(id) ON DELETE CASCADE,
        client_id TEXT NOT NULL,
        PRIMARY KEY(camp_id, client_id)
    );

CREATE TABLE mission_description (
    mission_id TEXT PRIMARY KEY NOT NULL REFERENCES mission(id) ON DELETE CASCADE,
    content_json TEXT NOT NULL CHECK(json_valid(content_json) AND json_type(content_json)='array')
);

CREATE TABLE member_runtime_environment (
        member_id TEXT NOT NULL REFERENCES agent_profile(id),
        runtime_kind TEXT NOT NULL,
        revision INTEGER NOT NULL CHECK(revision>0),
        ciphertext BLOB NOT NULL,
        PRIMARY KEY(member_id,runtime_kind,revision)
    );

CREATE TABLE runtime_environment_legacy (
        runtime_kind TEXT PRIMARY KEY,
        identity TEXT NOT NULL,
        ciphertext BLOB NOT NULL,
        variable_count INTEGER NOT NULL CHECK(variable_count>0),
        acknowledged_identity TEXT
    );

CREATE TABLE "context_additional_skills_evidence" (
                    context_manifest_id TEXT PRIMARY KEY REFERENCES context_manifest(id) ON DELETE CASCADE,
                    section_text TEXT , section_digest TEXT ,
                    omitted_json TEXT NOT NULL CHECK(json_valid(omitted_json))
                );

CREATE TABLE "event_log" (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                event_id TEXT UNIQUE,

                task_id TEXT REFERENCES task(id),
                turn_id TEXT,
                sequence INTEGER,
                event_type TEXT NOT NULL,
                native_method TEXT,
                payload_json TEXT NOT NULL,

                camp_id TEXT,
                entity_type TEXT,
                entity_id TEXT,
                actor_type TEXT,
                actor_id TEXT,
                source_agent_run_id TEXT,
                execution_epoch INTEGER,

                command_id TEXT,
                command_type TEXT,
                request_digest TEXT,
                request_digest_version INTEGER,
                result_status TEXT,
                result_code TEXT,
                result_payload_json TEXT,
                result_entity_type TEXT,
                result_entity_id TEXT,

                created_at TEXT NOT NULL, global_sequence INTEGER, command_client_id TEXT,

                CHECK (
                    (event_type = 'command.result'
                        AND command_id IS NOT NULL
                        AND command_type IS NOT NULL


                        AND result_status IS NOT NULL
                        AND result_code IS NOT NULL
                        AND result_payload_json IS NOT NULL)
                    OR
                    (event_type <> 'command.result'
                        AND command_id IS NULL
                        AND command_type IS NULL
                        AND request_digest IS NULL
                        AND request_digest_version IS NULL
                        AND result_status IS NULL
                        AND result_code IS NULL
                        AND result_payload_json IS NULL
                        AND result_entity_type IS NULL
                        AND result_entity_id IS NULL)
                ),
                CHECK (
                    (result_entity_type IS NULL AND result_entity_id IS NULL)
                    OR
                    (result_entity_type IS NOT NULL AND result_entity_id IS NOT NULL)
                )
            );

CREATE TABLE agent_run_claim_context (
                agent_run_id TEXT PRIMARY KEY REFERENCES agent_run(id) ON DELETE CASCADE,
                context_json TEXT NOT NULL CHECK(json_valid(context_json))
            );

CREATE TABLE "managed_blob" (
                id TEXT PRIMARY KEY,
                sha256 TEXT NOT NULL UNIQUE,
                byte_size INTEGER NOT NULL CHECK(byte_size >= 0),
                media_type TEXT NOT NULL,
                storage_relative_path TEXT NOT NULL UNIQUE,
                state TEXT NOT NULL CHECK(state IN ('present', 'missing', 'corrupt')),
                sensitivity TEXT NOT NULL CHECK(sensitivity IN ('normal', 'sensitive')),
                created_at TEXT NOT NULL,
                verified_at TEXT,
                updated_at TEXT NOT NULL
            , gc_candidate_at TEXT, gc_candidate_owner TEXT
                CHECK(gc_candidate_owner IS NULL OR gc_candidate_owner IN (
                    'execution_lifecycle', 'file_change_projection', 'camp_deletion'
                )));

CREATE TABLE "runtime_input_delivery" (
                    id TEXT PRIMARY KEY,
                    agent_run_id TEXT NOT NULL REFERENCES agent_run(id),
                    execution_epoch INTEGER NOT NULL CHECK(execution_epoch >= 1),
                    context_manifest_id TEXT NOT NULL REFERENCES "context_manifest"(id),
                    native_binding_id TEXT NOT NULL,
                    native_binding_generation INTEGER NOT NULL
                        CHECK(native_binding_generation >= 1),
                    boundary_camp_message_sequence INTEGER NOT NULL
                        CHECK(boundary_camp_message_sequence >= 0),
                    dynamic_payload_digest TEXT NOT NULL,
                    status TEXT NOT NULL CHECK(status IN (
                        'prepared', 'accepted', 'delivery_unknown', 'not_accepted'
                    )),
                    native_input_id TEXT,
                    prepared_at TEXT NOT NULL,
                    accepted_at TEXT,
                    resolved_at TEXT,
                    last_error TEXT,
                    updated_at TEXT NOT NULL,
                    bootstrap_redelivery_present INTEGER NOT NULL DEFAULT 0
                        CHECK(bootstrap_redelivery_present IN (0, 1)),
                    bootstrap_redelivery_revision INTEGER
                        CHECK(bootstrap_redelivery_revision >= 1),
                    bootstrap_redelivery_evidence_id TEXT
                        REFERENCES native_session_bootstrap_evidence(id),
                    bootstrap_redelivery_envelope_version INTEGER
                        CHECK(bootstrap_redelivery_envelope_version = 2),
                    bootstrap_redelivery_formatter_version INTEGER
                        CHECK(bootstrap_redelivery_formatter_version = 2), runtime_attachment_auth_receipt_version INTEGER
                        CHECK(runtime_attachment_auth_receipt_version IS NULL
                              OR runtime_attachment_auth_receipt_version = 1), runtime_attachment_auth_receipt_json TEXT
                        CHECK(runtime_attachment_auth_receipt_json IS NULL
                              OR json_valid(runtime_attachment_auth_receipt_json)), runtime_attachment_auth_receipt_digest TEXT, runtime_request_digest TEXT, dispatch_started_at TEXT, input_kind TEXT NOT NULL DEFAULT 'start' CHECK(input_kind IN ('start','steer')), input_sequence INTEGER NOT NULL DEFAULT 0 CHECK(input_sequence>=0), hermes_rules_envelope_version INTEGER CHECK(hermes_rules_envelope_version = 1), hermes_rules_digest TEXT, hermes_rules_delivery_kind TEXT CHECK(hermes_rules_delivery_kind IN ('initial','update','compaction_recovery','none')), hermes_runtime_payload_blob_id TEXT REFERENCES managed_blob(id),
                    UNIQUE(context_manifest_id, execution_epoch), UNIQUE(agent_run_id, execution_epoch, input_sequence),
                    CHECK(
                        (status = 'accepted' AND native_input_id IS NOT NULL
                         AND accepted_at IS NOT NULL)
                        OR status <> 'accepted'
                    )
                );

CREATE TABLE task_preference(singleton INTEGER PRIMARY KEY CHECK(singleton=1),enabled INTEGER NOT NULL CHECK(enabled IN (0,1)), heads_up_after_sequence INTEGER NOT NULL DEFAULT 0 CHECK(heads_up_after_sequence>=0));

CREATE TABLE "notification_occurrence" (
                id TEXT PRIMARY KEY,
                episode_id TEXT NOT NULL REFERENCES notification_episode(id) ON DELETE CASCADE,
                recipient_user_id TEXT NOT NULL CHECK(recipient_user_id = 'local_user'),
                semantic TEXT NOT NULL CHECK(semantic IN (
                    'approval_pending', 'user_mention', 'turn_completed',
                    'turn_failed', 'turn_incomplete', 'run_stopped', 'round_completed', 'single_chat_reply', 'mission_needs_you', 'mission_status_changed', 'task_status_changed'
                )),
                source_type TEXT NOT NULL CHECK(source_type IN (
                    'approval', 'camp_message', 'camp_turn', 'agent_run', 'round', 'mission', 'task', 'single_chat_message'
                )),
                source_id TEXT NOT NULL,
                source_revision INTEGER NOT NULL CHECK(source_revision >= 1),
                camp_id TEXT NOT NULL,
                camp_turn_id TEXT,
                agent_run_id TEXT,
                source_message_id TEXT,
                approval_id TEXT,
                admitted_episode_version INTEGER NOT NULL
                    CHECK(admitted_episode_version >= 1),
                admitted_attention_revision INTEGER NOT NULL
                    CHECK(admitted_attention_revision >= 1),
                admitted_change_sequence INTEGER NOT NULL
                    CHECK(admitted_change_sequence >= 1),
                occurred_at TEXT NOT NULL,
 interruption_kind TEXT CHECK(
                        (semantic<>'run_stopped' OR interruption_kind IS NOT NULL)
                        AND (interruption_kind IS NULL OR (interruption_kind IN ('user_stop','app_shutdown','execution_lost')
                          AND source_type='agent_run' AND semantic IN ('run_stopped','turn_failed','turn_incomplete')))),
 business_status TEXT,
                UNIQUE(
                    recipient_user_id, semantic, source_type, source_id, source_revision
                ),
                CHECK (
                    (semantic = 'user_mention' AND source_type = 'camp_message'
                        AND source_message_id = source_id AND approval_id IS NULL
                        AND agent_run_id IS NULL)
                    OR
                    (semantic IN ('turn_completed', 'turn_failed', 'turn_incomplete', 'run_stopped')
                        AND source_message_id IS NULL AND approval_id IS NULL
                        AND ((source_type = 'camp_turn' AND camp_turn_id = source_id
                              AND agent_run_id IS NULL)
                          OR (source_type = 'agent_run' AND agent_run_id = source_id
                              AND camp_turn_id IS NULL)))
                    OR
                    (semantic = 'approval_pending' AND source_type = 'approval'
                        AND approval_id = source_id AND source_message_id IS NULL
                        AND agent_run_id IS NULL)
                 OR (semantic='round_completed' AND source_type='round' AND agent_run_id IS NOT NULL) OR (semantic='single_chat_reply' AND source_type='single_chat_message' AND agent_run_id IS NOT NULL) OR (semantic IN ('mission_needs_you','mission_status_changed') AND source_type='mission' AND business_status IS NOT NULL AND ((semantic='mission_needs_you' AND business_status='needs_you') OR (semantic='mission_status_changed' AND business_status IN ('not_started','in_progress','completed')))) OR (semantic='task_status_changed' AND source_type='task' AND business_status IS NOT NULL AND business_status IN ('pending','in_progress','blocked','completed','cancelled'))
));

CREATE TABLE "notification_change_journal" (
                change_sequence INTEGER PRIMARY KEY CHECK(change_sequence >= 1),
                episode_id TEXT NOT NULL,
                episode_version INTEGER NOT NULL CHECK(episode_version >= 1),
                attention_revision INTEGER NOT NULL CHECK(attention_revision >= 1),
                operation TEXT NOT NULL CHECK(operation IN ('upsert', 'remove')),
                change_cause TEXT NOT NULL CHECK(change_cause IN (
                    'occurrence_admitted', 'acknowledged', 'satisfied', 'resolved',
                    'cleared', 'retained'
                )),
                heads_up_reason TEXT CHECK(heads_up_reason IN (
                    'approval_pending', 'user_mention', 'turn_completed',
                    'turn_failed', 'turn_incomplete', 'run_stopped', 'round_completed', 'single_chat_reply', 'mission_needs_you', 'mission_status_changed', 'task_status_changed'
                )),
                changed_at TEXT NOT NULL
            , affected_acknowledgement_id TEXT, cleared_through_attention_revision INTEGER
                CHECK(
                    cleared_through_attention_revision IS NULL
                    OR cleared_through_attention_revision >= 0
                ));

CREATE TABLE runtime_common_environment (
        runtime_kind TEXT NOT NULL,
        revision INTEGER NOT NULL CHECK(revision>0),
        ciphertext BLOB NOT NULL,
        PRIMARY KEY(runtime_kind,revision)
    );

CREATE TABLE member_environment_inheritance (
        member_id TEXT NOT NULL,
        runtime_kind TEXT NOT NULL,
        revision INTEGER NOT NULL,
        inherit_common INTEGER NOT NULL CHECK(inherit_common IN (0,1)),
        PRIMARY KEY(member_id,runtime_kind,revision),
        FOREIGN KEY(member_id,runtime_kind,revision)
            REFERENCES member_runtime_environment(member_id,runtime_kind,revision)
    );

CREATE TABLE web_pasted_text_attachment (
    attachment_id TEXT PRIMARY KEY,
    camp_id TEXT NOT NULL REFERENCES camp(id) ON DELETE CASCADE,
    client_id TEXT NOT NULL REFERENCES web_editor_identity(client_id),
    source_path TEXT NOT NULL UNIQUE,
    entered_send_flow INTEGER NOT NULL DEFAULT 0 CHECK(entered_send_flow IN (0,1))
);

CREATE TABLE "native_session_bootstrap_evidence" (
                    id TEXT PRIMARY KEY,
                    conversation_id TEXT NOT NULL REFERENCES conversation(id),
                    native_binding_id TEXT NOT NULL,
                    native_binding_generation INTEGER NOT NULL
                        CHECK(native_binding_generation >= 1),
                    contract_version TEXT NOT NULL
                        CHECK((contract_version IN ('native_session_bootstrap_v3', 'native_session_bootstrap_v4', 'native_session_bootstrap_v5') OR contract_version = 'native_session_bootstrap_v6')),
                    bootstrap_formatter_version INTEGER NOT NULL
                        CHECK((bootstrap_formatter_version IN (3, 4, 5) OR bootstrap_formatter_version = 6)),
                    session_charter_blob_id TEXT NOT NULL REFERENCES managed_blob(id),
                    session_charter_digest TEXT NOT NULL,
                    memory_entrypoint_blob_id TEXT NOT NULL REFERENCES managed_blob(id),
                    memory_entrypoint_digest TEXT NOT NULL,
                    observed_memory_revisions_json TEXT NOT NULL,
                    authorization_basis_digest TEXT NOT NULL,
                    delivery_mode TEXT NOT NULL
                        CHECK(delivery_mode IN ('native_append', 'first_payload', 'managed_system_prompt')),
                    created_at TEXT NOT NULL
                );

CREATE TABLE creation_preferences(
                singleton INTEGER PRIMARY KEY CHECK(singleton=1),
                state_json TEXT NOT NULL CHECK(json_valid(state_json))
            );

CREATE TABLE "team"(
                id TEXT PRIMARY KEY, name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 80),
                roster_json TEXT NOT NULL CHECK(json_valid(roster_json)),
                guidance TEXT NOT NULL CHECK(length(guidance)<=10000),
                version INTEGER NOT NULL CHECK(version >= 1), created_at TEXT NOT NULL
            );

CREATE TABLE "thread_team_bootstrap"(
                camp_id TEXT PRIMARY KEY REFERENCES camp(id) ON DELETE CASCADE,
                guidance TEXT NOT NULL CHECK(length(guidance) BETWEEN 1 AND 10000)
            );

CREATE TABLE channel_guest_request (
    id TEXT PRIMARY KEY,
    provider TEXT NOT NULL CHECK(provider IN ('feishu','lark')),
    tenant_key TEXT NOT NULL,
    chat_id TEXT NOT NULL,
    principal_id TEXT NOT NULL REFERENCES external_principal(id) ON DELETE CASCADE,
    state TEXT NOT NULL CHECK(state IN ('pending','approved','denied','expired','removed')),
    held_json TEXT NOT NULL DEFAULT '[]' CHECK(json_type(held_json)='array' AND (state='pending' OR held_json='[]')),
    nonce TEXT NOT NULL,
    version INTEGER NOT NULL DEFAULT 1 CHECK(version>=1),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX channel_guest_request_live
    ON channel_guest_request(provider, tenant_key, chat_id, principal_id)
    WHERE state IN ('pending','approved');

CREATE TABLE "channel_delivery" (
                id TEXT PRIMARY KEY,
                request_id TEXT REFERENCES channel_turn_request(id) ON DELETE CASCADE,
                pending_binding_id TEXT REFERENCES pending_camp_binding(id) ON DELETE CASCADE,
                channel_binding_id TEXT REFERENCES channel_conversation_binding(id) ON DELETE CASCADE,
                console_id TEXT REFERENCES channel_execution_console(id) ON DELETE CASCADE,
                dedupe_key TEXT NOT NULL UNIQUE,
                delivery_kind TEXT NOT NULL CHECK(delivery_kind IN (
                    'project_selection', 'queue_ack', 'execution_console_upsert',
                    'execution_console_recall', 'agent_output',
                    'agent_attachment', 'attention', 'native_interaction', 'guest_request'
                )),
                priority INTEGER NOT NULL DEFAULT 60 CHECK(priority BETWEEN 0 AND 100),
                target_app_id TEXT NOT NULL,
                source_agent_id TEXT,
                source_camp_message_id TEXT REFERENCES camp_message(id),
                attachment_ordinal INTEGER CHECK(attachment_ordinal >= 0),
                payload_json TEXT NOT NULL,
                status TEXT NOT NULL CHECK(status IN ('pending', 'attempting', 'sent', 'failed')),
                attempt_count INTEGER NOT NULL DEFAULT 0 CHECK(attempt_count >= 0),
                available_at TEXT NOT NULL,
                lease_owner TEXT,
                lease_expires_at TEXT,
                external_delivery_message_id TEXT,
                failure_code TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                ended_at TEXT, retry_suppression_json TEXT,
                CHECK(
                    (request_id IS NOT NULL
                        AND pending_binding_id IS NULL
                        AND channel_binding_id IS NULL
                        AND delivery_kind NOT IN ('project_selection', 'guest_request'))
                    OR (request_id IS NULL
                        AND pending_binding_id IS NOT NULL
                        AND channel_binding_id IS NULL
                        AND delivery_kind = 'project_selection')
                    OR (request_id IS NULL
                        AND pending_binding_id IS NULL
                        AND channel_binding_id IS NOT NULL
                        AND delivery_kind IN ('agent_output', 'agent_attachment', 'native_interaction', 'guest_request'))
                ),
                CHECK(
                    (delivery_kind IN ('execution_console_upsert', 'execution_console_recall')
                        AND console_id IS NOT NULL)
                    OR (delivery_kind NOT IN ('execution_console_upsert', 'execution_console_recall')
                        AND console_id IS NULL)
                ),
                CHECK(
                    (delivery_kind = 'agent_attachment'
                        AND source_camp_message_id IS NOT NULL
                        AND attachment_ordinal IS NOT NULL)
                    OR (delivery_kind <> 'agent_attachment' AND attachment_ordinal IS NULL)
                ),
                CHECK(
                    (status IN ('pending', 'attempting') AND ended_at IS NULL)
                    OR (status IN ('sent', 'failed') AND ended_at IS NOT NULL)
                ),
                CHECK(
                    (status = 'attempting' AND lease_owner IS NOT NULL
                        AND lease_expires_at IS NOT NULL)
                    OR (status <> 'attempting' AND lease_owner IS NULL
                        AND lease_expires_at IS NULL)
                )
            );

CREATE TABLE memory_preference (
        singleton INTEGER PRIMARY KEY CHECK(singleton=1),
        enabled INTEGER NOT NULL CHECK(enabled IN (0,1)),
        heads_up_after_global_sequence INTEGER NOT NULL CHECK(heads_up_after_global_sequence>=0)
    );

CREATE TABLE "adapter_installation" (
                    id TEXT PRIMARY KEY,
                    adapter_kind TEXT NOT NULL CHECK(adapter_kind IN (
                        'codex-cli', 'opencode-cli', 'copilot-cli',
                        'claude-code-cli', 'antigravity-app', 'kiro-cli',
                        'qoder-cli', 'codebuddy-cli', 'qwen-code', 'trae-cn-cli',
                        'cursor-agent', 'kimi-code-cli', 'grok-build', 'deepseek-harness', 'cline-cli', 'command-code-cli', 'minimax-code-cli', 'hermes-cli', 'kilo-cli', 'goose-cli', 'zcode-app', 'pi'
                    )),
                    executable_path TEXT NOT NULL,
                    command_name TEXT NOT NULL,
                    installation_class TEXT NOT NULL
                        CHECK(installation_class IN ('managed_default', 'custom')),
                    source TEXT NOT NULL CHECK(source IN (
                        'manual', 'env', 'inherited_path', 'login_shell',
                        'known_location', 'custom'
                    )),
                    auth_scope TEXT NOT NULL,
                    enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0, 1)),
                    generation INTEGER NOT NULL DEFAULT 1 CHECK(generation >= 1),
                    path_state TEXT NOT NULL DEFAULT 'valid'
                        CHECK(path_state IN ('valid', 'path_missing')),
                    version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

CREATE TABLE "agent_profile" (
                    uuid TEXT PRIMARY KEY,
                    id TEXT NOT NULL UNIQUE,
                    slug TEXT NOT NULL UNIQUE,
                    display_name TEXT NOT NULL,
                    accent TEXT NOT NULL,
                    runtime_enabled INTEGER NOT NULL DEFAULT 0,
                    visual_state_json TEXT NOT NULL DEFAULT '{}',
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    avatar_ref TEXT,
                    default_capabilities_json TEXT NOT NULL DEFAULT '[]',
                    default_provider TEXT,
                    default_model TEXT,
                    profile_status TEXT NOT NULL DEFAULT 'present',
                    version INTEGER NOT NULL DEFAULT 1,
                    archived_at TEXT,
                    handle TEXT,
                    default_runtime_installation_id TEXT REFERENCES adapter_installation(id),
                    default_model_selection_json TEXT,
                    default_permission_config_json TEXT,
                    member_order INTEGER NOT NULL DEFAULT 0,
                    removed_at TEXT,
                    selected_runtime_adapter_kind TEXT CHECK(
                        selected_runtime_adapter_kind IS NULL OR
                        selected_runtime_adapter_kind IN (
                            'codex-cli', 'opencode-cli', 'copilot-cli',
                            'claude-code-cli', 'antigravity-app', 'kiro-cli',
                            'qoder-cli', 'codebuddy-cli', 'qwen-code', 'trae-cn-cli',
                            'cursor-agent', 'kimi-code-cli', 'grok-build', 'deepseek-harness', 'cline-cli', 'command-code-cli', 'minimax-code-cli', 'hermes-cli', 'kilo-cli', 'goose-cli', 'zcode-app', 'pi'
                        )
                    ),
                    team_role TEXT NOT NULL DEFAULT '',
                    professional_responsibilities TEXT NOT NULL DEFAULT '',
                    personality_traits_json TEXT NOT NULL DEFAULT '[]',
                    working_principles TEXT NOT NULL DEFAULT '',
                    growth_topic TEXT NOT NULL DEFAULT ''
                , runtime_binding_revision TEXT NOT NULL DEFAULT '', default_runtime_generation INTEGER);

CREATE TABLE "bootstrap_redelivery_requirement" (
                    conversation_id TEXT NOT NULL
                        REFERENCES conversation(id) ON DELETE CASCADE,
                    native_binding_id TEXT NOT NULL,
                    native_binding_generation INTEGER NOT NULL
                        CHECK(native_binding_generation >= 1),
                    adapter_kind TEXT NOT NULL CHECK(adapter_kind IN (
                        'copilot-cli', 'opencode-cli', 'kiro-cli', 'qoder-cli',
                        'codebuddy-cli', 'qwen-code', 'kimi-code-cli', 'grok-build', 'deepseek-harness', 'cline-cli', 'command-code-cli', 'minimax-code-cli', 'hermes-cli', 'kilo-cli', 'goose-cli', 'zcode-app'
                    )),
                    requested_revision INTEGER NOT NULL DEFAULT 0
                        CHECK(requested_revision >= 0),
                    acknowledged_revision INTEGER NOT NULL DEFAULT 0
                        CHECK(acknowledged_revision >= 0),
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    PRIMARY KEY(native_binding_id, native_binding_generation),
                    UNIQUE(conversation_id, native_binding_generation),
                    CHECK(acknowledged_revision <= requested_revision)
                );

CREATE TABLE "compaction_detector_policy" (
                    adapter_kind TEXT PRIMARY KEY CHECK(adapter_kind IN (
                        'copilot-cli', 'opencode-cli', 'kiro-cli', 'qoder-cli',
                        'codebuddy-cli', 'qwen-code', 'kimi-code-cli', 'grok-build', 'deepseek-harness', 'cline-cli', 'command-code-cli', 'minimax-code-cli', 'hermes-cli', 'kilo-cli', 'goose-cli', 'zcode-app',
                        'antigravity-app'
                    )),
                    policy TEXT NOT NULL CHECK(policy IN ('disabled', 'best_effort')),
                    policy_epoch INTEGER NOT NULL CHECK(policy_epoch >= 1),
                    release_version TEXT NOT NULL,
                    applied_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

CREATE TABLE "native_session_compaction_observer_lease" (
                    id TEXT PRIMARY KEY,
                    conversation_id TEXT NOT NULL
                        REFERENCES conversation(id) ON DELETE CASCADE,
                    adapter_installation_id TEXT NOT NULL,
                    adapter_kind TEXT NOT NULL CHECK(adapter_kind IN (
                        'copilot-cli', 'opencode-cli', 'kiro-cli', 'qoder-cli',
                        'codebuddy-cli', 'qwen-code', 'kimi-code-cli', 'grok-build', 'deepseek-harness', 'cline-cli', 'command-code-cli', 'minimax-code-cli', 'hermes-cli', 'kilo-cli', 'goose-cli', 'zcode-app'
                    )),
                    host_instance_id TEXT NOT NULL CHECK(length(trim(host_instance_id)) > 0),
                    relay_process_id TEXT NOT NULL CHECK(length(trim(relay_process_id)) > 0),
                    native_session_id TEXT NOT NULL CHECK(length(trim(native_session_id)) > 0),
                    native_binding_id TEXT NOT NULL CHECK(length(trim(native_binding_id)) > 0),
                    native_binding_generation INTEGER NOT NULL
                        CHECK(native_binding_generation >= 1),
                    detector_policy_epoch INTEGER NOT NULL
                        CHECK(detector_policy_epoch >= 1),
                    status TEXT NOT NULL CHECK(status IN ('active', 'fenced')),
                    created_at TEXT NOT NULL,
                    fenced_at TEXT,
                    fence_reason TEXT,
                    updated_at TEXT NOT NULL,
                    CHECK(
                        (status = 'active' AND fenced_at IS NULL AND fence_reason IS NULL)
                        OR
                        (status = 'fenced' AND fenced_at IS NOT NULL
                            AND length(trim(fence_reason)) > 0)
                    )
                );

CREATE TABLE "skill_group_assignment" (
                    group_key TEXT NOT NULL CHECK(group_key IN (
                        'codex', 'opencode', 'copilot', 'claude_compatible',
                        'antigravity', 'kiro', 'qoder', 'codebuddy', 'qwen', 'trae',
                        'cursor', 'kimi', 'grok', 'dsh', 'cline', 'command_code', 'minimax', 'hermes', 'kilo', 'goose', 'zcode', 'pi'
                    )),
                    skill_id TEXT NOT NULL REFERENCES skill(id) ON DELETE CASCADE,
                    revision_id TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    PRIMARY KEY(group_key, skill_id),
                    FOREIGN KEY(revision_id, skill_id)
                        REFERENCES skill_revision(id, skill_id) ON DELETE CASCADE
                );

CREATE TABLE "skill_projection_observation" (
                    execution_root TEXT NOT NULL,
                    group_key TEXT NOT NULL CHECK(group_key IN (
                        'codex', 'opencode', 'copilot', 'claude_compatible',
                        'antigravity', 'kiro', 'qoder', 'codebuddy', 'qwen', 'trae',
                        'cursor', 'kimi', 'grok', 'dsh', 'cline', 'command_code', 'minimax', 'hermes', 'kilo', 'goose', 'zcode', 'pi'
                    )),
                    skill_id TEXT NOT NULL REFERENCES skill(id) ON DELETE CASCADE,
                    revision_id TEXT NOT NULL,
                    entry_path TEXT NOT NULL,
                    delivered_via_group_key TEXT CHECK(
                        delivered_via_group_key IS NULL OR delivered_via_group_key IN (
                            'codex', 'opencode', 'copilot', 'claude_compatible',
                            'antigravity', 'kiro', 'qoder', 'codebuddy', 'qwen', 'trae',
                            'cursor', 'kimi', 'grok', 'dsh', 'cline', 'command_code', 'minimax', 'hermes', 'kilo', 'goose', 'zcode', 'pi'
                        )
                    ),
                    duplicate_visible INTEGER NOT NULL DEFAULT 0
                        CHECK(duplicate_visible IN (0, 1)),
                    state TEXT NOT NULL CHECK(state IN (
                        'ready', 'stale', 'shadowed', 'pending_removal', 'error'
                    )),
                    last_error_code TEXT,
                    last_observed_at TEXT NOT NULL,
                    operation_id TEXT CHECK(
                        operation_id IS NULL OR length(operation_id) = 36
                    ),
                    entry_identity TEXT CHECK(
                        entry_identity IS NULL OR length(entry_identity) = 49
                    ),
                    PRIMARY KEY(execution_root, group_key, skill_id),
                    FOREIGN KEY(revision_id, skill_id)
                        REFERENCES skill_revision(id, skill_id) ON DELETE CASCADE
                );

CREATE TABLE "camp_message_delivery" (
                    id TEXT PRIMARY KEY,
                    camp_id TEXT NOT NULL REFERENCES camp(id) ON DELETE CASCADE,
                    message_id TEXT REFERENCES camp_message(id) ON DELETE CASCADE,
                    source_kind TEXT NOT NULL DEFAULT 'message' CHECK(
                        (source_kind = 'message' AND message_id IS NOT NULL)
                        OR (source_kind = 'continuation' AND message_id IS NULL)),
                    recipient_agent_id TEXT NOT NULL REFERENCES agent_profile(id),
                    recipient_membership_version_at_admission INTEGER NOT NULL CHECK(
                        recipient_membership_version_at_admission >= 1
                    ),
                    queue_sequence INTEGER NOT NULL CHECK(queue_sequence >= 1),
                    status TEXT NOT NULL DEFAULT 'waiting' CHECK(status IN (
                        'waiting', 'claimed', 'settled', 'failed', 'cancelled'
                    )),
                    claimed_agent_run_id TEXT REFERENCES agent_run(id),
                    failure_code TEXT,
                    version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
                    created_at TEXT NOT NULL,
                    claimed_at TEXT,
                    ended_at TEXT,
                    updated_at TEXT NOT NULL, requested_mode TEXT NOT NULL DEFAULT 'start' CHECK(requested_mode IN ('start','steer')), target_execution_epoch INTEGER CHECK(target_execution_epoch>0), message_content_revision INTEGER NOT NULL DEFAULT 1 CHECK(message_content_revision>0),

                    UNIQUE(camp_id, recipient_agent_id, queue_sequence),
                    CHECK(
                        (status = 'waiting'
                            AND claimed_agent_run_id IS NULL
                            AND claimed_at IS NULL
                            AND ended_at IS NULL)
                        OR
                        (status = 'claimed'
                            AND claimed_agent_run_id IS NOT NULL
                            AND claimed_at IS NOT NULL
                            AND ended_at IS NULL)
                        OR
                        (status IN ('settled', 'failed')
                            AND claimed_agent_run_id IS NOT NULL
                            AND claimed_at IS NOT NULL
                            AND ended_at IS NOT NULL)
                        OR
                        (status = 'cancelled' AND ended_at IS NOT NULL)
                    )
                );

CREATE TABLE "single_chat_pending_input" (
                    id TEXT PRIMARY KEY,
                    conversation_id TEXT
                        REFERENCES conversation(id) ON DELETE CASCADE,
                    enqueue_sequence INTEGER NOT NULL CHECK(enqueue_sequence > 0),
                    revision INTEGER NOT NULL DEFAULT 1 CHECK(revision > 0),
                    state TEXT NOT NULL DEFAULT 'queued'
                        CHECK(state IN ('queued', 'needs_repair', 'published', 'cancelled')),
                    body TEXT NOT NULL,
                    source_attachments_json TEXT NOT NULL DEFAULT '[]'
                        CHECK(json_valid(source_attachments_json)
                            AND json_type(source_attachments_json) = 'array'),
                    user_id TEXT NOT NULL, thread_id TEXT REFERENCES camp(id) ON DELETE CASCADE,
    thread_payload_json TEXT CHECK(thread_payload_json IS NULL OR json_type(thread_payload_json)='object'),
                    published_conversation_message_id TEXT
                        REFERENCES conversation_message(id),
                    published_camp_turn_id TEXT REFERENCES camp_turn(id),
                    published_agent_run_id TEXT REFERENCES agent_run(id),
                    published_at TEXT,
                    last_attempt_error_code TEXT,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL, quotes_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(quotes_json) AND json_type(quotes_json)='array'), client_id TEXT NOT NULL DEFAULT 'desktop',
                    UNIQUE(conversation_id, enqueue_sequence),
                    UNIQUE(conversation_id, id),
                    CHECK((state = 'published') =
                        (published_conversation_message_id IS NOT NULL)),
                    CHECK((state = 'published') = (published_camp_turn_id IS NOT NULL)),
                    CHECK((state = 'published') = (published_agent_run_id IS NOT NULL))
                , CHECK (
    (conversation_id IS NOT NULL AND thread_id IS NULL AND thread_payload_json IS NULL)
    OR (conversation_id IS NULL AND thread_id IS NOT NULL AND thread_payload_json IS NOT NULL
        AND state IN ('queued','needs_repair'))
));

CREATE TABLE host_project_preferences (
    singleton INTEGER PRIMARY KEY CHECK(singleton = 1),
    revision INTEGER NOT NULL DEFAULT 0,
    initialized INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE host_project_directory (
    project_path TEXT PRIMARY KEY NOT NULL,
    display_name TEXT,
    sort_index INTEGER NOT NULL,
    removed_at TEXT
);

CREATE TABLE "context_manifest" (
                    id TEXT PRIMARY KEY,
                    agent_run_id TEXT NOT NULL REFERENCES agent_run(id),
                    bootstrap_evidence_id TEXT NOT NULL
                        REFERENCES native_session_bootstrap_evidence(id),
                    native_binding_generation INTEGER NOT NULL
                        CHECK(native_binding_generation >= 1),
                    camp_message_boundary_sequence INTEGER NOT NULL
                        CHECK(camp_message_boundary_sequence >= 0),
                    conversation_message_boundary_sequence INTEGER NOT NULL
                        CHECK(conversation_message_boundary_sequence >= 0),
                    raw_message_refs_json TEXT NOT NULL DEFAULT '[]'
                        CHECK(json_valid(raw_message_refs_json)),
                    collaboration_state_digest TEXT NOT NULL,
                    collaboration_state_included INTEGER NOT NULL
                        CHECK(collaboration_state_included IN (0, 1)),
                    run_fact_refs_json TEXT NOT NULL DEFAULT '[]'
                        CHECK(json_valid(run_fact_refs_json)),
                    run_fact_digest TEXT ,
                    current_input_source_json TEXT NOT NULL
                        CHECK(json_valid(current_input_source_json)),
                    attachment_refs_json TEXT NOT NULL DEFAULT '[]'
                        CHECK(json_valid(attachment_refs_json)),
                    attachment_digest TEXT ,
                    skill_exposure_json TEXT NOT NULL,
                    skill_exposure_digest TEXT ,
                    current_input_skill_resolution_json TEXT NOT NULL,
                    current_input_skill_resolution_digest TEXT ,
                    message_projection_audience TEXT NOT NULL CHECK(message_projection_audience IN ('agent_v1', 'agent_v2')),
                    a2a_guidance_evidence_json TEXT ,
                    a2a_guidance_evidence_digest TEXT ,
                    mcp_exposure_json TEXT NOT NULL,
                    mcp_exposure_digest TEXT ,
                    mcp_projection_digest TEXT ,
                    self_active_task_evidence_json TEXT
                        CHECK(json_valid(self_active_task_evidence_json)),
                    self_active_task_evidence_digest TEXT ,
                    history_fence_version INTEGER NOT NULL DEFAULT 0
                        CHECK(history_fence_version IN (0, 1)),
                    global_public_message_boundary INTEGER NOT NULL DEFAULT 0
                        CHECK(global_public_message_boundary >= 0),
                    previous_accepted_public_boundary_sequence INTEGER NOT NULL
                        CHECK(previous_accepted_public_boundary_sequence >= 0),
                    context_delivery_profile_version INTEGER NOT NULL
                        CHECK(context_delivery_profile_version IN (4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16)),
                    context_delivery_profile_json TEXT
                        CHECK(json_valid(context_delivery_profile_json)),
                    context_delivery_profile_digest TEXT ,
                    originating_public_user_message_ref_json TEXT
                        CHECK(originating_public_user_message_ref_json IS NULL
                              OR json_valid(originating_public_user_message_ref_json)),
                    recent_message_refs_json TEXT NOT NULL DEFAULT '[]'
                        CHECK(json_valid(recent_message_refs_json)),
                    omitted_message_count INTEGER CHECK(omitted_message_count >= 1),
                    omitted_message_sequence_start INTEGER
                        CHECK(omitted_message_sequence_start >= 1),
                    omitted_message_sequence_end INTEGER
                        CHECK(omitted_message_sequence_end >= omitted_message_sequence_start),
                    formatter_version INTEGER NOT NULL
                        CHECK(formatter_version IN (20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 47, 48, 49, 50, 51, 52, 53, 54)),
                    rendered_payload_blob_id TEXT NOT NULL REFERENCES managed_blob(id),
                    rendered_payload_digest TEXT ,
                    created_at TEXT NOT NULL,
                    reference_closure_refs_json TEXT NOT NULL DEFAULT '[]'
                        CHECK(json_valid(reference_closure_refs_json)),
                    omission_entries_json TEXT NOT NULL DEFAULT '[]'
                        CHECK(json_valid(omission_entries_json)),
                    shared_message_evidence_json TEXT NOT NULL DEFAULT '[]'
                        CHECK(json_valid(shared_message_evidence_json)),
                    shared_message_evidence_digest TEXT ,
                    run_fact_payload_json TEXT  DEFAULT '[]'
                        CHECK(json_valid(run_fact_payload_json)),
                    context_manifest_version INTEGER NOT NULL DEFAULT 19
                        CHECK(context_manifest_version IN (19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 47, 48, 49, 50, 51, 52, 53, 54)),
                    run_facts_schema_version INTEGER NOT NULL DEFAULT 1
                        CHECK(run_facts_schema_version IN (1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 16, 17)),
                    camp_attachment_view_receipt_version INTEGER
                        CHECK(camp_attachment_view_receipt_version IS NULL
                              OR camp_attachment_view_receipt_version IN (1, 2)),
                    camp_attachment_view_receipt_json TEXT
                        CHECK(camp_attachment_view_receipt_json IS NULL
                              OR json_valid(camp_attachment_view_receipt_json)),
                    camp_attachment_view_receipt_digest TEXT, workspace_fact_json TEXT CHECK(workspace_fact_json IS NULL OR json_valid(workspace_fact_json)), workspace_fact_digest TEXT, workspace_fact_included INTEGER NOT NULL DEFAULT 0 CHECK(workspace_fact_included IN (0,1)), mission_details_version INTEGER CHECK(mission_details_version IS NULL OR mission_details_version >= 1), live_history_directory INTEGER NOT NULL DEFAULT 0, source_delivery_id TEXT REFERENCES camp_message_delivery(id),
                    CHECK(
                        (context_manifest_version = 24 AND formatter_version = 24 AND run_facts_schema_version = 3 AND ((camp_attachment_view_receipt_version IS NULL AND camp_attachment_view_receipt_json IS NULL AND camp_attachment_view_receipt_digest IS NULL) OR (camp_attachment_view_receipt_version = 2 AND camp_attachment_view_receipt_json IS NOT NULL AND camp_attachment_view_receipt_digest IS NOT NULL)))
                        OR
                        (context_manifest_version = 37 AND formatter_version = 37 AND run_facts_schema_version = 6 AND ((camp_attachment_view_receipt_version IS NULL AND camp_attachment_view_receipt_json IS NULL AND camp_attachment_view_receipt_digest IS NULL) OR (camp_attachment_view_receipt_version = 2 AND camp_attachment_view_receipt_json IS NOT NULL AND camp_attachment_view_receipt_digest IS NOT NULL)))
 OR
 (context_manifest_version = 38 AND formatter_version = 38 AND run_facts_schema_version = 9 AND ((camp_attachment_view_receipt_version IS NULL AND camp_attachment_view_receipt_json IS NULL AND camp_attachment_view_receipt_digest IS NULL) OR (camp_attachment_view_receipt_version = 2 AND camp_attachment_view_receipt_json IS NOT NULL AND camp_attachment_view_receipt_digest IS NOT NULL)))
 OR
 (context_manifest_version = 37 AND formatter_version = 37 AND run_facts_schema_version = 10 AND ((camp_attachment_view_receipt_version IS NULL AND camp_attachment_view_receipt_json IS NULL AND camp_attachment_view_receipt_digest IS NULL) OR (camp_attachment_view_receipt_version = 2 AND camp_attachment_view_receipt_json IS NOT NULL AND camp_attachment_view_receipt_digest IS NOT NULL)))
 OR
 (context_manifest_version = 39 AND formatter_version = 39 AND run_facts_schema_version = 10 AND ((camp_attachment_view_receipt_version IS NULL AND camp_attachment_view_receipt_json IS NULL AND camp_attachment_view_receipt_digest IS NULL) OR (camp_attachment_view_receipt_version = 2 AND camp_attachment_view_receipt_json IS NOT NULL AND camp_attachment_view_receipt_digest IS NOT NULL)))
 OR
 (context_manifest_version = 53 AND formatter_version = 53 AND run_facts_schema_version = 17 AND ((camp_attachment_view_receipt_version IS NULL AND camp_attachment_view_receipt_json IS NULL AND camp_attachment_view_receipt_digest IS NULL) OR (camp_attachment_view_receipt_version = 2 AND camp_attachment_view_receipt_json IS NOT NULL AND camp_attachment_view_receipt_digest IS NOT NULL)))
 OR
 (context_manifest_version = 51 AND formatter_version = 51 AND run_facts_schema_version = 17 AND ((camp_attachment_view_receipt_version IS NULL AND camp_attachment_view_receipt_json IS NULL AND camp_attachment_view_receipt_digest IS NULL) OR (camp_attachment_view_receipt_version = 2 AND camp_attachment_view_receipt_json IS NOT NULL AND camp_attachment_view_receipt_digest IS NOT NULL)))
 OR
 (context_manifest_version = 50 AND formatter_version = 50 AND run_facts_schema_version = 17 AND ((camp_attachment_view_receipt_version IS NULL AND camp_attachment_view_receipt_json IS NULL AND camp_attachment_view_receipt_digest IS NULL) OR (camp_attachment_view_receipt_version = 2 AND camp_attachment_view_receipt_json IS NOT NULL AND camp_attachment_view_receipt_digest IS NOT NULL)))
 OR
 (context_manifest_version = 49 AND formatter_version = 49 AND run_facts_schema_version = 17 AND ((camp_attachment_view_receipt_version IS NULL AND camp_attachment_view_receipt_json IS NULL AND camp_attachment_view_receipt_digest IS NULL) OR (camp_attachment_view_receipt_version = 2 AND camp_attachment_view_receipt_json IS NOT NULL AND camp_attachment_view_receipt_digest IS NOT NULL)))
 OR
 (context_manifest_version = 48 AND formatter_version = 48 AND run_facts_schema_version = 17 AND ((camp_attachment_view_receipt_version IS NULL AND camp_attachment_view_receipt_json IS NULL AND camp_attachment_view_receipt_digest IS NULL) OR (camp_attachment_view_receipt_version = 2 AND camp_attachment_view_receipt_json IS NOT NULL AND camp_attachment_view_receipt_digest IS NOT NULL)))
 OR
 (context_manifest_version = 45 AND formatter_version = 45 AND run_facts_schema_version = 14 AND ((camp_attachment_view_receipt_version IS NULL AND camp_attachment_view_receipt_json IS NULL AND camp_attachment_view_receipt_digest IS NULL) OR (camp_attachment_view_receipt_version = 2 AND camp_attachment_view_receipt_json IS NOT NULL AND camp_attachment_view_receipt_digest IS NOT NULL)))
 OR
 (context_manifest_version = 43 AND formatter_version = 43 AND run_facts_schema_version = 11 AND ((camp_attachment_view_receipt_version IS NULL AND camp_attachment_view_receipt_json IS NULL AND camp_attachment_view_receipt_digest IS NULL) OR (camp_attachment_view_receipt_version = 2 AND camp_attachment_view_receipt_json IS NOT NULL AND camp_attachment_view_receipt_digest IS NOT NULL)))
 OR
 (context_manifest_version = 40 AND formatter_version = 40 AND run_facts_schema_version = 11 AND ((camp_attachment_view_receipt_version IS NULL AND camp_attachment_view_receipt_json IS NULL AND camp_attachment_view_receipt_digest IS NULL) OR (camp_attachment_view_receipt_version = 2 AND camp_attachment_view_receipt_json IS NOT NULL AND camp_attachment_view_receipt_digest IS NOT NULL)))
 OR
 (context_manifest_version = 54 AND formatter_version = 54 AND run_facts_schema_version = 16 AND ((camp_attachment_view_receipt_version IS NULL AND camp_attachment_view_receipt_json IS NULL AND camp_attachment_view_receipt_digest IS NULL) OR (camp_attachment_view_receipt_version = 2 AND camp_attachment_view_receipt_json IS NOT NULL AND camp_attachment_view_receipt_digest IS NOT NULL)))
 OR
 (context_manifest_version = 52 AND formatter_version = 52 AND run_facts_schema_version = 16 AND ((camp_attachment_view_receipt_version IS NULL AND camp_attachment_view_receipt_json IS NULL AND camp_attachment_view_receipt_digest IS NULL) OR (camp_attachment_view_receipt_version = 2 AND camp_attachment_view_receipt_json IS NOT NULL AND camp_attachment_view_receipt_digest IS NOT NULL)))
 OR
 (context_manifest_version = 47 AND formatter_version = 47 AND run_facts_schema_version = 16 AND ((camp_attachment_view_receipt_version IS NULL AND camp_attachment_view_receipt_json IS NULL AND camp_attachment_view_receipt_digest IS NULL) OR (camp_attachment_view_receipt_version = 2 AND camp_attachment_view_receipt_json IS NOT NULL AND camp_attachment_view_receipt_digest IS NOT NULL)))
 OR
 (context_manifest_version = 44 AND formatter_version = 44 AND run_facts_schema_version = 13 AND ((camp_attachment_view_receipt_version IS NULL AND camp_attachment_view_receipt_json IS NULL AND camp_attachment_view_receipt_digest IS NULL) OR (camp_attachment_view_receipt_version = 2 AND camp_attachment_view_receipt_json IS NOT NULL AND camp_attachment_view_receipt_digest IS NOT NULL)))
 OR
 (context_manifest_version = 42 AND formatter_version = 42 AND run_facts_schema_version = 13 AND ((camp_attachment_view_receipt_version IS NULL AND camp_attachment_view_receipt_json IS NULL AND camp_attachment_view_receipt_digest IS NULL) OR (camp_attachment_view_receipt_version = 2 AND camp_attachment_view_receipt_json IS NOT NULL AND camp_attachment_view_receipt_digest IS NOT NULL)))
 OR
 (context_manifest_version = 41 AND formatter_version = 41 AND run_facts_schema_version = 12 AND ((camp_attachment_view_receipt_version IS NULL AND camp_attachment_view_receipt_json IS NULL AND camp_attachment_view_receipt_digest IS NULL) OR (camp_attachment_view_receipt_version = 2 AND camp_attachment_view_receipt_json IS NOT NULL AND camp_attachment_view_receipt_digest IS NOT NULL)))
 OR
 (context_manifest_version = 36 AND formatter_version = 36 AND run_facts_schema_version = 9 AND ((camp_attachment_view_receipt_version IS NULL AND camp_attachment_view_receipt_json IS NULL AND camp_attachment_view_receipt_digest IS NULL) OR (camp_attachment_view_receipt_version = 2 AND camp_attachment_view_receipt_json IS NOT NULL AND camp_attachment_view_receipt_digest IS NOT NULL)))
 OR
 (context_manifest_version = 34 AND formatter_version = 34 AND run_facts_schema_version = 9 AND ((camp_attachment_view_receipt_version IS NULL AND camp_attachment_view_receipt_json IS NULL AND camp_attachment_view_receipt_digest IS NULL) OR (camp_attachment_view_receipt_version = 2 AND camp_attachment_view_receipt_json IS NOT NULL AND camp_attachment_view_receipt_digest IS NOT NULL)))
 OR
 (context_manifest_version = 35 AND formatter_version = 35 AND run_facts_schema_version = 6 AND ((camp_attachment_view_receipt_version IS NULL AND camp_attachment_view_receipt_json IS NULL AND camp_attachment_view_receipt_digest IS NULL) OR (camp_attachment_view_receipt_version = 2 AND camp_attachment_view_receipt_json IS NOT NULL AND camp_attachment_view_receipt_digest IS NOT NULL)))
 OR
 (context_manifest_version = 33 AND formatter_version = 33 AND run_facts_schema_version = 9 AND ((camp_attachment_view_receipt_version IS NULL AND camp_attachment_view_receipt_json IS NULL AND camp_attachment_view_receipt_digest IS NULL) OR (camp_attachment_view_receipt_version = 2 AND camp_attachment_view_receipt_json IS NOT NULL AND camp_attachment_view_receipt_digest IS NOT NULL)))
 OR
 (context_manifest_version = 32 AND formatter_version = 32 AND run_facts_schema_version = 9 AND ((camp_attachment_view_receipt_version IS NULL AND camp_attachment_view_receipt_json IS NULL AND camp_attachment_view_receipt_digest IS NULL) OR (camp_attachment_view_receipt_version = 2 AND camp_attachment_view_receipt_json IS NOT NULL AND camp_attachment_view_receipt_digest IS NOT NULL)))
 OR
 (context_manifest_version = 31 AND formatter_version = 31 AND run_facts_schema_version = 8 AND ((camp_attachment_view_receipt_version IS NULL AND camp_attachment_view_receipt_json IS NULL AND camp_attachment_view_receipt_digest IS NULL) OR (camp_attachment_view_receipt_version = 2 AND camp_attachment_view_receipt_json IS NOT NULL AND camp_attachment_view_receipt_digest IS NOT NULL)))
 OR
 (context_manifest_version = 30 AND formatter_version = 30 AND run_facts_schema_version = 7 AND ((camp_attachment_view_receipt_version IS NULL AND camp_attachment_view_receipt_json IS NULL AND camp_attachment_view_receipt_digest IS NULL) OR (camp_attachment_view_receipt_version = 2 AND camp_attachment_view_receipt_json IS NOT NULL AND camp_attachment_view_receipt_digest IS NOT NULL)))
 OR
 (context_manifest_version = 29 AND formatter_version = 29 AND run_facts_schema_version = 7 AND ((camp_attachment_view_receipt_version IS NULL AND camp_attachment_view_receipt_json IS NULL AND camp_attachment_view_receipt_digest IS NULL) OR (camp_attachment_view_receipt_version = 2 AND camp_attachment_view_receipt_json IS NOT NULL AND camp_attachment_view_receipt_digest IS NOT NULL)))
 OR
 (context_manifest_version = 28 AND formatter_version = 28 AND run_facts_schema_version = 6 AND ((camp_attachment_view_receipt_version IS NULL AND camp_attachment_view_receipt_json IS NULL AND camp_attachment_view_receipt_digest IS NULL) OR (camp_attachment_view_receipt_version = 2 AND camp_attachment_view_receipt_json IS NOT NULL AND camp_attachment_view_receipt_digest IS NOT NULL)))
 OR
 (context_manifest_version = 27 AND formatter_version = 27 AND run_facts_schema_version = 5 AND ((camp_attachment_view_receipt_version IS NULL AND camp_attachment_view_receipt_json IS NULL AND camp_attachment_view_receipt_digest IS NULL) OR (camp_attachment_view_receipt_version = 2 AND camp_attachment_view_receipt_json IS NOT NULL AND camp_attachment_view_receipt_digest IS NOT NULL)))
 OR
 (context_manifest_version = 26 AND formatter_version = 26 AND run_facts_schema_version = 5 AND ((camp_attachment_view_receipt_version IS NULL AND camp_attachment_view_receipt_json IS NULL AND camp_attachment_view_receipt_digest IS NULL) OR (camp_attachment_view_receipt_version = 2 AND camp_attachment_view_receipt_json IS NOT NULL AND camp_attachment_view_receipt_digest IS NOT NULL)))
 OR
 (context_manifest_version = 25 AND formatter_version = 25 AND run_facts_schema_version = 4 AND ((camp_attachment_view_receipt_version IS NULL AND camp_attachment_view_receipt_json IS NULL AND camp_attachment_view_receipt_digest IS NULL) OR (camp_attachment_view_receipt_version = 2 AND camp_attachment_view_receipt_json IS NOT NULL AND camp_attachment_view_receipt_digest IS NOT NULL)))
 OR
 (context_manifest_version = 19
                         AND formatter_version = 20
                         AND run_facts_schema_version = 1
                         AND camp_attachment_view_receipt_version IS NULL
                         AND camp_attachment_view_receipt_json IS NULL
                         AND camp_attachment_view_receipt_digest IS NULL)
                        OR
                        (context_manifest_version = 20
                         AND formatter_version = 21
                         AND run_facts_schema_version = 2
                         AND camp_attachment_view_receipt_version = 1
                         AND camp_attachment_view_receipt_json IS NOT NULL
                         AND camp_attachment_view_receipt_digest IS NOT NULL)
                        OR
                        (context_manifest_version = 21
                         AND formatter_version = 21
                         AND run_facts_schema_version = 2
                         AND camp_attachment_view_receipt_version = 2
                         AND camp_attachment_view_receipt_json IS NOT NULL
                         AND camp_attachment_view_receipt_digest IS NOT NULL)
                        OR
                        (context_manifest_version IN (22, 23)
                         AND formatter_version = context_manifest_version
                         AND run_facts_schema_version = 2
                         AND camp_attachment_view_receipt_version = 2
                         AND camp_attachment_view_receipt_json IS NOT NULL
                         AND camp_attachment_view_receipt_digest IS NOT NULL)
                    ),
                    CHECK(
                        previous_accepted_public_boundary_sequence
                            <= camp_message_boundary_sequence
                    ),
                    CHECK(
                        (omitted_message_count IS NULL
                         AND omitted_message_sequence_start IS NULL
                         AND omitted_message_sequence_end IS NULL)
                        OR
                        (omitted_message_count IS NOT NULL
                         AND omitted_message_sequence_start IS NOT NULL
                         AND omitted_message_sequence_end IS NOT NULL)
                    )
                );

CREATE TABLE "agent_run_input" (
                    agent_run_id TEXT NOT NULL REFERENCES agent_run(id) ON DELETE CASCADE,
                    ordinal INTEGER NOT NULL CHECK(ordinal >= 0),
                    delivery_id TEXT NOT NULL
                        REFERENCES camp_message_delivery(id),
                    message_id TEXT NOT NULL REFERENCES camp_message(id),
                    message_sequence INTEGER NOT NULL CHECK(message_sequence >= 1),
                    message_content_digest TEXT NOT NULL, context_manifest_version INTEGER
                    CHECK(context_manifest_version IN (26, 27, 28, 29, 30, 31, 32, 33, 34, 36, 37, 38, 39, 40, 43, 45, 48, 49, 50, 51, 53)), default_recipient_display_name TEXT, message_content_revision INTEGER NOT NULL DEFAULT 1 CHECK(message_content_revision>0), input_snapshot_json TEXT, uses_published_body INTEGER NOT NULL DEFAULT 0 CHECK(uses_published_body IN (0,1)),
                    PRIMARY KEY(agent_run_id, ordinal),
                    UNIQUE(agent_run_id, message_id),
                    UNIQUE(agent_run_id, message_sequence)
                );

CREATE VIRTUAL TABLE memory_fts USING fts5(
                    memory_id UNINDEXED,
                    revision_id UNINDEXED,
                    retrieval_keys,
                    body,
                    tokenize='trigram'
                );


-- Indexes

CREATE UNIQUE INDEX conversation_message_camp_source_unique
                ON conversation_message(conversation_id, source_camp_message_id)
                WHERE source_camp_message_id IS NOT NULL;
CREATE UNIQUE INDEX conversation_message_inbox_source_unique
                ON conversation_message(source_inbox_message_id)
                WHERE source_inbox_message_id IS NOT NULL;
CREATE INDEX action_execution_dispatch_idx
                ON action_execution(status, policy_decision, next_dispatch_at, execute_before);
CREATE INDEX action_execution_reconcile_idx
                ON action_execution(status, unknown_disposition, next_reconcile_at);
CREATE INDEX runtime_delivery_pending_idx
                ON runtime_delivery_checkpoint(status, available_at, lease_expires_at);
CREATE INDEX approval_task_idx
                    ON approval(task_id, requested_at DESC)
                    WHERE task_id IS NOT NULL;
CREATE INDEX approval_pending_action_idx
                    ON approval(status, decision_expires_at)
                    WHERE action_id IS NOT NULL AND status = 'pending';
CREATE INDEX migration_diagnostic_version_idx
                    ON migration_diagnostic(migration_version, id);
CREATE INDEX camp_message_reference_value_idx
                    ON camp_message_reference(kind, value, camp_message_id);
CREATE INDEX camp_message_mention_agent_idx
                    ON camp_message_mention(agent_id, camp_message_id);
CREATE UNIQUE INDEX agent_run_execution_evidence_source_idx
                ON agent_run_execution_evidence(agent_run_id, source_event_key)
                WHERE source_event_key IS NOT NULL;
CREATE INDEX agent_run_execution_evidence_blob_idx
                ON agent_run_execution_evidence(content_blob_id)
                WHERE content_blob_id IS NOT NULL;
CREATE INDEX adapter_probe_attempt_installation_idx
                    ON adapter_probe_attempt(installation_id, attempted_at DESC, id DESC);
CREATE INDEX adapter_relocation_audit_installation_idx
                    ON adapter_relocation_audit(installation_id, created_at DESC, id DESC);
CREATE INDEX pending_execution_intent_status_idx
                ON pending_execution_intent(status, created_at, id);
CREATE INDEX runtime_resolution_job_status_idx
                ON runtime_resolution_job(status, retry_after, created_at);
CREATE INDEX camp_directory_project_idx
                    ON camp(project_path)
                    WHERE project_binding_kind = 'directory';
CREATE INDEX message_attachment_camp_message_idx
                    ON message_attachment(camp_message_id, position)
                    WHERE camp_message_id IS NOT NULL;
CREATE INDEX message_attachment_conversation_message_idx
                    ON message_attachment(conversation_message_id, position)
                    WHERE conversation_message_id IS NOT NULL;
CREATE INDEX skill_revision_skill_installed_idx
                    ON skill_revision(skill_id, revision DESC);
CREATE INDEX canonical_runtime_activity_lookup_idx
                ON canonical_runtime_activity(agent_run_id, execution_epoch, last_evidence_sequence);
CREATE INDEX message_delivery_attempt_delivery_idx
                ON message_delivery_attempt(delivery_id, ordinal);
CREATE INDEX camp_activation_state_idx
                ON camp(activation_state, updated_at, id);
CREATE INDEX context_manifest_history_camp_lookup_idx
                    ON context_manifest_history_camp(camp_id, context_manifest_id);
CREATE INDEX memory_scope_lifecycle_idx
                    ON memory(
                        scope_kind, companion_agent_id,
                        relationship_agent_low_id, relationship_agent_high_id,
                        lifecycle_status, id
                    );
CREATE INDEX memory_review_due_idx
                    ON memory(review_after, id)
                    WHERE lifecycle_status = 'active' AND review_after IS NOT NULL;
CREATE INDEX memory_origin_scope_idx
                    ON memory(creation_origin, scope_kind, lifecycle_status, id);
CREATE INDEX memory_revision_memory_created_idx
                    ON memory_revision(memory_id, created_at DESC, id);
CREATE INDEX memory_revision_source_run_idx
                    ON memory_revision(source_agent_run_id, created_at, id)
                    WHERE source_agent_run_id IS NOT NULL;
CREATE INDEX hearth_review_item_pending_digest_idx
                    ON hearth_review_item(pending_key_digest)
                    WHERE status = 'pending';
CREATE INDEX hearth_review_item_status_time_idx
                    ON hearth_review_item(status, created_at, id);
CREATE INDEX hearth_review_item_source_run_idx
                    ON hearth_review_item(source_agent_run_id, created_at, id);
CREATE INDEX hearth_review_item_target_idx
                    ON hearth_review_item(target_memory_id, status, created_at, id);
CREATE INDEX hearth_review_item_accepted_memory_idx
                    ON hearth_review_item(accepted_memory_id, status, created_at, id);
CREATE INDEX memory_supersession_successor_idx
                    ON memory_supersession(successor_memory_id, predecessor_memory_id);
CREATE INDEX memory_access_evidence_binding_memory_idx
                ON memory_access_evidence(
                    native_binding_id, native_binding_generation, memory_id, created_at
                );
CREATE INDEX gather_record_turn_status_idx
                    ON gather_record(camp_turn_id, status, created_at);
CREATE INDEX gather_record_initiator_status_idx
                    ON gather_record(camp_id, initiator_agent_id, status, created_at);
CREATE INDEX gather_item_gather_status_idx
                    ON gather_item(gather_id, status, recipient_agent_id);
CREATE INDEX gather_item_target_run_idx
                    ON gather_item(target_agent_run_id, active_retry_generation)
                    WHERE target_agent_run_id IS NOT NULL;
CREATE INDEX runtime_usage_run_summary_range_idx
                ON runtime_usage_run_summary(
                    collection_epoch, enrolled_at, runtime_kind,
                    provider_key, model_key
                );
CREATE INDEX runtime_usage_run_summary_retention_idx
                ON runtime_usage_run_summary(finalized_at, last_observed_at);
CREATE UNIQUE INDEX runtime_usage_hourly_identity_idx
                ON runtime_usage_hourly(
                    collection_epoch, bucket_start_at, runtime_kind,
                    COALESCE(provider_key, ''), COALESCE(model_key, '')
                );
CREATE INDEX runtime_usage_hourly_range_idx
                ON runtime_usage_hourly(
                    collection_epoch, bucket_start_at, runtime_kind
                );
CREATE INDEX runtime_cost_reconciliation_range_idx
                ON runtime_cost_reconciliation_bucket(
                    collection_epoch, bucket_end_at, provider_key, currency
                );
CREATE INDEX runtime_usage_checkpoint_expiry_idx
                ON runtime_usage_checkpoint(expires_at);
CREATE INDEX skill_projection_run_registration_root_idx
                ON skill_projection_run_registration(root_identity, registered_at);
CREATE INDEX camp_attachment_view_entry_attachment_idx
                    ON camp_attachment_view_entry(attachment_id, camp_id);
CREATE UNIQUE INDEX camp_attachment_view_publish_command_unique
                    ON camp_attachment_view_operation(command_id)
                    WHERE kind = 'publish';
CREATE UNIQUE INDEX camp_attachment_view_cleanup_command_unique
                    ON camp_attachment_view_operation(command_id)
                    WHERE kind = 'camp_delete_cleanup';
CREATE INDEX camp_attachment_view_operation_recovery_idx
                    ON camp_attachment_view_operation(status, created_at, id)
                    WHERE status NOT IN ('completed','rolled_back');
CREATE UNIQUE INDEX camp_attachment_publication_revision_unique
                    ON camp_attachment_view_operation(camp_id, semantic_revision)
                    WHERE semantic_revision IS NOT NULL;
CREATE INDEX camp_attachment_publication_writer_intent_idx
                    ON camp_attachment_view_operation(camp_id, semantic_revision, created_at, id)
                    WHERE resolution_state = 'unresolved';
CREATE INDEX message_attachment_runtime_projection_idx
                    ON message_attachment(camp_id, runtime_projection_state, created_at, id);
CREATE INDEX native_session_compaction_observation_revision_idx
                    ON native_session_compaction_observation(
                        native_binding_id, native_binding_generation,
                        requested_revision
                    );
CREATE INDEX camp_membership_reconciliation_camp_idx
                ON camp_membership_reconciliation(camp_id, status, created_at, id);
CREATE INDEX camp_membership_reconciliation_run_agent_idx
                ON camp_membership_reconciliation_run(agent_run_id, settled_at);
CREATE INDEX managed_attachment_camp_revision_idx
                ON managed_attachment(camp_id, available_revision, id);
CREATE INDEX managed_attachment_gc_idx
                ON managed_attachment(state, camp_id, id)
                WHERE state = 'pending_delete';
CREATE INDEX camp_message_attachment_ref_attachment_idx
                ON camp_message_attachment_ref(camp_id, attachment_id, camp_message_id);
CREATE INDEX managed_attachment_ingest_recovery_idx
                ON managed_attachment_ingest_intent(state, cleanup_state, created_at);
CREATE INDEX planned_shutdown_cycle_pending_idx
            ON planned_shutdown_cycle(requested_at, core_generation)
            WHERE settled_at IS NULL;
CREATE INDEX agent_run_file_change_projection_completed_idx
                ON agent_run_file_change_projection(completed_at, agent_run_id, execution_epoch);
CREATE UNIQUE INDEX camp_message_camp_identity_unique
                ON camp_message(camp_id, id);
CREATE INDEX camp_message_navigation_activity_idx
                    ON camp_message(camp_id, author_type, created_at);
CREATE UNIQUE INDEX camp_message_source_operation_unique
                ON camp_message(source_operation_id)
                WHERE source_operation_id IS NOT NULL;
CREATE INDEX external_principal_app_identity_lookup_idx
                    ON external_principal_app_identity(provider, app_id, principal_id, identity_kind);
CREATE INDEX channel_conversation_last_seen_idx
                    ON channel_conversation(last_seen_at DESC, id);
CREATE UNIQUE INDEX feishu_account_single_connected_idx
                    ON feishu_account(status) WHERE status = 'connected';
CREATE INDEX feishu_member_bot_status_idx
                    ON feishu_member_bot(status, updated_at DESC, agent_id);
CREATE INDEX external_group_bot_roster_status_idx
                    ON external_group_bot_roster(
                        provider, tenant_key, chat_id, status, agent_id
                    );
CREATE INDEX channel_inbound_aggregate_collecting_idx
                    ON channel_inbound_aggregate(status, deadline_at, id);
CREATE INDEX feishu_member_bot_publication_intent_agent_idx
                ON feishu_member_bot_publication_intent(agent_id, created_at DESC, id);
CREATE UNIQUE INDEX feishu_member_bot_publication_intent_active_agent_idx
                ON feishu_member_bot_publication_intent(agent_id)
                WHERE state NOT IN ('completed', 'failed_recoverable');
CREATE INDEX project_catalog_item_status_idx
                    ON project_catalog_item(status, last_opened_at DESC, id);
CREATE INDEX feishu_owner_app_identity_app_idx
                    ON feishu_owner_app_identity(app_id, account_id);
CREATE UNIQUE INDEX channel_conversation_binding_active_idx
                    ON channel_conversation_binding(channel_conversation_id)
                    WHERE status = 'active';
CREATE UNIQUE INDEX channel_conversation_binding_generation_idx
                    ON channel_conversation_binding(channel_conversation_id, generation);
CREATE INDEX channel_conversation_binding_project_idx
                    ON channel_conversation_binding(project_id, updated_at DESC, id);
CREATE UNIQUE INDEX channel_turn_request_active_binding_idx
                    ON channel_turn_request(binding_id) WHERE status = 'admitted';
CREATE INDEX channel_turn_request_queue_idx
                    ON channel_turn_request(binding_id, status, queue_position, created_at, id);
CREATE INDEX pending_camp_message_fifo_idx
                    ON pending_camp_message(pending_binding_id, queue_position, created_at, aggregate_id);
CREATE INDEX dingtalk_member_bot_status_idx
                ON dingtalk_member_bot(status, updated_at DESC, agent_id);
CREATE INDEX dingtalk_publication_intent_state_idx
                ON dingtalk_member_bot_publication_intent(state, updated_at DESC, id);
CREATE INDEX pending_camp_input_queue_idx
                ON pending_camp_input(camp_id, enqueue_sequence)
                WHERE state IN ('queued', 'needs_repair');
CREATE UNIQUE INDEX pending_camp_binding_open_conversation_idx
                    ON pending_camp_binding(channel_conversation_id)
                    WHERE status IN ('pending', 'resolving');
CREATE INDEX pending_camp_binding_status_idx
                    ON pending_camp_binding(status, expires_at, created_at, id);
CREATE INDEX agent_run_image_run_idx ON agent_run_image(agent_run_id, execution_epoch, ordinal);
CREATE INDEX agent_run_image_blob_idx ON agent_run_image(content_blob_id)
                WHERE content_blob_id IS NOT NULL;
CREATE INDEX pi_managed_input_receipt_run_idx
                ON pi_managed_input_receipt(agent_run_id, execution_epoch);
CREATE UNIQUE INDEX conversation_native_binding_id_unique
                ON conversation(native_binding_id)
                WHERE native_binding_id IS NOT NULL;
CREATE UNIQUE INDEX conversation_native_binding_unique
                ON conversation(native_adapter_installation_id, native_session_id)
                WHERE native_adapter_installation_id IS NOT NULL
                  AND native_session_id IS NOT NULL;
CREATE UNIQUE INDEX conversation_camp_member_unique
            ON conversation(camp_id, agent_id)
            WHERE kind = 'camp_member';
CREATE UNIQUE INDEX conversation_active_single_chat_unique
            ON conversation(camp_id, agent_id)
            WHERE kind = 'single_chat' AND ended_at IS NULL;
CREATE INDEX camp_turn_execution_budget_deadline_idx
                ON camp_turn(execution_budget_deadline_at, id)
                WHERE status IN ('running', 'waiting')
                  AND execution_budget_exhausted_at IS NULL;
CREATE INDEX automation_due_idx
                ON automation(enabled, next_run_at, id)
                WHERE enabled = 1 AND next_run_at IS NOT NULL;
CREATE UNIQUE INDEX camp_turn_automation_run_unique
                ON camp_turn(automation_run_id)
                WHERE automation_run_id IS NOT NULL;
CREATE UNIQUE INDEX dingtalk_account_single_connected_idx
                ON dingtalk_account(status) WHERE status = 'connected';
CREATE INDEX camp_composer_draft_expiry_idx
                    ON camp_composer_draft(expires_at);
CREATE INDEX prepared_attachment_camp_idx
                    ON prepared_attachment(camp_id, ordinal);
CREATE INDEX mission_updated_idx ON mission(updated_at DESC, id DESC);
CREATE INDEX mission_activity_lookup ON mission_activity(mission_id,id DESC);
CREATE INDEX mission_workspace_cleanup ON mission_workspace(state,updated_at);
CREATE INDEX channel_execution_console_conversation_idx
                    ON channel_execution_console(
                        channel_conversation_id, state, created_at, agent_run_id
                    );
CREATE INDEX channel_execution_console_request_idx
                    ON channel_execution_console(request_id, state, agent_run_id);
CREATE UNIQUE INDEX automation_run_active_idx
                ON automation_run(automation_id)
                WHERE status IN ('running', 'cancelling');
CREATE INDEX automation_run_history_idx
                ON automation_run(automation_id, created_at DESC, id DESC);
CREATE UNIQUE INDEX automation_run_occurrence_unique
                ON automation_run(automation_id, scheduled_for);
CREATE INDEX agent_run_a2a_parent_idx
                    ON agent_run(a2a_parent_agent_run_id)
                    WHERE a2a_parent_agent_run_id IS NOT NULL;
CREATE INDEX agent_run_a2a_turn_idx
                    ON agent_run(camp_turn_id, invocation_kind, created_at);
CREATE UNIQUE INDEX agent_run_active_batch_lane_idx
                    ON agent_run(camp_id, conversation_id)
                    WHERE invocation_kind = 'batch'
                      AND status IN ('queued', 'running', 'waiting');
CREATE UNIQUE INDEX agent_run_active_conversation_unique
                ON agent_run(conversation_id)
                WHERE status IN ('running', 'waiting');
CREATE UNIQUE INDEX agent_run_active_single_chat_conversation_unique
            ON agent_run(conversation_id)
            WHERE invocation_kind = 'single_chat'
              AND status IN ('queued', 'running', 'waiting');
CREATE UNIQUE INDEX agent_run_final_camp_message_unique
                    ON agent_run(final_camp_message_id)
                    WHERE final_camp_message_id IS NOT NULL;
CREATE UNIQUE INDEX agent_run_final_conversation_message_unique
                    ON agent_run(final_conversation_message_id)
                    WHERE final_conversation_message_id IS NOT NULL;
CREATE INDEX agent_run_pending_cleanup_idx ON agent_run(cancel_requested_at, id)
               WHERE cancel_requested_at IS NOT NULL AND cancel_acknowledged_at IS NULL;
CREATE UNIQUE INDEX agent_run_predecessor_unique
                    ON agent_run(predecessor_agent_run_id)
                    WHERE predecessor_agent_run_id IS NOT NULL;
CREATE INDEX agent_run_scheduler_idx
                    ON agent_run(status, input_ready_at, created_at);
CREATE UNIQUE INDEX agent_run_trigger_delivery_generation_unique
                    ON agent_run(trigger_message_delivery_id, trigger_delivery_generation)
                    WHERE trigger_message_delivery_id IS NOT NULL;
CREATE INDEX task_camp_assignee_status_idx
                    ON task(camp_id, assignee_agent_id, status, created_at DESC, id DESC);
CREATE INDEX task_camp_status_created_idx
                    ON task(camp_id, status, created_at DESC, id DESC);
CREATE UNIQUE INDEX agent_run_execution_evidence_operation_unique
                ON agent_run_execution_evidence(operation_id)
                WHERE operation_id IS NOT NULL;
CREATE UNIQUE INDEX agent_run_execution_evidence_change_unique
                ON agent_run_execution_evidence(agent_run_id, change_sequence)
                WHERE change_sequence IS NOT NULL;
CREATE INDEX agent_run_execution_evidence_change_idx
                ON agent_run_execution_evidence(agent_run_id, change_sequence);
CREATE INDEX agent_run_execution_evidence_input_blob_idx
                ON agent_run_execution_evidence(input_blob_id)
                WHERE input_blob_id IS NOT NULL;
CREATE INDEX agent_run_execution_evidence_result_blob_idx
                ON agent_run_execution_evidence(result_blob_id)
                WHERE result_blob_id IS NOT NULL;
CREATE UNIQUE INDEX camp_deletion_operation_unique
                ON camp(deletion_operation_id)
                WHERE deletion_operation_id IS NOT NULL;
CREATE INDEX camp_deletion_due_idx
                ON camp(deletion_attention_required, deletion_next_attempt_at,
                        deletion_requested_at, id)
                WHERE deletion_operation_id IS NOT NULL;
CREATE INDEX camp_attachment_cleanup_due_idx
                ON camp_attachment_view_operation(
                    deletion_attention_required, deletion_next_attempt_at, created_at, id
                )
                WHERE kind = 'camp_delete_cleanup'
                  AND status NOT IN ('completed', 'rolled_back');
CREATE INDEX agent_run_camp_delete_idx
                ON agent_run(camp_id, id)
                WHERE camp_id IS NOT NULL;
CREATE INDEX message_delivery_camp_turn_idx
                    ON message_delivery(camp_turn_id, status, created_at);
CREATE INDEX message_delivery_gather_capture_source_idx
                    ON message_delivery(
                        gather_dispatch_delivery_id, source_agent_run_id,
                        status, created_at
                    )
                    WHERE dispatch_disposition = 'gather_captured';
CREATE INDEX message_delivery_gather_idx
                    ON message_delivery(gather_id, delivery_kind, status, created_at)
                    WHERE gather_id IS NOT NULL;
CREATE INDEX message_delivery_message_idx
                    ON message_delivery(message_id, recipient_canonical_position);
CREATE INDEX message_delivery_projection_gate_idx
                    ON message_delivery(projection_operation_id, recipient_agent_id, queue_sequence)
                    WHERE dispatch_phase = 'projection_blocked';
CREATE INDEX message_delivery_recipient_pending_idx
                    ON message_delivery(camp_id, recipient_agent_id, queue_sequence)
                    WHERE status = 'pending';
CREATE INDEX message_delivery_wait_condition_idx
                    ON message_delivery(recipient_agent_id, wait_condition, queue_sequence)
                    WHERE status = 'pending' AND wait_condition IS NOT NULL;
CREATE INDEX member_toolbox_skill_name_idx ON member_toolbox_skill(skill_name, agent_id);
CREATE INDEX notification_episode_camp_idx
                ON notification_episode(camp_id, kind, approval_generation DESC);
CREATE INDEX notification_episode_inbox_idx
                ON notification_episode(recipient_user_id, sort_at DESC, id DESC);
CREATE INDEX notification_round_camp ON notification_round(camp_id);
CREATE INDEX notification_message_source_run ON camp_message(source_agent_run_id);
CREATE UNIQUE INDEX lark_account_single_connected_idx
                    ON lark_account(status) WHERE status = 'connected';
CREATE INDEX lark_member_bot_status_idx
                    ON lark_member_bot(status, updated_at DESC, agent_id);
CREATE INDEX lark_member_bot_publication_intent_agent_idx
                ON lark_member_bot_publication_intent(agent_id, created_at DESC, id);
CREATE UNIQUE INDEX lark_member_bot_publication_intent_active_agent_idx
                ON lark_member_bot_publication_intent(agent_id)
                WHERE state NOT IN ('completed', 'failed_recoverable');
CREATE INDEX lark_owner_app_identity_app_idx
                    ON lark_owner_app_identity(app_id, account_id);
CREATE INDEX channel_credentials_provider_idx
                ON channel_credentials(provider);
CREATE INDEX channel_credentials_remote_app_idx
                ON channel_credentials(provider, remote_app_id);
CREATE INDEX automation_notification_claim_idx
                ON automation_notification_delivery(provider, status, available_at, created_at, id)
                WHERE status IN ('pending', 'attempting');
CREATE INDEX camp_navigation_window_idx ON camp (
    CASE WHEN project_binding_kind = 'directory' THEN 'directory:' || project_path ELSE 'quick-chat' END,
    COALESCE(navigation_activity_at, created_at) DESC,
    navigation_activity_sequence DESC, id
) WHERE deletion_operation_id IS NULL;
CREATE INDEX agent_run_navigation_active_idx ON agent_run(camp_id)
    WHERE status IN ('queued', 'running', 'waiting');
CREATE INDEX agent_run_navigation_legacy_active_idx ON agent_run(camp_turn_id)
    WHERE camp_id IS NULL AND status IN ('queued', 'running', 'waiting');
CREATE INDEX member_creation_camp_idx ON member_creation(camp_id, created_at, creation_id);
CREATE INDEX camp_message_direct_reply_idx ON camp_message(camp_id, reply_to_camp_message_id, sequence, id) WHERE reply_to_camp_message_id IS NOT NULL;
CREATE UNIQUE INDEX event_command_result_unique
                ON event_log(command_id)
                WHERE command_id IS NOT NULL;
CREATE UNIQUE INDEX event_global_sequence_unique
                ON event_log(global_sequence)
                WHERE global_sequence IS NOT NULL;
CREATE INDEX event_log_accepted_send_run_epoch ON event_log(source_agent_run_id, execution_epoch)
                 WHERE event_type='command.result' AND command_type='thread.message.send'
                   AND result_status='accepted' AND result_code='camp_message.send_accepted';

CREATE INDEX event_log_camp_global_sequence_idx
                    ON event_log(camp_id, global_sequence)
                    WHERE camp_id IS NOT NULL AND global_sequence IS NOT NULL;
CREATE INDEX event_log_entity_sequence_idx
                ON event_log(entity_type, entity_id, event_type, global_sequence)
                WHERE entity_type IS NOT NULL
                  AND entity_id IS NOT NULL
                  AND global_sequence IS NOT NULL;
CREATE INDEX event_task_idx
                ON event_log(task_id, sequence)
                WHERE task_id IS NOT NULL;
CREATE UNIQUE INDEX event_task_sequence_unique
                ON event_log(task_id, sequence)
                WHERE task_id IS NOT NULL AND sequence IS NOT NULL;
CREATE INDEX managed_blob_gc_candidate_idx
                ON managed_blob(gc_candidate_at, id)
                WHERE gc_candidate_at IS NOT NULL;
CREATE INDEX camp_history_uninitialized_idx ON camp(id)
    WHERE history_activity_initialized=0 AND deletion_operation_id IS NULL;
CREATE INDEX camp_history_directory_idx ON camp(julianday(COALESCE(history_activity_at,created_at)) DESC,id)
    WHERE deletion_operation_id IS NULL;
CREATE INDEX camp_message_history_activity_idx ON camp_message(camp_id,julianday(created_at) DESC,id,created_at)
    WHERE tombstoned_at IS NULL AND recall_state <> 'withdrawn';
CREATE UNIQUE INDEX runtime_input_delivery_pi_binding_unique
                    ON runtime_input_delivery(
                        id, agent_run_id, execution_epoch,
                        native_binding_id, native_binding_generation
                    );
CREATE INDEX runtime_input_prepared_idx ON runtime_input_delivery(agent_run_id)
               WHERE status = 'prepared';
CREATE INDEX runtime_input_reconcile_idx
                    ON runtime_input_delivery(status, updated_at)
                    WHERE status = 'delivery_unknown';
CREATE UNIQUE INDEX runtime_input_initial_native_identity ON runtime_input_delivery(native_binding_id,native_input_id) WHERE native_input_id IS NOT NULL AND input_kind='start';
CREATE INDEX notification_occurrence_change_idx
                ON notification_occurrence(recipient_user_id, admitted_change_sequence);
CREATE INDEX notification_occurrence_episode_idx
                ON notification_occurrence(
                    episode_id, admitted_attention_revision, occurred_at, id
                );
CREATE INDEX notification_occurrence_source_idx
                ON notification_occurrence(source_type, source_id, source_revision);
CREATE INDEX notification_change_journal_episode_idx
                ON notification_change_journal(episode_id, change_sequence DESC);
CREATE INDEX notification_interruption_thread_idx
            ON notification_occurrence(recipient_user_id,camp_id,admitted_change_sequence)
            WHERE interruption_kind IS NOT NULL;
CREATE INDEX native_session_bootstrap_binding_idx ON native_session_bootstrap_evidence(native_binding_id,native_binding_generation);
CREATE INDEX native_session_bootstrap_conversation_idx
                    ON native_session_bootstrap_evidence(
                        conversation_id, native_binding_generation DESC
                    );
CREATE INDEX channel_delivery_binding_idx
                    ON channel_delivery(
                        channel_binding_id, status, delivery_kind,
                        source_camp_message_id, attachment_ordinal
                    )
                    WHERE channel_binding_id IS NOT NULL;
CREATE INDEX channel_delivery_claim_idx
                ON channel_delivery(status, available_at, priority, created_at, id);
CREATE INDEX channel_delivery_console_idx
                ON channel_delivery(console_id, status, delivery_kind, id)
                WHERE console_id IS NOT NULL;
CREATE INDEX channel_delivery_pending_binding_idx
                ON channel_delivery(pending_binding_id, status, delivery_kind, id)
                WHERE pending_binding_id IS NOT NULL;
CREATE INDEX channel_delivery_request_idx
                ON channel_delivery(request_id, status, delivery_kind, priority, id)
                WHERE request_id IS NOT NULL;
CREATE UNIQUE INDEX adapter_installation_custom_path_unique
                    ON adapter_installation(adapter_kind, executable_path, auth_scope)
                    WHERE installation_class = 'custom';
CREATE INDEX adapter_installation_kind_idx
                    ON adapter_installation(
                        adapter_kind, installation_class, enabled, created_at
                    );
CREATE UNIQUE INDEX adapter_installation_managed_default_unique
                    ON adapter_installation(adapter_kind, auth_scope)
                    WHERE installation_class = 'managed_default';
CREATE UNIQUE INDEX agent_profile_handle_unique
                    ON agent_profile(handle) WHERE handle IS NOT NULL;
CREATE INDEX agent_profile_member_order_idx
                    ON agent_profile(profile_status, member_order, id);
CREATE INDEX agent_profile_status_order_idx
                    ON agent_profile(profile_status, member_order, id);
CREATE INDEX bootstrap_redelivery_pending_idx
                    ON bootstrap_redelivery_requirement(
                        adapter_kind, requested_revision, acknowledged_revision
                    )
                    WHERE requested_revision > acknowledged_revision;
CREATE UNIQUE INDEX native_session_compaction_observer_active_idx
                    ON native_session_compaction_observer_lease(
                        conversation_id, native_binding_id,
                        native_binding_generation
                    )
                    WHERE status = 'active';
CREATE INDEX native_session_compaction_observer_host_idx
                    ON native_session_compaction_observer_lease(
                        adapter_kind, host_instance_id, relay_process_id, status
                    );
CREATE INDEX skill_group_assignment_skill_idx
                    ON skill_group_assignment(skill_id, group_key);
CREATE INDEX skill_projection_issue_idx
                    ON skill_projection_observation(state, last_observed_at DESC);
CREATE UNIQUE INDEX skill_projection_operation_unique
                    ON skill_projection_observation(operation_id)
                    WHERE operation_id IS NOT NULL;
CREATE INDEX camp_message_delivery_run_idx
                    ON camp_message_delivery(claimed_agent_run_id, queue_sequence)
                    WHERE claimed_agent_run_id IS NOT NULL;
CREATE INDEX camp_message_delivery_waiting_idx
                    ON camp_message_delivery(camp_id, recipient_agent_id, queue_sequence)
                    WHERE status = 'waiting';
CREATE INDEX notification_delivery_run ON camp_message_delivery(claimed_agent_run_id,status);
CREATE UNIQUE INDEX ordinary_waiting_message_target
    ON camp_message_delivery(message_id,recipient_agent_id)
    WHERE source_kind='message' AND status='waiting';
CREATE INDEX camp_message_delivery_message_idx ON camp_message_delivery(message_id,recipient_agent_id);
CREATE INDEX camp_archive_list_idx ON camp(id)
WHERE archived_at IS NOT NULL AND deletion_operation_id IS NULL;
CREATE INDEX single_chat_pending_input_queue_idx
                    ON single_chat_pending_input(conversation_id, enqueue_sequence)
                    WHERE state IN ('queued', 'needs_repair');
CREATE UNIQUE INDEX thread_pending_input_sequence ON single_chat_pending_input(thread_id,enqueue_sequence)
                WHERE thread_id IS NOT NULL;
CREATE INDEX camp_message_run_reply_sequence
                ON camp_message(camp_id,source_agent_run_id,sequence DESC)
                WHERE author_type='agent' AND tombstoned_at IS NULL AND source_agent_run_id IS NOT NULL;
CREATE INDEX automation_notification_pending_at ON automation_notification_delivery(available_at) WHERE status='pending';
CREATE INDEX context_manifest_blob_idx
                    ON context_manifest(rendered_payload_blob_id);
CREATE INDEX context_manifest_bootstrap_idx
                    ON context_manifest(bootstrap_evidence_id);
CREATE UNIQUE INDEX context_manifest_initial_run ON context_manifest(agent_run_id) WHERE source_delivery_id IS NULL;
CREATE UNIQUE INDEX context_manifest_source_delivery ON context_manifest(source_delivery_id) WHERE source_delivery_id IS NOT NULL;
CREATE INDEX agent_run_input_delivery_idx ON agent_run_input(delivery_id);
CREATE INDEX agent_run_input_message_idx
                    ON agent_run_input(message_id, agent_run_id);
CREATE INDEX notification_input_message ON agent_run_input(message_id,agent_run_id);

-- Views

CREATE VIEW channel_member_bot_directory AS
            SELECT 'feishu' AS provider, agent_id, account_id, app_id,
                   app_id AS remote_app_id, NULL AS robot_code,
                   bot_display_name, credential_ref, status, failure_code,
                   version, 'open_id' AS owner_identity_kind
            FROM feishu_member_bot
            UNION ALL
            SELECT 'dingtalk' AS provider, agent_id, account_id, app_key AS app_id,
                   unified_app_id AS remote_app_id, robot_code,
                   bot_display_name, credential_ref, status, failure_code,
                   version, 'user_id' AS owner_identity_kind
            FROM dingtalk_member_bot
UNION ALL
SELECT 'lark' AS provider, agent_id, account_id, app_id,
                   app_id AS remote_app_id, NULL AS robot_code,
                   bot_display_name, credential_ref, status, failure_code,
                   version, 'open_id' AS owner_identity_kind
            FROM lark_member_bot;

CREATE VIEW channel_owner_app_identity_directory AS
            SELECT 'feishu' AS provider, app_id, account_id,
                   'open_id' AS identity_kind, open_id_digest AS identity_digest,
                   version, updated_at
            FROM feishu_owner_app_identity
            UNION ALL
            SELECT 'dingtalk' AS provider, app_key AS app_id, account_id,
                   'user_id' AS identity_kind, user_id_digest AS identity_digest,
                   version, updated_at
            FROM dingtalk_owner_app_identity
UNION ALL
SELECT 'lark' AS provider, app_id, account_id,
                   'open_id' AS identity_kind, open_id_digest AS identity_digest,
                   version, updated_at
            FROM lark_owner_app_identity;

CREATE VIEW execution_activity AS
        SELECT agent_run_id, execution_epoch, operation_id, classifier_version,
            activity_domain, semantic_kind, tool_name, presentation_hint, diff_projection_json,
            phase, outcome, credibility, coverage_level, source_authority, source_evidence_ids_json,
            first_evidence_sequence, last_evidence_sequence, revision, created_at, updated_at,
            started_at, terminal_at FROM canonical_runtime_activity
        UNION ALL
        SELECT agent_run_id, execution_epoch, operation_id,
            json_extract(activity_meta_json,'$.classifierVersion'),
            json_extract(activity_meta_json,'$.activityDomain'),
            json_extract(activity_meta_json,'$.semanticKind'),
            json_extract(activity_meta_json,'$.toolName'),
            json_extract(activity_meta_json,'$.presentationHint'),
            json_extract(activity_meta_json,'$.diffProjection'),
            json_extract(activity_meta_json,'$.phase'),
            json_extract(activity_meta_json,'$.outcome'),
            json_extract(activity_meta_json,'$.credibility'),
            json_extract(activity_meta_json,'$.coverageLevel'),
            json_extract(activity_meta_json,'$.sourceAuthority'),
            json_array(id), sequence, sequence, revision, occurred_at, COALESCE(updated_at,occurred_at),
            activity_started_at, activity_terminal_at
        FROM agent_run_execution_evidence WHERE storage_version IN (3,4) AND activity_meta_json IS NOT NULL;


-- Triggers

CREATE TRIGGER adapter_installation_fast_binding_update
            AFTER UPDATE OF adapter_kind, executable_path, auth_scope ON adapter_installation
            WHEN OLD.adapter_kind IS NOT NEW.adapter_kind
              OR OLD.executable_path IS NOT NEW.executable_path
              OR OLD.auth_scope IS NOT NEW.auth_scope
            BEGIN
                UPDATE agent_profile SET runtime_binding_revision = lower(hex(randomblob(16)))
                    WHERE default_runtime_installation_id = NEW.id;
                DELETE FROM camp_member_fast_preference WHERE agent_id IN (
                    SELECT id FROM agent_profile WHERE default_runtime_installation_id = NEW.id
                );
            END;

CREATE TRIGGER agent_profile_fast_model_update
            AFTER UPDATE OF default_model_selection_json ON agent_profile
            WHEN OLD.default_model_selection_json IS NOT NEW.default_model_selection_json
            BEGIN
                UPDATE camp_member_fast_preference
                    SET eligible = 0, runtime_default_fast = NULL
                    WHERE agent_id = NEW.id;
            END;

CREATE TRIGGER agent_profile_fast_revision_insert AFTER INSERT ON agent_profile
            WHEN NEW.runtime_binding_revision = '' BEGIN
                UPDATE agent_profile SET runtime_binding_revision = lower(hex(randomblob(16))) WHERE id = NEW.id;
            END;

CREATE TRIGGER agent_profile_fast_revision_update
            AFTER UPDATE OF selected_runtime_adapter_kind, default_runtime_installation_id ON agent_profile
            WHEN OLD.selected_runtime_adapter_kind IS NOT NEW.selected_runtime_adapter_kind
              OR OLD.default_runtime_installation_id IS NOT NEW.default_runtime_installation_id
            BEGIN
                UPDATE agent_profile SET runtime_binding_revision = lower(hex(randomblob(16))) WHERE id = NEW.id;
                DELETE FROM camp_member_fast_preference WHERE agent_id = NEW.id;
            END;

CREATE TRIGGER agent_profile_presence_insert_guard
                BEFORE INSERT ON agent_profile
                WHEN NEW.profile_status NOT IN ('present', 'away', 'removed')
                  OR (NEW.profile_status = 'removed' AND NEW.removed_at IS NULL)
                  OR (NEW.profile_status <> 'removed' AND NEW.removed_at IS NOT NULL)
                BEGIN
                    SELECT RAISE(ABORT, 'invalid agent_profile presence');
                END;

CREATE TRIGGER agent_profile_presence_update_guard
                BEFORE UPDATE OF profile_status, removed_at ON agent_profile
                WHEN NEW.profile_status NOT IN ('present', 'away', 'removed')
                  OR (NEW.profile_status = 'removed' AND NEW.removed_at IS NULL)
                  OR (NEW.profile_status <> 'removed' AND NEW.removed_at IS NOT NULL)
                  OR (OLD.profile_status = 'removed' AND NEW.profile_status <> 'removed')
                  OR (OLD.profile_status = 'removed' AND NEW.removed_at <> OLD.removed_at)
                BEGIN
                    SELECT RAISE(ABORT, 'invalid agent_profile presence');
                END;

CREATE TRIGGER agent_profile_runtime_configuration_insert
                BEFORE INSERT ON agent_profile
                WHEN ((NEW.selected_runtime_adapter_kind IS NOT NULL)
                        + (NEW.default_runtime_installation_id IS NOT NULL)
                        + (NEW.default_model_selection_json IS NOT NULL)
                        + (NEW.default_permission_config_json IS NOT NULL))
                     NOT IN (0, 4)
                BEGIN
                    SELECT RAISE(ABORT, 'Member Runtime Configuration must be complete or absent');
                END;

CREATE TRIGGER agent_profile_runtime_configuration_update
                BEFORE UPDATE OF selected_runtime_adapter_kind,
                                 default_runtime_installation_id,
                                 default_model_selection_json,
                                 default_permission_config_json
                ON agent_profile
                WHEN ((NEW.selected_runtime_adapter_kind IS NOT NULL)
                        + (NEW.default_runtime_installation_id IS NOT NULL)
                        + (NEW.default_model_selection_json IS NOT NULL)
                        + (NEW.default_permission_config_json IS NOT NULL))
                     NOT IN (0, 4)
                BEGIN
                    SELECT RAISE(ABORT, 'Member Runtime Configuration must be complete or absent');
                END;

CREATE TRIGGER agent_run_claim_context_immutable BEFORE UPDATE ON agent_run_claim_context
                BEGIN SELECT RAISE(ABORT, 'claimed context is immutable'); END;

CREATE TRIGGER agent_run_permission_semantics_update_guard
                BEFORE UPDATE OF permission_semantics ON agent_run
                WHEN NEW.permission_semantics <> OLD.permission_semantics
                BEGIN
                    SELECT RAISE(ABORT, 'agent_run permission semantics are immutable');
                END;

CREATE TRIGGER agent_run_single_chat_route_update_guard
            BEFORE UPDATE OF invocation_kind, response_delivery, operation_policy,
                operation_policy_version, destination_conversation_id
            ON agent_run
            WHEN (OLD.invocation_kind = 'single_chat' OR NEW.invocation_kind = 'single_chat')
              AND (
                NEW.invocation_kind <> OLD.invocation_kind
                OR NEW.response_delivery <> OLD.response_delivery
                OR NEW.operation_policy <> OLD.operation_policy
                OR NEW.operation_policy_version <> OLD.operation_policy_version
                OR NEW.destination_conversation_id IS NOT OLD.destination_conversation_id
              )
            BEGIN
                SELECT RAISE(ABORT, 'agent_run output route is immutable');
            END;

CREATE TRIGGER automation_run_dispatch_link_valid
            BEFORE UPDATE OF camp_id, camp_turn_id, root_agent_run_id ON automation_run
            FOR EACH ROW
            WHEN NEW.camp_turn_id IS NOT NULL
              AND NOT EXISTS (
                SELECT 1
                FROM camp_turn
                WHERE id = NEW.camp_turn_id
                  AND camp_id = NEW.camp_id
                  AND automation_run_id = NEW.id
              )
            BEGIN
                SELECT RAISE(ABORT, 'AutomationRun dispatch association is invalid');
            END;

CREATE TRIGGER automation_run_snapshot_immutable
            BEFORE UPDATE ON automation_run
            FOR EACH ROW
            WHEN OLD.automation_id <> NEW.automation_id
              OR OLD.automation_version <> NEW.automation_version
              OR OLD.trigger_kind <> NEW.trigger_kind
              OR OLD.scheduled_for <> NEW.scheduled_for
              OR OLD.prompt <> NEW.prompt
              OR OLD.member_id <> NEW.member_id
              OR OLD.project_ref_json <> NEW.project_ref_json
              OR OLD.notify_channels_json <> NEW.notify_channels_json
              OR OLD.created_at <> NEW.created_at
            BEGIN
                SELECT RAISE(ABORT, 'AutomationRun execution snapshot is immutable');
            END;

CREATE TRIGGER automation_run_terminal_immutable
            BEFORE UPDATE ON automation_run
            FOR EACH ROW
            WHEN OLD.status IN ('completed', 'failed', 'skipped')
            BEGIN
                SELECT RAISE(ABORT, 'terminal AutomationRun is immutable');
            END;

CREATE TRIGGER camp_attachment_view_camp_insert
                AFTER INSERT ON camp
                BEGIN
                    INSERT INTO camp_attachment_view(
                        camp_id, state, generation, root_relative_path,
                        root_identity_digest, entry_count, aggregate_bytes,
                        catalog_digest, catalog_revision, semantic_catalog_digest,
                        active_operation_id, last_error_code,
                        created_at, updated_at
                    ) VALUES (
                        NEW.id, 'ready', 1, 'camps/' || NEW.id || '/attachments',
                        rovai_runtime_camp_files_root_identity_digest(),
                        0, 0,
                        '4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945',
                        0,
                        '4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945',
                        NULL, NULL, datetime('now'), datetime('now')
                    );
                END;

CREATE TRIGGER camp_history_message_delete AFTER DELETE ON camp_message
BEGIN
    UPDATE camp SET (history_activity_at,history_activity_message_id)=(SELECT m.created_at, m.id FROM camp_message AS m
        WHERE m.camp_id=camp.id AND m.tombstoned_at IS NULL AND m.recall_state <> 'withdrawn'
          AND EXISTS(SELECT 1 FROM event_log AS e WHERE e.entity_type='camp_message'
              AND e.entity_id=m.id AND e.event_type IN ('camp_message.sent','camp_message.public_a2a_sent')
              AND e.global_sequence IS NOT NULL)
        ORDER BY julianday(m.created_at) DESC, m.id ASC LIMIT 1)
    WHERE id=OLD.camp_id AND history_activity_initialized=1 AND deletion_operation_id IS NULL
      AND history_activity_message_id=OLD.id;
END;

CREATE TRIGGER camp_history_new AFTER INSERT ON camp
BEGIN
    UPDATE camp SET history_activity_initialized=1 WHERE id=NEW.id;
END;

CREATE TRIGGER camp_history_publication AFTER INSERT ON event_log
WHEN NEW.entity_type='camp_message' AND NEW.global_sequence IS NOT NULL
 AND NEW.event_type IN ('camp_message.sent','camp_message.public_a2a_sent')
BEGIN
    UPDATE camp SET history_activity_at=m.created_at,history_activity_message_id=m.id
    FROM camp_message AS m
    WHERE m.id=NEW.entity_id AND camp.id=m.camp_id
      AND camp.history_activity_initialized=1 AND camp.deletion_operation_id IS NULL
      AND m.tombstoned_at IS NULL AND m.recall_state <> 'withdrawn'
      AND (camp.history_activity_message_id IS NULL
        OR julianday(m.created_at)>julianday(camp.history_activity_at)
        OR (julianday(m.created_at)=julianday(camp.history_activity_at) AND m.id<camp.history_activity_message_id));
END;

CREATE TRIGGER camp_history_publication_delete AFTER DELETE ON event_log
WHEN OLD.entity_type='camp_message'
 AND OLD.event_type IN ('camp_message.sent','camp_message.public_a2a_sent') AND OLD.global_sequence IS NOT NULL
BEGIN
    UPDATE camp SET (history_activity_at,history_activity_message_id)=(SELECT m.created_at, m.id FROM camp_message AS m
        WHERE m.camp_id=camp.id AND m.tombstoned_at IS NULL AND m.recall_state <> 'withdrawn'
          AND EXISTS(SELECT 1 FROM event_log AS e WHERE e.entity_type='camp_message'
              AND e.entity_id=m.id AND e.event_type IN ('camp_message.sent','camp_message.public_a2a_sent')
              AND e.global_sequence IS NOT NULL)
        ORDER BY julianday(m.created_at) DESC, m.id ASC LIMIT 1)
    WHERE id=(SELECT camp_id FROM camp_message WHERE id=OLD.entity_id)
      AND history_activity_initialized=1 AND deletion_operation_id IS NULL
      AND history_activity_message_id=OLD.entity_id
      AND NOT EXISTS(SELECT 1 FROM event_log AS e WHERE e.entity_type='camp_message'
        AND e.entity_id=OLD.entity_id AND e.event_type IN ('camp_message.sent','camp_message.public_a2a_sent')
        AND e.global_sequence IS NOT NULL);
END;

CREATE TRIGGER camp_history_sequence AFTER UPDATE OF global_sequence ON event_log
WHEN NEW.entity_type='camp_message' AND NEW.global_sequence IS NOT NULL
 AND NEW.event_type IN ('camp_message.sent','camp_message.public_a2a_sent')
BEGIN
    UPDATE camp SET history_activity_at=m.created_at,history_activity_message_id=m.id
    FROM camp_message AS m
    WHERE m.id=NEW.entity_id AND camp.id=m.camp_id
      AND camp.history_activity_initialized=1 AND camp.deletion_operation_id IS NULL
      AND m.tombstoned_at IS NULL AND m.recall_state <> 'withdrawn'
      AND (camp.history_activity_message_id IS NULL
        OR julianday(m.created_at)>julianday(camp.history_activity_at)
        OR (julianday(m.created_at)=julianday(camp.history_activity_at) AND m.id<camp.history_activity_message_id));
END;

CREATE TRIGGER camp_history_visibility AFTER UPDATE OF tombstoned_at,recall_state,created_at ON camp_message
WHEN ((OLD.tombstoned_at IS NULL AND OLD.recall_state <> 'withdrawn')
      <> (NEW.tombstoned_at IS NULL AND NEW.recall_state <> 'withdrawn'))
  OR OLD.created_at IS NOT NEW.created_at
BEGIN
    UPDATE camp SET (history_activity_at,history_activity_message_id)=(SELECT m.created_at, m.id FROM camp_message AS m
        WHERE m.camp_id=camp.id AND m.tombstoned_at IS NULL AND m.recall_state <> 'withdrawn'
          AND EXISTS(SELECT 1 FROM event_log AS e WHERE e.entity_type='camp_message'
              AND e.entity_id=m.id AND e.event_type IN ('camp_message.sent','camp_message.public_a2a_sent')
              AND e.global_sequence IS NOT NULL)
        ORDER BY julianday(m.created_at) DESC, m.id ASC LIMIT 1)
    WHERE id=NEW.camp_id AND history_activity_initialized=1 AND deletion_operation_id IS NULL
      AND (history_activity_message_id=NEW.id
        OR (NEW.tombstoned_at IS NULL AND NEW.recall_state <> 'withdrawn'
          AND (history_activity_message_id IS NULL OR julianday(NEW.created_at)>julianday(history_activity_at)
            OR (julianday(NEW.created_at)=julianday(history_activity_at) AND NEW.id<history_activity_message_id))
          AND EXISTS(SELECT 1 FROM event_log AS e WHERE e.entity_type='camp_message'
            AND e.entity_id=NEW.id AND e.event_type IN ('camp_message.sent','camp_message.public_a2a_sent')
            AND e.global_sequence IS NOT NULL)));
END;

CREATE TRIGGER camp_membership_reconciliation_run_terminal
            AFTER UPDATE OF status ON agent_run
            WHEN OLD.status IN ('queued', 'running', 'waiting')
             AND NEW.status IN ('succeeded', 'failed', 'cancelled')
             AND EXISTS(
                 SELECT 1 FROM camp_membership_reconciliation_run
                 WHERE agent_run_id = NEW.id AND settled_at IS NULL
             )
            BEGIN
                UPDATE camp_membership_reconciliation_run
                SET settled_at = COALESCE(NEW.ended_at, NEW.updated_at)
                WHERE agent_run_id = NEW.id AND settled_at IS NULL;

                UPDATE camp_membership_reconciliation
                SET settled_run_count = (
                        SELECT COUNT(*)
                        FROM camp_membership_reconciliation_run
                        WHERE reconciliation_id = camp_membership_reconciliation.id
                          AND settled_at IS NOT NULL
                    ),
                    status = CASE WHEN NOT EXISTS(
                        SELECT 1
                        FROM camp_membership_reconciliation_run
                        WHERE reconciliation_id = camp_membership_reconciliation.id
                          AND settled_at IS NULL
                    ) THEN 'completed' ELSE 'reconciling' END,
                    completed_at = CASE WHEN NOT EXISTS(
                        SELECT 1
                        FROM camp_membership_reconciliation_run
                        WHERE reconciliation_id = camp_membership_reconciliation.id
                          AND settled_at IS NULL
                    ) THEN COALESCE(NEW.ended_at, NEW.updated_at) ELSE NULL END,
                    updated_at = COALESCE(NEW.ended_at, NEW.updated_at)
                WHERE id IN (
                    SELECT reconciliation_id
                    FROM camp_membership_reconciliation_run
                    WHERE agent_run_id = NEW.id
                );
            END;

CREATE TRIGGER camp_message_structured_content_insert
            BEFORE INSERT ON camp_message
            WHEN NEW.structured_content_json IS NULL
            BEGIN
                SELECT RAISE(ABORT, 'CampMessage Structured Content is required');
            END;

CREATE TRIGGER camp_message_structured_content_update
            BEFORE UPDATE OF structured_content_json ON camp_message
            WHEN NEW.structured_content_json IS NULL
            BEGIN
                SELECT RAISE(ABORT, 'CampMessage Structured Content is required');
            END;

CREATE TRIGGER camp_navigation_event_insert AFTER INSERT ON event_log
WHEN NEW.global_sequence IS NOT NULL AND NEW.entity_type = 'camp_message'
 AND NEW.event_type IN ('camp_message.sent', 'camp_message.public_a2a_sent')
 AND EXISTS(SELECT 1 FROM camp_message WHERE id = NEW.entity_id
            AND (author_type IN ('user', 'external_principal') OR (author_type = 'agent' AND tombstoned_at IS NULL)))
 AND NOT EXISTS(SELECT 1 FROM event_log WHERE entity_type = 'camp_message' AND entity_id = NEW.entity_id
                AND event_type IN ('camp_message.sent', 'camp_message.public_a2a_sent')
                AND global_sequence < NEW.global_sequence)
BEGIN
    UPDATE camp SET
        navigation_activity_at = CASE
            WHEN (SELECT author_type FROM camp_message WHERE id = NEW.entity_id) IN ('user', 'external_principal')
                 AND NEW.global_sequence > navigation_activity_sequence THEN NEW.created_at
            ELSE navigation_activity_at END,
        navigation_activity_sequence = CASE
            WHEN (SELECT author_type FROM camp_message WHERE id = NEW.entity_id) IN ('user', 'external_principal')
                THEN MAX(navigation_activity_sequence, NEW.global_sequence)
            ELSE navigation_activity_sequence END,
        navigation_completion_sequence = CASE
            WHEN (SELECT author_type FROM camp_message WHERE id = NEW.entity_id) = 'agent'
                THEN MAX(navigation_completion_sequence, NEW.global_sequence)
            ELSE navigation_completion_sequence END
    WHERE id = (SELECT camp_id FROM camp_message WHERE id = NEW.entity_id);
END;

CREATE TRIGGER camp_navigation_event_sequence AFTER UPDATE OF global_sequence ON event_log
WHEN NEW.global_sequence IS NOT NULL AND NEW.entity_type = 'camp_message'
 AND NEW.event_type IN ('camp_message.sent', 'camp_message.public_a2a_sent')
 AND EXISTS(SELECT 1 FROM camp_message WHERE id = NEW.entity_id
            AND (author_type IN ('user', 'external_principal') OR (author_type = 'agent' AND tombstoned_at IS NULL)))
 AND NOT EXISTS(SELECT 1 FROM event_log WHERE entity_type = 'camp_message' AND entity_id = NEW.entity_id
                AND event_type IN ('camp_message.sent', 'camp_message.public_a2a_sent')
                AND global_sequence < NEW.global_sequence)
BEGIN
    UPDATE camp SET
        navigation_activity_at = CASE
            WHEN (SELECT author_type FROM camp_message WHERE id = NEW.entity_id) IN ('user', 'external_principal')
                 AND NEW.global_sequence > navigation_activity_sequence THEN NEW.created_at
            ELSE navigation_activity_at END,
        navigation_activity_sequence = CASE
            WHEN (SELECT author_type FROM camp_message WHERE id = NEW.entity_id) IN ('user', 'external_principal')
                THEN MAX(navigation_activity_sequence, NEW.global_sequence)
            ELSE navigation_activity_sequence END,
        navigation_completion_sequence = CASE
            WHEN (SELECT author_type FROM camp_message WHERE id = NEW.entity_id) = 'agent'
                THEN MAX(navigation_completion_sequence, NEW.global_sequence)
            ELSE navigation_completion_sequence END
    WHERE id = (SELECT camp_id FROM camp_message WHERE id = NEW.entity_id);
END;

CREATE TRIGGER camp_navigation_reply_tombstone AFTER UPDATE OF tombstoned_at ON camp_message
WHEN NEW.author_type = 'agent' AND OLD.tombstoned_at IS NOT NEW.tombstoned_at
BEGIN
    UPDATE camp SET navigation_completion_sequence = COALESCE((
        SELECT MAX(first_publication) FROM (
            SELECT MIN(e.global_sequence) AS first_publication
            FROM camp_message m JOIN event_log e ON e.entity_type = 'camp_message' AND e.entity_id = m.id
            WHERE m.camp_id = NEW.camp_id AND m.author_type = 'agent' AND m.tombstoned_at IS NULL
              AND e.event_type IN ('camp_message.sent', 'camp_message.public_a2a_sent')
              AND e.global_sequence IS NOT NULL
            GROUP BY m.id
        )
    ), 0) WHERE id = NEW.camp_id;
END;

CREATE TRIGGER camp_turn_automation_run_immutable
            BEFORE UPDATE OF automation_run_id ON camp_turn
            FOR EACH ROW
            WHEN OLD.automation_run_id IS NOT NEW.automation_run_id
            BEGIN
                SELECT RAISE(ABORT, 'CampTurn AutomationRun association is immutable');
            END;

CREATE TRIGGER camp_turn_automation_run_insert_valid
            BEFORE INSERT ON camp_turn
            FOR EACH ROW
            WHEN NEW.automation_run_id IS NOT NULL
              AND NOT EXISTS (
                SELECT 1 FROM automation_run WHERE id = NEW.automation_run_id
              )
            BEGIN
                SELECT RAISE(ABORT, 'CampTurn AutomationRun association is invalid');
            END;

CREATE TRIGGER channel_execution_console_identity_immutable
                BEFORE UPDATE ON channel_execution_console
                FOR EACH ROW
                WHEN OLD.agent_run_id <> NEW.agent_run_id
                  OR OLD.request_id <> NEW.request_id
                  OR OLD.channel_conversation_id <> NEW.channel_conversation_id
                  OR OLD.camp_turn_id IS NOT NEW.camp_turn_id
                  OR OLD.agent_id <> NEW.agent_id
                  OR OLD.target_app_id <> NEW.target_app_id
                BEGIN
                    SELECT RAISE(ABORT, 'channel execution console identity is immutable');
                END;

CREATE TRIGGER channel_execution_console_snapshot_immutable
            BEFORE UPDATE OF terminal_snapshot_json, latest_sequence ON channel_execution_console
            FOR EACH ROW
            WHEN OLD.terminal_snapshot_json IS NOT NULL
              AND (NEW.terminal_snapshot_json IS NOT OLD.terminal_snapshot_json
                OR NEW.latest_sequence <> OLD.latest_sequence)
            BEGIN
                SELECT RAISE(ABORT, 'sealed execution console snapshot is immutable');
            END;

CREATE TRIGGER conversation_message_single_chat_attachment_insert_guard
                BEFORE INSERT ON conversation_message
                WHEN NEW.source_attachments_json <> '[]'
                  AND NOT EXISTS(
                      SELECT 1 FROM conversation
                      WHERE conversation.id = NEW.conversation_id
                        AND conversation.kind = 'single_chat'
                        AND NEW.author_type = 'user'
                  )
                BEGIN
                    SELECT RAISE(ABORT,
                        'Conversation Message Source Attachments require a Single Chat user message');
                END;

CREATE TRIGGER conversation_message_single_chat_attachment_update_guard
                BEFORE UPDATE OF source_attachments_json, conversation_id, author_type
                ON conversation_message
                WHEN NEW.source_attachments_json <> OLD.source_attachments_json
                  OR (
                      NEW.source_attachments_json <> '[]'
                      AND NOT EXISTS(
                          SELECT 1 FROM conversation
                          WHERE conversation.id = NEW.conversation_id
                            AND conversation.kind = 'single_chat'
                            AND NEW.author_type = 'user'
                      )
                  )
                BEGIN
                    SELECT RAISE(ABORT,
                        'Conversation Message Source Attachments are immutable and require a Single Chat user message');
                END;

CREATE TRIGGER event_log_assign_global_sequence
            AFTER INSERT ON event_log
            WHEN NEW.global_sequence IS NULL
            BEGIN
                UPDATE event_sequence
                SET last_sequence = last_sequence + 1
                WHERE singleton = 1;

                UPDATE event_log
                SET global_sequence = (
                    SELECT last_sequence FROM event_sequence WHERE singleton = 1
                )
                WHERE id = NEW.id;
            END;

CREATE TRIGGER execution_activity_no_copy BEFORE INSERT ON canonical_runtime_activity
        WHEN EXISTS(SELECT 1 FROM agent_run_execution_evidence WHERE agent_run_id=NEW.agent_run_id
            AND execution_epoch=NEW.execution_epoch AND operation_id=NEW.operation_id AND storage_version IN (3,4))
        BEGIN SELECT RAISE(ABORT, 'unified operation cannot have an activity copy'); END;

CREATE TRIGGER execution_evidence_storage_version_immutable
                BEFORE UPDATE OF storage_version ON agent_run_execution_evidence
                WHEN NEW.storage_version <> OLD.storage_version
                BEGIN SELECT RAISE(ABORT, 'operation storage format is fixed at creation'); END;

CREATE TRIGGER execution_evidence_storage_version_insert BEFORE INSERT ON agent_run_execution_evidence
        WHEN NEW.storage_version NOT IN (1,2,3,4) OR (NEW.storage_version>=2 AND
            (NEW.operation_id IS NULL OR NEW.input_preview_json IS NULL OR NEW.payload_preview_json <> '{}'))
        BEGIN SELECT RAISE(ABORT, 'invalid operation storage format'); END;

CREATE TRIGGER managed_attachment_identity_immutable
            BEFORE UPDATE ON managed_attachment
            WHEN OLD.camp_id <> NEW.camp_id
              OR OLD.id <> NEW.id
              OR OLD.kind <> NEW.kind
              OR OLD.root_relative_payload_path <> NEW.root_relative_payload_path
              OR OLD.media_type <> NEW.media_type
              OR OLD.byte_size <> NEW.byte_size
              OR OLD.file_count <> NEW.file_count
              OR OLD.directory_count <> NEW.directory_count
              OR OLD.node_count <> NEW.node_count
              OR OLD.content_digest <> NEW.content_digest
              OR OLD.preview_kind <> NEW.preview_kind
              OR OLD.origin <> NEW.origin
              OR OLD.available_revision <> NEW.available_revision
              OR OLD.created_by_type <> NEW.created_by_type
              OR OLD.created_by_id <> NEW.created_by_id
              OR OLD.created_at <> NEW.created_at
            BEGIN
                SELECT RAISE(ABORT, 'managed_attachment immutable identity changed');
            END;

CREATE TRIGGER member_toolbox_skill_default_insert AFTER INSERT ON agent_profile
                WHEN NEW.profile_status <> 'removed'
                BEGIN
                    INSERT INTO member_toolbox_skill(agent_id, skill_name, updated_at)
                    VALUES (NEW.id, 'member-studio', datetime('now'));
                END;

CREATE TRIGGER mission_workspace_binding_reset AFTER UPDATE OF native_binding_id,native_binding_generation ON conversation
WHEN OLD.native_binding_id IS NOT NEW.native_binding_id OR OLD.native_binding_generation IS NOT NEW.native_binding_generation
BEGIN UPDATE conversation SET native_workspace_fact_digest=NULL WHERE id=NEW.id; END;

CREATE TRIGGER native_session_bootstrap_evidence_v5_only_insert
            BEFORE INSERT ON native_session_bootstrap_evidence
            WHEN (NEW.contract_version IS NOT 'native_session_bootstrap_v5' OR NEW.bootstrap_formatter_version IS NOT 5)
                AND NOT (NEW.contract_version = 'native_session_bootstrap_v6' AND NEW.bootstrap_formatter_version = 6)
            BEGIN SELECT RAISE(ABORT, 'invalid Bootstrap version pair'); END;

CREATE TRIGGER native_session_compaction_observer_binding_fence
                AFTER UPDATE OF
                    native_adapter_installation_id,
                    native_session_id,
                    native_binding_id,
                    native_binding_generation
                ON conversation
                WHEN OLD.native_adapter_installation_id IS NOT NEW.native_adapter_installation_id
                  OR OLD.native_session_id IS NOT NEW.native_session_id
                  OR OLD.native_binding_id IS NOT NEW.native_binding_id
                  OR OLD.native_binding_generation IS NOT NEW.native_binding_generation
                BEGIN
                    UPDATE native_session_compaction_observer_lease
                    SET status = 'fenced', fenced_at = datetime('now'),
                        fence_reason = 'native_binding_replaced',
                        updated_at = datetime('now')
                    WHERE conversation_id = NEW.id AND status = 'active';
                END;

CREATE TRIGGER notification_agent_run_terminal_insert
        AFTER INSERT ON agent_run
        WHEN NEW.status IN ('failed', 'cancelled')
          AND COALESCE(NEW.camp_id,(SELECT camp_id FROM camp_turn WHERE id=NEW.camp_turn_id),(SELECT camp_id FROM conversation WHERE id=NEW.destination_conversation_id)) IS NOT NULL
          AND ((NEW.invocation_kind='batch' AND NEW.camp_turn_id IS NULL)
            OR NEW.invocation_kind='single_chat' OR (CASE
        WHEN NEW.cancel_reason_code IN ('app_shutdown_cancel_all','planned_shutdown_cancelled')
          OR NEW.terminal_reason_code='planned_shutdown_cancelled' THEN 'app_shutdown'
        WHEN NEW.cancel_reason_code = 'core_restarted' OR NEW.last_error_code = 'accepted_input_outcome_unknown' THEN 'execution_lost'
        ELSE NULL END) IS NOT NULL)
          AND (NEW.status='failed' OR NEW.cancel_requested_at IS NULL OR (CASE
        WHEN NEW.cancel_reason_code IN ('app_shutdown_cancel_all','planned_shutdown_cancelled')
          OR NEW.terminal_reason_code='planned_shutdown_cancelled' THEN 'app_shutdown'
        WHEN NEW.cancel_reason_code = 'core_restarted' OR NEW.last_error_code = 'accepted_input_outcome_unknown' THEN 'execution_lost'
        ELSE NULL END) IS NOT NULL)
          AND (NEW.invocation_kind<>'single_chat' OR NEW.cancel_requested_at IS NULL OR (CASE
        WHEN NEW.cancel_reason_code IN ('app_shutdown_cancel_all','planned_shutdown_cancelled')
          OR NEW.terminal_reason_code='planned_shutdown_cancelled' THEN 'app_shutdown'
        WHEN NEW.cancel_reason_code = 'core_restarted' OR NEW.last_error_code = 'accepted_input_outcome_unknown' THEN 'execution_lost'
        ELSE NULL END) IS NOT NULL)
          AND NOT EXISTS(SELECT 1 FROM notification_occurrence
            WHERE source_type='agent_run' AND source_id=NEW.id
              AND semantic IN ('turn_failed','turn_incomplete','run_stopped'))
        BEGIN
          UPDATE notification_change_clock SET current_sequence=current_sequence+1 WHERE singleton=1;
          INSERT INTO notification_episode(id,aggregation_key,recipient_user_id,kind,camp_id,
            agent_run_id,subject_id,version,attention_revision,created_change_sequence,last_change_sequence,sort_at,created_at,updated_at)
          SELECT lower(hex(randomblob(16))),CASE WHEN NEW.invocation_kind='single_chat' THEN 'single_chat:local_user:' ELSE 'agent-run:local_user:' END || NEW.id,'local_user',
            CASE WHEN NEW.invocation_kind='single_chat' THEN 'single_chat' ELSE 'collaboration' END,
            COALESCE(NEW.camp_id,(SELECT camp_id FROM camp_turn WHERE id=NEW.camp_turn_id),(SELECT camp_id FROM conversation WHERE id=NEW.destination_conversation_id)),NEW.id,CASE WHEN NEW.invocation_kind='single_chat' THEN NEW.id ELSE NULL END,
            0,0,current_sequence,current_sequence,COALESCE(NEW.ended_at,NEW.updated_at),
            COALESCE(NEW.ended_at,NEW.updated_at),COALESCE(NEW.ended_at,NEW.updated_at)
          FROM notification_change_clock WHERE singleton=1 ON CONFLICT(aggregation_key) DO NOTHING;
          INSERT INTO notification_occurrence(id,episode_id,recipient_user_id,semantic,
            source_type,source_id,source_revision,camp_id,agent_run_id,interruption_kind,
            admitted_episode_version,admitted_attention_revision,admitted_change_sequence,occurred_at)
          SELECT lower(hex(randomblob(16))),e.id,'local_user',CASE WHEN NEW.status='failed' THEN 'turn_failed'
        WHEN NEW.cancel_requested_at IS NOT NULL THEN 'run_stopped' ELSE 'turn_incomplete' END,'agent_run',NEW.id,1,
            COALESCE(NEW.camp_id,(SELECT camp_id FROM camp_turn WHERE id=NEW.camp_turn_id),(SELECT camp_id FROM conversation WHERE id=NEW.destination_conversation_id)),NEW.id,CASE
        WHEN NEW.cancel_reason_code IN ('app_shutdown_cancel_all','planned_shutdown_cancelled')
          OR NEW.terminal_reason_code='planned_shutdown_cancelled' THEN 'app_shutdown'
        WHEN NEW.cancel_reason_code = 'core_restarted' OR NEW.last_error_code = 'accepted_input_outcome_unknown' THEN 'execution_lost'
        ELSE NULL END,e.version+1,e.attention_revision+1,c.current_sequence,
            COALESCE(NEW.ended_at,NEW.updated_at)
          FROM notification_episode e JOIN notification_change_clock c ON c.singleton=1
          WHERE e.aggregation_key=CASE WHEN NEW.invocation_kind='single_chat' THEN 'single_chat:local_user:' ELSE 'agent-run:local_user:' END || NEW.id;
        END;

CREATE TRIGGER notification_agent_run_terminal_update
        AFTER UPDATE OF status ON agent_run
        WHEN NEW.status IN ('failed', 'cancelled') AND OLD.status NOT IN ('succeeded','failed','cancelled') AND NEW.invocation_kind<>'single_chat'
          AND COALESCE(NEW.camp_id,(SELECT camp_id FROM camp_turn WHERE id=NEW.camp_turn_id),(SELECT camp_id FROM conversation WHERE id=NEW.destination_conversation_id)) IS NOT NULL
          AND ((NEW.invocation_kind='batch' AND NEW.camp_turn_id IS NULL)
            OR NEW.invocation_kind='single_chat' OR (CASE
        WHEN NEW.cancel_reason_code IN ('app_shutdown_cancel_all','planned_shutdown_cancelled')
          OR NEW.terminal_reason_code='planned_shutdown_cancelled' THEN 'app_shutdown'
        WHEN NEW.cancel_reason_code = 'core_restarted' OR NEW.last_error_code = 'accepted_input_outcome_unknown' THEN 'execution_lost'
        ELSE NULL END) IS NOT NULL)
          AND (NEW.status='failed' OR NEW.cancel_requested_at IS NULL OR (CASE
        WHEN NEW.cancel_reason_code IN ('app_shutdown_cancel_all','planned_shutdown_cancelled')
          OR NEW.terminal_reason_code='planned_shutdown_cancelled' THEN 'app_shutdown'
        WHEN NEW.cancel_reason_code = 'core_restarted' OR NEW.last_error_code = 'accepted_input_outcome_unknown' THEN 'execution_lost'
        ELSE NULL END) IS NOT NULL)
          AND (NEW.invocation_kind<>'single_chat' OR NEW.cancel_requested_at IS NULL OR (CASE
        WHEN NEW.cancel_reason_code IN ('app_shutdown_cancel_all','planned_shutdown_cancelled')
          OR NEW.terminal_reason_code='planned_shutdown_cancelled' THEN 'app_shutdown'
        WHEN NEW.cancel_reason_code = 'core_restarted' OR NEW.last_error_code = 'accepted_input_outcome_unknown' THEN 'execution_lost'
        ELSE NULL END) IS NOT NULL)
          AND NOT EXISTS(SELECT 1 FROM notification_occurrence
            WHERE source_type='agent_run' AND source_id=NEW.id
              AND semantic IN ('turn_failed','turn_incomplete','run_stopped'))
        BEGIN
          UPDATE notification_change_clock SET current_sequence=current_sequence+1 WHERE singleton=1;
          INSERT INTO notification_episode(id,aggregation_key,recipient_user_id,kind,camp_id,
            agent_run_id,subject_id,version,attention_revision,created_change_sequence,last_change_sequence,sort_at,created_at,updated_at)
          SELECT lower(hex(randomblob(16))),CASE WHEN NEW.invocation_kind='single_chat' THEN 'single_chat:local_user:' ELSE 'agent-run:local_user:' END || NEW.id,'local_user',
            CASE WHEN NEW.invocation_kind='single_chat' THEN 'single_chat' ELSE 'collaboration' END,
            COALESCE(NEW.camp_id,(SELECT camp_id FROM camp_turn WHERE id=NEW.camp_turn_id),(SELECT camp_id FROM conversation WHERE id=NEW.destination_conversation_id)),NEW.id,CASE WHEN NEW.invocation_kind='single_chat' THEN NEW.id ELSE NULL END,
            0,0,current_sequence,current_sequence,COALESCE(NEW.ended_at,NEW.updated_at),
            COALESCE(NEW.ended_at,NEW.updated_at),COALESCE(NEW.ended_at,NEW.updated_at)
          FROM notification_change_clock WHERE singleton=1 ON CONFLICT(aggregation_key) DO NOTHING;
          INSERT INTO notification_occurrence(id,episode_id,recipient_user_id,semantic,
            source_type,source_id,source_revision,camp_id,agent_run_id,interruption_kind,
            admitted_episode_version,admitted_attention_revision,admitted_change_sequence,occurred_at)
          SELECT lower(hex(randomblob(16))),e.id,'local_user',CASE WHEN NEW.status='failed' THEN 'turn_failed'
        WHEN NEW.cancel_requested_at IS NOT NULL THEN 'run_stopped' ELSE 'turn_incomplete' END,'agent_run',NEW.id,1,
            COALESCE(NEW.camp_id,(SELECT camp_id FROM camp_turn WHERE id=NEW.camp_turn_id),(SELECT camp_id FROM conversation WHERE id=NEW.destination_conversation_id)),NEW.id,CASE
        WHEN NEW.cancel_reason_code IN ('app_shutdown_cancel_all','planned_shutdown_cancelled')
          OR NEW.terminal_reason_code='planned_shutdown_cancelled' THEN 'app_shutdown'
        WHEN NEW.cancel_reason_code = 'core_restarted' OR NEW.last_error_code = 'accepted_input_outcome_unknown' THEN 'execution_lost'
        ELSE NULL END,e.version+1,e.attention_revision+1,c.current_sequence,
            COALESCE(NEW.ended_at,NEW.updated_at)
          FROM notification_episode e JOIN notification_change_clock c ON c.singleton=1
          WHERE e.aggregation_key=CASE WHEN NEW.invocation_kind='single_chat' THEN 'single_chat:local_user:' ELSE 'agent-run:local_user:' END || NEW.id;
        END;

-- BEGIN pending approval notifications
CREATE TRIGGER notification_approval_pending_insert
            AFTER INSERT ON approval
            WHEN NEW.status = 'pending'
              AND NEW.requested_for_user_id = 'local_user'
              AND json_valid(NEW.native_options_json)
              AND json_type(NEW.native_options_json) = 'array'
              AND json_array_length(NEW.native_options_json) > 0
              AND EXISTS (
                  SELECT 1 FROM action_execution
                  JOIN agent_run ON agent_run.id = action_execution.agent_run_id
                  WHERE action_execution.id = NEW.action_id
                    AND action_execution.control_mode = 'intercepted'
                    AND action_execution.input_completeness = 'complete'
                    AND action_execution.native_request_method IS NOT NULL
                    AND action_execution.native_request_id_json IS NOT NULL
                    AND action_execution.native_request_digest IS NOT NULL
                    AND agent_run.permission_semantics = 'runtime_managed_v2'
              )
            BEGIN
                UPDATE notification_change_clock
                SET current_sequence = current_sequence + 1 WHERE singleton = 1;

                INSERT INTO notification_episode(
                    id, aggregation_key, recipient_user_id, kind, camp_id,
                    camp_turn_id, source_message_id, approval_generation,
                    version, attention_revision, created_change_sequence,
                    last_change_sequence, sort_at, created_at, updated_at
                )
                SELECT lower(hex(randomblob(16))),
                       'approval:local_user:' || COALESCE(agent_run.camp_id, camp_turn.camp_id) || ':' ||
                           (COALESCE((SELECT MAX(candidate.approval_generation)
                              FROM notification_episode AS candidate
                              WHERE candidate.kind = 'approval'
                                AND candidate.camp_id = COALESCE(agent_run.camp_id, camp_turn.camp_id)), 0) + 1),
                       'local_user', 'approval', COALESCE(agent_run.camp_id, camp_turn.camp_id),
                       NULL, NULL,
                       COALESCE((SELECT MAX(candidate.approval_generation)
                          FROM notification_episode AS candidate
                          WHERE candidate.kind = 'approval'
                            AND candidate.camp_id = COALESCE(agent_run.camp_id, camp_turn.camp_id)), 0) + 1,
                       0, 0, clock.current_sequence, clock.current_sequence,
                       NEW.requested_at, NEW.requested_at, NEW.requested_at
                FROM action_execution
                JOIN agent_run ON agent_run.id = action_execution.agent_run_id
                LEFT JOIN camp_turn ON camp_turn.id = agent_run.camp_turn_id
                JOIN notification_change_clock AS clock ON clock.singleton = 1
                WHERE action_execution.id = NEW.action_id
                  AND (SELECT COUNT(*) FROM approval AS pending
                       JOIN action_execution AS pending_action
                         ON pending_action.id = pending.action_id
                       JOIN agent_run AS pending_run
                         ON pending_run.id = pending_action.agent_run_id
                       LEFT JOIN camp_turn AS pending_turn
                         ON pending_turn.id = pending_run.camp_turn_id
                       WHERE COALESCE(pending_run.camp_id, pending_turn.camp_id) = COALESCE(agent_run.camp_id, camp_turn.camp_id)
                         AND pending.status = 'pending'
                         AND pending.requested_for_user_id = 'local_user'
                         AND json_valid(pending.native_options_json)
                         AND json_type(pending.native_options_json) = 'array'
                         AND json_array_length(pending.native_options_json) > 0
                         AND pending_action.control_mode = 'intercepted'
                         AND pending_action.input_completeness = 'complete'
                         AND pending_action.native_request_method IS NOT NULL
                         AND pending_action.native_request_id_json IS NOT NULL
                         AND pending_action.native_request_digest IS NOT NULL
                         AND pending_run.permission_semantics = 'runtime_managed_v2') = 1
                ON CONFLICT(aggregation_key) DO NOTHING;

                INSERT INTO notification_occurrence(
                    id, episode_id, recipient_user_id, semantic,
                    source_type, source_id, source_revision, camp_id,
                    camp_turn_id, source_message_id, approval_id,
                    admitted_episode_version, admitted_attention_revision,
                    admitted_change_sequence, occurred_at
                )
                SELECT lower(hex(randomblob(16))), episode.id, 'local_user',
                       'approval_pending', 'approval', NEW.id, NEW.version,
                       COALESCE(agent_run.camp_id, camp_turn.camp_id), NULL, NULL, NEW.id, episode.version + 1,
                       episode.attention_revision + 1,
                       clock.current_sequence, NEW.requested_at
                FROM action_execution
                JOIN agent_run ON agent_run.id = action_execution.agent_run_id
                LEFT JOIN camp_turn ON camp_turn.id = agent_run.camp_turn_id
                JOIN notification_episode AS episode
                  ON episode.kind = 'approval'
                 AND episode.camp_id = COALESCE(agent_run.camp_id, camp_turn.camp_id)
                 AND episode.approval_generation = (
                     SELECT MAX(candidate.approval_generation)
                     FROM notification_episode AS candidate
                     WHERE candidate.kind = 'approval'
                       AND candidate.camp_id = COALESCE(agent_run.camp_id, camp_turn.camp_id)
                 )
                JOIN notification_change_clock AS clock ON clock.singleton = 1
                WHERE action_execution.id = NEW.action_id
                ON CONFLICT(
                    recipient_user_id, semantic, source_type, source_id, source_revision
                ) DO NOTHING;
            END;

CREATE TRIGGER notification_approval_pending_update
            AFTER UPDATE OF status ON approval
            WHEN OLD.status <> 'pending' AND NEW.status = 'pending'
              AND NEW.requested_for_user_id = 'local_user'
              AND json_valid(NEW.native_options_json)
              AND json_type(NEW.native_options_json) = 'array'
              AND json_array_length(NEW.native_options_json) > 0
              AND EXISTS (
                  SELECT 1 FROM action_execution
                  JOIN agent_run ON agent_run.id = action_execution.agent_run_id
                  WHERE action_execution.id = NEW.action_id
                    AND action_execution.control_mode = 'intercepted'
                    AND action_execution.input_completeness = 'complete'
                    AND action_execution.native_request_method IS NOT NULL
                    AND action_execution.native_request_id_json IS NOT NULL
                    AND action_execution.native_request_digest IS NOT NULL
                    AND agent_run.permission_semantics = 'runtime_managed_v2'
              )
            BEGIN
                UPDATE notification_change_clock
                SET current_sequence = current_sequence + 1 WHERE singleton = 1;

                INSERT INTO notification_episode(
                    id, aggregation_key, recipient_user_id, kind, camp_id,
                    camp_turn_id, source_message_id, approval_generation,
                    version, attention_revision, created_change_sequence,
                    last_change_sequence, sort_at, created_at, updated_at
                )
                SELECT lower(hex(randomblob(16))),
                       'approval:local_user:' || COALESCE(agent_run.camp_id, camp_turn.camp_id) || ':' ||
                           (COALESCE((SELECT MAX(candidate.approval_generation)
                              FROM notification_episode AS candidate
                              WHERE candidate.kind = 'approval'
                                AND candidate.camp_id = COALESCE(agent_run.camp_id, camp_turn.camp_id)), 0) + 1),
                       'local_user', 'approval', COALESCE(agent_run.camp_id, camp_turn.camp_id),
                       NULL, NULL,
                       COALESCE((SELECT MAX(candidate.approval_generation)
                          FROM notification_episode AS candidate
                          WHERE candidate.kind = 'approval'
                            AND candidate.camp_id = COALESCE(agent_run.camp_id, camp_turn.camp_id)), 0) + 1,
                       0, 0, clock.current_sequence, clock.current_sequence,
                       NEW.updated_at, NEW.updated_at, NEW.updated_at
                FROM action_execution
                JOIN agent_run ON agent_run.id = action_execution.agent_run_id
                LEFT JOIN camp_turn ON camp_turn.id = agent_run.camp_turn_id
                JOIN notification_change_clock AS clock ON clock.singleton = 1
                WHERE action_execution.id = NEW.action_id
                  AND (SELECT COUNT(*) FROM approval AS pending
                       JOIN action_execution AS pending_action
                         ON pending_action.id = pending.action_id
                       JOIN agent_run AS pending_run
                         ON pending_run.id = pending_action.agent_run_id
                       LEFT JOIN camp_turn AS pending_turn
                         ON pending_turn.id = pending_run.camp_turn_id
                       WHERE COALESCE(pending_run.camp_id, pending_turn.camp_id) = COALESCE(agent_run.camp_id, camp_turn.camp_id)
                         AND pending.status = 'pending'
                         AND pending.requested_for_user_id = 'local_user'
                         AND json_valid(pending.native_options_json)
                         AND json_type(pending.native_options_json) = 'array'
                         AND json_array_length(pending.native_options_json) > 0
                         AND pending_action.control_mode = 'intercepted'
                         AND pending_action.input_completeness = 'complete'
                         AND pending_action.native_request_method IS NOT NULL
                         AND pending_action.native_request_id_json IS NOT NULL
                         AND pending_action.native_request_digest IS NOT NULL
                         AND pending_run.permission_semantics = 'runtime_managed_v2') = 1
                ON CONFLICT(aggregation_key) DO NOTHING;

                INSERT INTO notification_occurrence(
                    id, episode_id, recipient_user_id, semantic,
                    source_type, source_id, source_revision, camp_id,
                    camp_turn_id, source_message_id, approval_id,
                    admitted_episode_version, admitted_attention_revision,
                    admitted_change_sequence, occurred_at
                )
                SELECT lower(hex(randomblob(16))), episode.id, 'local_user',
                       'approval_pending', 'approval', NEW.id, NEW.version,
                       COALESCE(agent_run.camp_id, camp_turn.camp_id), NULL, NULL, NEW.id, episode.version + 1,
                       episode.attention_revision + 1,
                       clock.current_sequence, NEW.updated_at
                FROM action_execution
                JOIN agent_run ON agent_run.id = action_execution.agent_run_id
                LEFT JOIN camp_turn ON camp_turn.id = agent_run.camp_turn_id
                JOIN notification_episode AS episode
                  ON episode.kind = 'approval'
                 AND episode.camp_id = COALESCE(agent_run.camp_id, camp_turn.camp_id)
                 AND episode.approval_generation = (
                     SELECT MAX(candidate.approval_generation)
                     FROM notification_episode AS candidate
                     WHERE candidate.kind = 'approval'
                       AND candidate.camp_id = COALESCE(agent_run.camp_id, camp_turn.camp_id)
                 )
                JOIN notification_change_clock AS clock ON clock.singleton = 1
                WHERE action_execution.id = NEW.action_id
                ON CONFLICT(
                    recipient_user_id, semantic, source_type, source_id, source_revision
                ) DO NOTHING;
            END;

-- END pending approval notifications
CREATE TRIGGER notification_approval_resolved
            AFTER UPDATE OF status ON approval
            WHEN OLD.status = 'pending' AND NEW.status <> 'pending'
            BEGIN
                UPDATE notification_occurrence_disposition
                SET resolved_at = NEW.updated_at, updated_at = NEW.updated_at
                WHERE resolved_at IS NULL
                  AND occurrence_id = (
                      SELECT occurrence.id
                      FROM notification_occurrence AS occurrence
                      WHERE occurrence.semantic = 'approval_pending'
                        AND occurrence.approval_id = NEW.id
                      ORDER BY occurrence.source_revision DESC
                      LIMIT 1
                  );
            END;

CREATE TRIGGER notification_completion_satisfied_by_user_turn
                AFTER INSERT ON camp_message
                WHEN NEW.author_type = 'user' AND NEW.author_id = 'local_user'
                BEGIN
                    UPDATE notification_occurrence_disposition
                    SET satisfied_at = NEW.created_at, updated_at = NEW.created_at
                    WHERE satisfied_at IS NULL AND occurrence_id IN (
                        SELECT occurrence.id
                        FROM notification_occurrence AS occurrence
                        LEFT JOIN camp_turn ON camp_turn.id = occurrence.camp_turn_id
                        LEFT JOIN agent_run ON agent_run.id = occurrence.agent_run_id
                        WHERE occurrence.camp_id = NEW.camp_id
                          AND occurrence.semantic = 'turn_completed'
                          AND occurrence.occurred_at <= NEW.created_at
                          AND (
                              (occurrence.source_type = 'camp_turn'
                               AND NEW.camp_turn_id IS NOT NULL
                               AND camp_turn.kind <> 'single_chat'
                               AND occurrence.camp_turn_id <> NEW.camp_turn_id)
                              OR
                              (occurrence.source_type = 'agent_run'
                               AND agent_run.invocation_kind = 'batch'
                               AND agent_run.anchor_message_id <> NEW.id)
                          )
                    );
                END;

CREATE TRIGGER notification_episode_cleared
            AFTER UPDATE OF cleared_through_attention_revision
            ON notification_episode_disposition
            WHEN NEW.cleared_through_attention_revision
                 > OLD.cleared_through_attention_revision
            BEGIN
                UPDATE notification_change_clock
                SET current_sequence = current_sequence + 1
                WHERE singleton = 1;

                UPDATE notification_episode
                SET version = version + 1,
                    last_change_sequence = (
                        SELECT current_sequence FROM notification_change_clock
                        WHERE singleton = 1
                    ),
                    updated_at = NEW.updated_at
                WHERE id = NEW.episode_id;

                INSERT INTO notification_change_journal(
                    change_sequence, episode_id, episode_version, attention_revision,
                    operation, change_cause, heads_up_reason,
                    cleared_through_attention_revision, changed_at
                )
                SELECT clock.current_sequence, episode.id, episode.version,
                       episode.attention_revision,
                       CASE WHEN episode.attention_revision
                                      <= NEW.cleared_through_attention_revision
                            THEN 'remove' ELSE 'upsert' END,
                       'cleared', NULL,
                       NEW.cleared_through_attention_revision, NEW.updated_at
                FROM notification_change_clock AS clock
                JOIN notification_episode AS episode ON episode.id = NEW.episode_id
                WHERE clock.singleton = 1;
            END;

CREATE TRIGGER notification_episode_disposition_insert
            AFTER INSERT ON notification_episode
            BEGIN
                INSERT INTO notification_episode_disposition(
                    episode_id, cleared_through_attention_revision, updated_at
                ) VALUES (NEW.id, 0, NEW.created_at);
            END;

CREATE TRIGGER notification_episode_retained_remove
            BEFORE DELETE ON notification_episode
            BEGIN
                UPDATE notification_change_clock
                SET current_sequence = current_sequence + 1
                WHERE singleton = 1;

                INSERT INTO notification_change_journal(
                    change_sequence, episode_id, episode_version, attention_revision,
                    operation, change_cause, heads_up_reason, changed_at
                )
                SELECT current_sequence, OLD.id, OLD.version + 1,
                       MAX(OLD.attention_revision, 1), 'remove', 'retained', NULL,
                       strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
                FROM notification_change_clock WHERE singleton = 1;
            END;

CREATE TRIGGER notification_occurrence_disposition_changed
            AFTER UPDATE OF acknowledged_at, satisfied_at, resolved_at
            ON notification_occurrence_disposition
            WHEN OLD.acknowledged_at IS NOT NEW.acknowledged_at
              OR OLD.satisfied_at IS NOT NEW.satisfied_at
              OR OLD.resolved_at IS NOT NEW.resolved_at
            BEGIN
                UPDATE notification_change_clock
                SET current_sequence = current_sequence + 1
                WHERE singleton = 1;

                UPDATE notification_episode
                SET version = version + 1,
                    last_change_sequence = (
                        SELECT current_sequence FROM notification_change_clock
                        WHERE singleton = 1
                    ),
                    updated_at = NEW.updated_at
                WHERE id = (
                    SELECT episode_id FROM notification_occurrence
                    WHERE id = NEW.occurrence_id
                );

                INSERT INTO notification_change_journal(
                    change_sequence, episode_id, episode_version, attention_revision,
                    operation, change_cause, heads_up_reason,
                    affected_acknowledgement_id, changed_at
                )
                SELECT clock.current_sequence, episode.id, episode.version,
                       episode.attention_revision, 'upsert',
                       CASE
                           WHEN OLD.acknowledged_at IS NULL AND NEW.acknowledged_at IS NOT NULL
                               THEN 'acknowledged'
                           WHEN OLD.satisfied_at IS NULL AND NEW.satisfied_at IS NOT NULL
                               THEN 'satisfied'
                           ELSE 'resolved'
                       END,
                       NULL, NEW.occurrence_id, NEW.updated_at
                FROM notification_change_clock AS clock
                JOIN notification_occurrence AS occurrence
                  ON occurrence.id = NEW.occurrence_id
                JOIN notification_episode AS episode
                  ON episode.id = occurrence.episode_id
                WHERE clock.singleton = 1;

                INSERT INTO event_log(
                    event_id, task_id, turn_id, sequence, event_type, native_method,
                    payload_json, camp_id, entity_type, entity_id,
                    actor_type, actor_id, created_at
                )
                SELECT lower(hex(randomblob(16))), NULL, NULL, NULL,
                       'notification_episode.changed', NULL,
                       json_object(
                           'episodeId', episode.id,
                           'episodeVersion', episode.version,
                           'attentionRevision', episode.attention_revision,
                           'changeSequence', clock.current_sequence,
                           'changeCause', CASE
                               WHEN OLD.acknowledged_at IS NULL
                                    AND NEW.acknowledged_at IS NOT NULL THEN 'acknowledged'
                               WHEN OLD.satisfied_at IS NULL
                                    AND NEW.satisfied_at IS NOT NULL THEN 'satisfied'
                               ELSE 'resolved'
                           END
                       ),
                       episode.camp_id, 'notification_episode', episode.id,
                       'system', 'notification-module', NEW.updated_at
                FROM notification_change_clock AS clock
                JOIN notification_occurrence AS occurrence
                  ON occurrence.id = NEW.occurrence_id
                JOIN notification_episode AS episode
                  ON episode.id = occurrence.episode_id
                WHERE clock.singleton = 1;
            END;

CREATE TRIGGER notification_occurrence_materialize_episode
            AFTER INSERT ON notification_occurrence
            BEGIN
                INSERT INTO notification_occurrence_disposition(
                    occurrence_id, acknowledged_at, satisfied_at, resolved_at, updated_at
                ) VALUES (NEW.id, NULL, NULL, NULL, NEW.occurred_at);

                UPDATE notification_episode
                SET version = version + 1,
                    attention_revision = NEW.admitted_attention_revision,
                    last_change_sequence = NEW.admitted_change_sequence,
                    sort_at = NEW.occurred_at,
                    updated_at = NEW.occurred_at
                WHERE id = NEW.episode_id;

                INSERT INTO notification_change_journal(
                    change_sequence, episode_id, episode_version, attention_revision,
                    operation, change_cause, heads_up_reason, changed_at
                )
                SELECT NEW.admitted_change_sequence, id, version, attention_revision,
                       'upsert', 'occurrence_admitted', NEW.semantic, NEW.occurred_at
                FROM notification_episode WHERE id = NEW.episode_id;

                INSERT INTO event_log(
                    event_id, task_id, turn_id, sequence, event_type, native_method,
                    payload_json, camp_id, entity_type, entity_id,
                    actor_type, actor_id, created_at
                )
                SELECT lower(hex(randomblob(16))), NULL, NULL, NULL,
                       'notification_episode.changed', NULL,
                       json_object(
                           'episodeId', id,
                           'episodeVersion', version,
                           'attentionRevision', attention_revision,
                           'changeSequence', NEW.admitted_change_sequence,
                           'changeCause', 'occurrence_admitted'
                       ),
                       camp_id, 'notification_episode', id,
                       'system', 'notification-module', NEW.occurred_at
                FROM notification_episode WHERE id = NEW.episode_id;
            END;

CREATE TRIGGER notification_occurrence_update_guard
            BEFORE UPDATE ON notification_occurrence
            BEGIN
                SELECT RAISE(ABORT, 'Notification Occurrence is immutable');
            END;

CREATE TRIGGER notification_round_completed AFTER INSERT ON notification_round
    WHEN (1) AND NOT EXISTS(SELECT 1 FROM notification_occurrence WHERE semantic='round_completed' AND source_type='round' AND source_id=NEW.id AND source_revision=1)
    BEGIN
      UPDATE notification_change_clock SET current_sequence=current_sequence+1 WHERE singleton=1;
      INSERT INTO notification_episode(id,aggregation_key,recipient_user_id,kind,camp_id,subject_id,version,attention_revision,created_change_sequence,last_change_sequence,sort_at,created_at,updated_at)
      SELECT lower(hex(randomblob(16))), 'round'||':local_user:'||NEW.id,'local_user','round',NEW.camp_id,NEW.id,0,0,current_sequence,current_sequence,NEW.created_at,NEW.created_at,NEW.created_at FROM notification_change_clock WHERE singleton=1
      ON CONFLICT(aggregation_key) DO NOTHING;
      INSERT INTO notification_occurrence(id,episode_id,recipient_user_id,semantic,source_type,source_id,source_revision,camp_id,camp_turn_id,agent_run_id,source_message_id,business_status,admitted_episode_version,admitted_attention_revision,admitted_change_sequence,occurred_at)
      SELECT lower(hex(randomblob(16))),e.id,'local_user','round_completed','round',NEW.id,1,NEW.camp_id,NULL,NEW.last_agent_run_id,NEW.source_message_id,NULL,e.version+1,e.attention_revision+1,c.current_sequence,NEW.created_at
      FROM notification_episode e JOIN notification_change_clock c ON c.singleton=1 WHERE e.aggregation_key='round'||':local_user:'||NEW.id;
    END;

CREATE TRIGGER notification_round_publication AFTER INSERT ON event_log
WHEN NEW.entity_type='camp_message' AND NEW.event_type IN ('camp_message.sent','camp_message.public_a2a_sent')
BEGIN
    INSERT OR IGNORE INTO notification_round_probe
    SELECT source_agent_run_id FROM camp_message WHERE id=NEW.entity_id AND source_agent_run_id IS NOT NULL;
END;

CREATE TRIGGER notification_round_run_terminal AFTER UPDATE OF status ON agent_run
WHEN NEW.invocation_kind='batch' AND NEW.status='succeeded' AND OLD.status<>'succeeded'
BEGIN INSERT OR IGNORE INTO notification_round_probe VALUES(NEW.id); END;

CREATE TRIGGER notification_single_chat_completion_satisfied
            AFTER INSERT ON conversation_message
            WHEN NEW.author_type = 'user' AND NEW.author_id = 'local_user'
              AND EXISTS(SELECT 1 FROM conversation WHERE id = NEW.conversation_id AND kind = 'single_chat')
            BEGIN
                UPDATE notification_occurrence_disposition
                SET satisfied_at = NEW.created_at, updated_at = NEW.created_at
                WHERE satisfied_at IS NULL AND occurrence_id IN (
                    SELECT occurrence.id FROM notification_occurrence AS occurrence
                    JOIN agent_run ON agent_run.camp_turn_id = occurrence.camp_turn_id
                    WHERE occurrence.semantic = 'turn_completed'
                      AND agent_run.destination_conversation_id = NEW.conversation_id
                      AND occurrence.occurred_at <= NEW.created_at
                );
            END;

CREATE TRIGGER notification_single_chat_failure
        AFTER UPDATE OF status ON agent_run
        WHEN NEW.status IN ('failed', 'cancelled') AND OLD.status NOT IN ('succeeded','failed','cancelled') AND NEW.invocation_kind='single_chat'
          AND COALESCE(NEW.camp_id,(SELECT camp_id FROM camp_turn WHERE id=NEW.camp_turn_id),(SELECT camp_id FROM conversation WHERE id=NEW.destination_conversation_id)) IS NOT NULL
          AND ((NEW.invocation_kind='batch' AND NEW.camp_turn_id IS NULL)
            OR NEW.invocation_kind='single_chat' OR (CASE
        WHEN NEW.cancel_reason_code IN ('app_shutdown_cancel_all','planned_shutdown_cancelled')
          OR NEW.terminal_reason_code='planned_shutdown_cancelled' THEN 'app_shutdown'
        WHEN NEW.cancel_reason_code = 'core_restarted' OR NEW.last_error_code = 'accepted_input_outcome_unknown' THEN 'execution_lost'
        ELSE NULL END) IS NOT NULL)
          AND (NEW.status='failed' OR NEW.cancel_requested_at IS NULL OR (CASE
        WHEN NEW.cancel_reason_code IN ('app_shutdown_cancel_all','planned_shutdown_cancelled')
          OR NEW.terminal_reason_code='planned_shutdown_cancelled' THEN 'app_shutdown'
        WHEN NEW.cancel_reason_code = 'core_restarted' OR NEW.last_error_code = 'accepted_input_outcome_unknown' THEN 'execution_lost'
        ELSE NULL END) IS NOT NULL)
          AND (NEW.invocation_kind<>'single_chat' OR NEW.cancel_requested_at IS NULL OR (CASE
        WHEN NEW.cancel_reason_code IN ('app_shutdown_cancel_all','planned_shutdown_cancelled')
          OR NEW.terminal_reason_code='planned_shutdown_cancelled' THEN 'app_shutdown'
        WHEN NEW.cancel_reason_code = 'core_restarted' OR NEW.last_error_code = 'accepted_input_outcome_unknown' THEN 'execution_lost'
        ELSE NULL END) IS NOT NULL)
          AND NOT EXISTS(SELECT 1 FROM notification_occurrence
            WHERE source_type='agent_run' AND source_id=NEW.id
              AND semantic IN ('turn_failed','turn_incomplete','run_stopped'))
        BEGIN
          UPDATE notification_change_clock SET current_sequence=current_sequence+1 WHERE singleton=1;
          INSERT INTO notification_episode(id,aggregation_key,recipient_user_id,kind,camp_id,
            agent_run_id,subject_id,version,attention_revision,created_change_sequence,last_change_sequence,sort_at,created_at,updated_at)
          SELECT lower(hex(randomblob(16))),CASE WHEN NEW.invocation_kind='single_chat' THEN 'single_chat:local_user:' ELSE 'agent-run:local_user:' END || NEW.id,'local_user',
            CASE WHEN NEW.invocation_kind='single_chat' THEN 'single_chat' ELSE 'collaboration' END,
            COALESCE(NEW.camp_id,(SELECT camp_id FROM camp_turn WHERE id=NEW.camp_turn_id),(SELECT camp_id FROM conversation WHERE id=NEW.destination_conversation_id)),NEW.id,CASE WHEN NEW.invocation_kind='single_chat' THEN NEW.id ELSE NULL END,
            0,0,current_sequence,current_sequence,COALESCE(NEW.ended_at,NEW.updated_at),
            COALESCE(NEW.ended_at,NEW.updated_at),COALESCE(NEW.ended_at,NEW.updated_at)
          FROM notification_change_clock WHERE singleton=1 ON CONFLICT(aggregation_key) DO NOTHING;
          INSERT INTO notification_occurrence(id,episode_id,recipient_user_id,semantic,
            source_type,source_id,source_revision,camp_id,agent_run_id,interruption_kind,
            admitted_episode_version,admitted_attention_revision,admitted_change_sequence,occurred_at)
          SELECT lower(hex(randomblob(16))),e.id,'local_user',CASE WHEN NEW.status='failed' THEN 'turn_failed'
        WHEN NEW.cancel_requested_at IS NOT NULL THEN 'run_stopped' ELSE 'turn_incomplete' END,'agent_run',NEW.id,1,
            COALESCE(NEW.camp_id,(SELECT camp_id FROM camp_turn WHERE id=NEW.camp_turn_id),(SELECT camp_id FROM conversation WHERE id=NEW.destination_conversation_id)),NEW.id,CASE
        WHEN NEW.cancel_reason_code IN ('app_shutdown_cancel_all','planned_shutdown_cancelled')
          OR NEW.terminal_reason_code='planned_shutdown_cancelled' THEN 'app_shutdown'
        WHEN NEW.cancel_reason_code = 'core_restarted' OR NEW.last_error_code = 'accepted_input_outcome_unknown' THEN 'execution_lost'
        ELSE NULL END,e.version+1,e.attention_revision+1,c.current_sequence,
            COALESCE(NEW.ended_at,NEW.updated_at)
          FROM notification_episode e JOIN notification_change_clock c ON c.singleton=1
          WHERE e.aggregation_key=CASE WHEN NEW.invocation_kind='single_chat' THEN 'single_chat:local_user:' ELSE 'agent-run:local_user:' END || NEW.id;
        END;

CREATE TRIGGER notification_single_chat_reply AFTER UPDATE OF status, final_conversation_message_id ON agent_run
    WHEN (NEW.invocation_kind='single_chat' AND NEW.status='succeeded' AND NEW.final_conversation_message_id IS NOT NULL) AND NOT EXISTS(SELECT 1 FROM notification_occurrence WHERE semantic='single_chat_reply' AND source_type='single_chat_message' AND source_id=NEW.final_conversation_message_id AND source_revision=1)
    BEGIN
      UPDATE notification_change_clock SET current_sequence=current_sequence+1 WHERE singleton=1;
      INSERT INTO notification_episode(id,aggregation_key,recipient_user_id,kind,camp_id,subject_id,version,attention_revision,created_change_sequence,last_change_sequence,sort_at,created_at,updated_at)
      SELECT lower(hex(randomblob(16))), 'single_chat'||':local_user:'||NEW.final_conversation_message_id,'local_user','single_chat',(SELECT camp_id FROM conversation WHERE id=NEW.destination_conversation_id),NEW.final_conversation_message_id,0,0,current_sequence,current_sequence,NEW.ended_at,NEW.ended_at,NEW.ended_at FROM notification_change_clock WHERE singleton=1
      ON CONFLICT(aggregation_key) DO NOTHING;
      INSERT INTO notification_occurrence(id,episode_id,recipient_user_id,semantic,source_type,source_id,source_revision,camp_id,camp_turn_id,agent_run_id,source_message_id,business_status,admitted_episode_version,admitted_attention_revision,admitted_change_sequence,occurred_at)
      SELECT lower(hex(randomblob(16))),e.id,'local_user','single_chat_reply','single_chat_message',NEW.final_conversation_message_id,1,(SELECT camp_id FROM conversation WHERE id=NEW.destination_conversation_id),NEW.camp_turn_id,NEW.id,NULL,NULL,e.version+1,e.attention_revision+1,c.current_sequence,NEW.ended_at
      FROM notification_episode e JOIN notification_change_clock c ON c.singleton=1 WHERE e.aggregation_key='single_chat'||':local_user:'||NEW.final_conversation_message_id;
    END;

CREATE TRIGGER notification_single_chat_source_ended
            AFTER UPDATE OF ended_at ON conversation
            WHEN NEW.kind = 'single_chat' AND OLD.ended_at IS NULL AND NEW.ended_at IS NOT NULL
            BEGIN
                UPDATE notification_occurrence_disposition
                SET resolved_at = NEW.ended_at, updated_at = NEW.ended_at
                WHERE resolved_at IS NULL AND occurrence_id IN (
                    SELECT occurrence.id FROM notification_occurrence AS occurrence
                    LEFT JOIN approval ON approval.id = occurrence.approval_id
                    LEFT JOIN action_execution ON action_execution.id = approval.action_id
                    JOIN agent_run ON agent_run.camp_turn_id = occurrence.camp_turn_id
                       OR agent_run.id = action_execution.agent_run_id OR agent_run.id = occurrence.agent_run_id
                    WHERE agent_run.destination_conversation_id = NEW.id
                );
            END;

CREATE TRIGGER notification_user_mention_occurrence
            AFTER INSERT ON camp_message
            WHEN NEW.author_type = 'agent'
              AND NEW.structured_content_json IS NOT NULL
              AND json_valid(NEW.structured_content_json)
              AND EXISTS (
                  SELECT 1 FROM json_each(NEW.structured_content_json)
                  WHERE json_extract(value, '$.kind') = 'current_user_mention'
                    AND json_extract(value, '$.userId') = 'local_user'
              )
            BEGIN
                UPDATE notification_change_clock
                SET current_sequence = current_sequence + 1 WHERE singleton = 1;

                INSERT INTO notification_episode(
                    id, aggregation_key, recipient_user_id, kind, camp_id,
                    camp_turn_id, source_message_id, approval_generation,
                    version, attention_revision, created_change_sequence,
                    last_change_sequence, sort_at, created_at, updated_at
                ) VALUES (
                    lower(hex(randomblob(16))),
                    CASE WHEN NEW.camp_turn_id IS NOT NULL
                         THEN 'turn:local_user:' || NEW.camp_turn_id
                         ELSE 'message:local_user:' || NEW.id END,
                    'local_user',
                    CASE WHEN NEW.camp_turn_id IS NOT NULL
                         THEN 'collaboration' ELSE 'message' END,
                    NEW.camp_id, NEW.camp_turn_id,
                    CASE WHEN NEW.camp_turn_id IS NULL THEN NEW.id ELSE NULL END,
                    NULL, 0, 0,
                    (SELECT current_sequence FROM notification_change_clock WHERE singleton = 1),
                    (SELECT current_sequence FROM notification_change_clock WHERE singleton = 1),
                    NEW.created_at, NEW.created_at, NEW.created_at
                ) ON CONFLICT(aggregation_key) DO NOTHING;

                INSERT INTO notification_occurrence(
                    id, episode_id, recipient_user_id, semantic,
                    source_type, source_id, source_revision, camp_id,
                    camp_turn_id, source_message_id, approval_id,
                    admitted_episode_version, admitted_attention_revision,
                    admitted_change_sequence, occurred_at
                )
                SELECT lower(hex(randomblob(16))), episode.id, 'local_user',
                       'user_mention', 'camp_message', NEW.id, NEW.version, NEW.camp_id,
                       NEW.camp_turn_id, NEW.id, NULL, episode.version + 1,
                       episode.attention_revision + 1,
                       clock.current_sequence, NEW.created_at
                FROM notification_episode AS episode
                JOIN notification_change_clock AS clock ON clock.singleton = 1
                WHERE episode.aggregation_key = CASE WHEN NEW.camp_turn_id IS NOT NULL
                    THEN 'turn:local_user:' || NEW.camp_turn_id
                    ELSE 'message:local_user:' || NEW.id END
                ON CONFLICT(
                    recipient_user_id, semantic, source_type, source_id, source_revision
                ) DO NOTHING;
            END;

CREATE TRIGGER pending_camp_draft_activated
        AFTER UPDATE OF activation_state ON camp WHEN NEW.activation_state = 'active'
        BEGIN DELETE FROM pending_camp_draft_presence WHERE camp_id=NEW.id; END;

CREATE TRIGGER pi_managed_input_receipt_delete_guard
            BEFORE DELETE ON pi_managed_input_receipt
            WHEN EXISTS(
                SELECT 1 FROM runtime_input_delivery AS delivery
                WHERE delivery.id = OLD.runtime_input_delivery_id
            )
            BEGIN
                SELECT RAISE(ABORT, 'Pi managed input receipt is immutable');
            END;

CREATE TRIGGER pi_managed_input_receipt_update_guard
            BEFORE UPDATE ON pi_managed_input_receipt
            BEGIN
                SELECT RAISE(ABORT, 'Pi managed input receipt is immutable');
            END;

CREATE TRIGGER runtime_input_delivery_redelivery_metadata_insert
                BEFORE INSERT ON runtime_input_delivery
                WHEN NOT (
                    (NEW.bootstrap_redelivery_present = 0
                        AND NEW.bootstrap_redelivery_revision IS NULL
                        AND NEW.bootstrap_redelivery_evidence_id IS NULL
                        AND NEW.bootstrap_redelivery_envelope_version IS NULL
                        AND NEW.bootstrap_redelivery_formatter_version IS NULL)
                    OR
                    (NEW.bootstrap_redelivery_present = 1
                        AND NEW.bootstrap_redelivery_revision IS NOT NULL
                        AND NEW.bootstrap_redelivery_evidence_id IS NOT NULL
                        AND NEW.bootstrap_redelivery_envelope_version IS NOT NULL
                        AND NEW.bootstrap_redelivery_formatter_version IS NOT NULL)
                )
                BEGIN
                    SELECT RAISE(ABORT, 'invalid Bootstrap Redelivery delivery metadata');
                END;

CREATE TRIGGER runtime_input_delivery_redelivery_metadata_update
                BEFORE UPDATE OF
                    bootstrap_redelivery_present,
                    bootstrap_redelivery_revision,
                    bootstrap_redelivery_evidence_id,
                    bootstrap_redelivery_envelope_version,
                    bootstrap_redelivery_formatter_version
                ON runtime_input_delivery
                WHEN NOT (
                    (NEW.bootstrap_redelivery_present = 0
                        AND NEW.bootstrap_redelivery_revision IS NULL
                        AND NEW.bootstrap_redelivery_evidence_id IS NULL
                        AND NEW.bootstrap_redelivery_envelope_version IS NULL
                        AND NEW.bootstrap_redelivery_formatter_version IS NULL)
                    OR
                    (NEW.bootstrap_redelivery_present = 1
                        AND NEW.bootstrap_redelivery_revision IS NOT NULL
                        AND NEW.bootstrap_redelivery_evidence_id IS NOT NULL
                        AND NEW.bootstrap_redelivery_envelope_version IS NOT NULL
                        AND NEW.bootstrap_redelivery_formatter_version IS NOT NULL)
                )
                BEGIN
                    SELECT RAISE(ABORT, 'invalid Bootstrap Redelivery delivery metadata');
                END;

CREATE TRIGGER single_chat_composer_draft_scope_insert
                BEFORE INSERT ON single_chat_composer_draft
                WHEN NOT EXISTS(
                    SELECT 1 FROM conversation
                    WHERE conversation.id = NEW.conversation_id
                      AND conversation.kind = 'single_chat'
                      AND conversation.ended_at IS NULL
                )
                BEGIN
                    SELECT RAISE(ABORT,
                        'Single Chat Composer Draft requires an active Single Chat');
                END;

CREATE TRIGGER thread_team_bootstrap_immutable BEFORE UPDATE ON thread_team_bootstrap
                BEGIN SELECT RAISE(ABORT, 'Thread startup text is immutable'); END;

CREATE TRIGGER camp_delivery_source_immutable
        BEFORE UPDATE OF source_kind,message_id ON camp_message_delivery
        WHEN NEW.source_kind IS NOT OLD.source_kind OR NEW.message_id IS NOT OLD.message_id
        BEGIN SELECT RAISE(ABORT, 'Delivery source is immutable'); END;

CREATE TRIGGER notification_round_delivery_terminal AFTER UPDATE OF status ON camp_message_delivery
WHEN NEW.status='settled' AND OLD.status<>'settled' AND NEW.claimed_agent_run_id IS NOT NULL
BEGIN INSERT OR IGNORE INTO notification_round_probe VALUES(NEW.claimed_agent_run_id);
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
         ) WHERE run_id IS NOT NULL; END;

CREATE TRIGGER single_chat_pending_input_scope_insert
                BEFORE INSERT ON single_chat_pending_input
                WHEN (NEW.thread_id IS NULL AND NOT EXISTS(
                    SELECT 1 FROM conversation
                    WHERE conversation.id = NEW.conversation_id
                      AND conversation.kind = 'single_chat'
                      AND conversation.ended_at IS NULL
                ))
                  OR (NEW.thread_id IS NOT NULL AND NOT EXISTS(
                        SELECT 1 FROM camp WHERE id=NEW.thread_id AND conversation_shape='one_on_one'
                            AND activation_state='active' AND archived_at IS NULL AND deletion_operation_id IS NULL))
                BEGIN
                    SELECT RAISE(ABORT,
                        'Single Chat Pending Input requires an active Single Chat');
                END;

CREATE TRIGGER host_project_directory_insert AFTER INSERT ON host_project_directory
BEGIN
    UPDATE host_project_preferences SET revision = revision + 1 WHERE singleton = 1;
END;

CREATE TRIGGER host_project_directory_update AFTER UPDATE ON host_project_directory
BEGIN
    UPDATE host_project_preferences SET revision = revision + 1 WHERE singleton = 1;
END;

CREATE TRIGGER host_project_on_thread_activation
AFTER UPDATE OF activation_state, last_message_sequence ON camp
WHEN NEW.project_binding_kind = 'directory'
    AND NEW.activation_state = 'active'
    AND (OLD.activation_state = 'pending'
         OR (OLD.last_message_sequence = 0 AND NEW.last_message_sequence > 0))
    AND NOT EXISTS(SELECT 1 FROM host_project_directory WHERE project_path = NEW.project_path)
BEGIN
    INSERT INTO host_project_directory(project_path, sort_index)
    VALUES(NEW.project_path, (SELECT COALESCE(MAX(sort_index), 0) + 1 FROM host_project_directory))
    ON CONFLICT(project_path) DO NOTHING;
END;

CREATE TRIGGER host_project_on_private_message
AFTER INSERT ON conversation_message
WHEN NEW.source_camp_message_id IS NULL
BEGIN
    INSERT INTO host_project_directory(project_path, sort_index)
    SELECT camp.project_path, (SELECT COALESCE(MAX(sort_index), 0) + 1 FROM host_project_directory)
    FROM conversation JOIN camp ON camp.id = conversation.camp_id
    WHERE conversation.id = NEW.conversation_id AND camp.project_binding_kind = 'directory'
        AND camp.activation_state = 'active'
        AND NOT EXISTS(SELECT 1 FROM host_project_directory WHERE project_path = camp.project_path)
    ON CONFLICT(project_path) DO NOTHING;
END;

CREATE TRIGGER context_directory_mode_immutable BEFORE UPDATE OF live_history_directory ON context_manifest
            WHEN NEW.live_history_directory <> OLD.live_history_directory
            BEGIN SELECT RAISE(ABORT, 'history directory mode is fixed at creation'); END;

CREATE TRIGGER context_directory_mode_insert BEFORE INSERT ON context_manifest
            WHEN NEW.live_history_directory NOT IN (0,1)
            BEGIN SELECT RAISE(ABORT, 'invalid history directory mode'); END;

CREATE TRIGGER context_live_directory_no_snapshot BEFORE INSERT ON context_manifest_history_camp
            WHEN EXISTS(SELECT 1 FROM context_manifest WHERE id=NEW.context_manifest_id AND live_history_directory=1)
            BEGIN SELECT RAISE(ABORT, 'live history directory cannot persist a snapshot'); END;

CREATE TRIGGER context_manifest_source_immutable BEFORE UPDATE OF source_delivery_id ON context_manifest BEGIN SELECT RAISE(ABORT,'Manifest source is immutable'); END;

CREATE TRIGGER context_manifest_version_immutable
                BEFORE UPDATE OF context_manifest_version, formatter_version,
                                 run_facts_schema_version,
                                 camp_attachment_view_receipt_version,
                                 camp_attachment_view_receipt_json,
                                 camp_attachment_view_receipt_digest
                ON context_manifest
                BEGIN
                    SELECT RAISE(ABORT, 'ContextManifest version evidence is immutable');
                END;

CREATE TRIGGER pi_managed_input_receipt_insert_guard
            BEFORE INSERT ON pi_managed_input_receipt
            WHEN NOT EXISTS(
                SELECT 1
                FROM runtime_input_delivery AS delivery
                JOIN context_manifest AS manifest
                  ON manifest.id = delivery.context_manifest_id
                JOIN native_session_bootstrap_evidence AS bootstrap
                  ON bootstrap.id = manifest.bootstrap_evidence_id
                WHERE delivery.id = NEW.runtime_input_delivery_id
                  AND delivery.agent_run_id = NEW.agent_run_id
                  AND delivery.execution_epoch = NEW.execution_epoch
                  AND delivery.native_binding_id = NEW.native_binding_id
                  AND delivery.native_binding_generation = NEW.native_binding_generation
                  AND delivery.status IN ('prepared', 'delivery_unknown')
                  AND delivery.dispatch_started_at IS NOT NULL
                  AND bootstrap.native_binding_id = delivery.native_binding_id
                  AND bootstrap.native_binding_generation = delivery.native_binding_generation
                  AND bootstrap.delivery_mode = 'managed_system_prompt'
            )
            BEGIN
                SELECT RAISE(ABORT, 'invalid Pi managed input receipt target');
            END;

CREATE TRIGGER runtime_input_source_immutable BEFORE UPDATE OF input_kind,input_sequence,context_manifest_id ON runtime_input_delivery BEGIN SELECT RAISE(ABORT,'Runtime input source is immutable'); END;

CREATE TRIGGER runtime_input_source_insert BEFORE INSERT ON runtime_input_delivery
                WHEN NOT EXISTS(SELECT 1 FROM context_manifest m WHERE m.id=NEW.context_manifest_id AND m.agent_run_id=NEW.agent_run_id
                    AND ((m.source_delivery_id IS NULL AND NEW.input_kind='start' AND NEW.input_sequence=0)
                    OR (m.source_delivery_id IS NOT NULL AND NEW.input_kind='steer' AND NEW.input_sequence>0
                        AND EXISTS(SELECT 1 FROM camp_message_delivery d WHERE d.id=m.source_delivery_id AND d.claimed_agent_run_id=NEW.agent_run_id AND d.target_execution_epoch=NEW.execution_epoch AND d.status='claimed'))))
                BEGIN SELECT RAISE(ABORT,'Runtime input source does not match its Manifest'); END;

CREATE TRIGGER agent_run_input_context_projection_immutable
                BEFORE UPDATE OF context_manifest_version,
                                 default_recipient_display_name
                ON agent_run_input
                WHEN NEW.context_manifest_version IS NOT OLD.context_manifest_version
                  OR NEW.default_recipient_display_name
                     IS NOT OLD.default_recipient_display_name
                BEGIN
                    SELECT RAISE(
                        ABORT,
                        'AgentRunInput context projection snapshot is immutable'
                    );
                END;

CREATE TRIGGER agent_run_input_delivery_owner
    BEFORE INSERT ON agent_run_input WHEN EXISTS (
        SELECT 1 FROM agent_run_input WHERE delivery_id=NEW.delivery_id
    ) BEGIN SELECT RAISE(ABORT, 'Delivery already has a frozen input'); END;

CREATE TRIGGER notification_round_check AFTER INSERT ON notification_round_probe
BEGIN
    INSERT INTO notification_round(id,camp_id,last_agent_run_id,source_message_id,run_ids_json,created_at)
    SELECT root_id,camp_id,NEW.agent_run_id,source_message_id,run_ids_json,strftime('%Y-%m-%dT%H:%M:%fZ','now')
    FROM (
      WITH RECURSIVE component(kind,id) AS (
        SELECT 'run',NEW.agent_run_id
        UNION
        SELECT 'message',i.message_id FROM component c JOIN agent_run_input i ON c.kind='run' AND i.agent_run_id=c.id
        UNION
        SELECT 'run',i.agent_run_id FROM component c JOIN agent_run_input i ON c.kind='message' AND i.message_id=c.id
        UNION
        SELECT 'message',m.id FROM component c JOIN camp_message m ON c.kind='run' AND m.source_agent_run_id=c.id
          WHERE m.camp_id=(SELECT camp_id FROM agent_run WHERE id=NEW.agent_run_id)
        UNION
        SELECT 'run',m.source_agent_run_id FROM component c JOIN camp_message m ON c.kind='message' AND m.id=c.id
          JOIN agent_run r ON r.id=m.source_agent_run_id AND r.camp_id=m.camp_id AND r.invocation_kind='batch'
      ), messages AS (SELECT m.* FROM camp_message m JOIN component c ON c.kind='message' AND c.id=m.id),
      runs AS (SELECT r.* FROM agent_run r JOIN component c ON c.kind='run' AND c.id=r.id)
      SELECT COALESCE((SELECT min(id) FROM messages WHERE author_type IN ('user','external_principal')), (SELECT min(id) FROM messages WHERE origin_camp_id IS NOT NULL)) AS root_id,
        (SELECT camp_id FROM agent_run WHERE id=NEW.agent_run_id) AS camp_id,
        (SELECT id FROM messages WHERE author_type='agent' AND tombstoned_at IS NULL ORDER BY sequence DESC LIMIT 1) AS source_message_id,
        (SELECT json_group_array(id) FROM (SELECT id FROM runs ORDER BY id)) AS run_ids_json
      WHERE EXISTS(SELECT 1 FROM runs)
        AND NOT EXISTS(SELECT 1 FROM runs WHERE status<>'succeeded' OR invocation_kind<>'batch')
        AND NOT EXISTS(SELECT 1 FROM camp_message_delivery d JOIN messages m ON m.id=d.message_id WHERE d.status<>'settled')
        AND NOT EXISTS(SELECT 1 FROM messages m WHERE m.tombstoned_at IS NOT NULL
          OR NOT EXISTS(SELECT 1 FROM event_log e WHERE e.entity_id=m.id AND e.entity_type='camp_message' AND e.event_type IN ('camp_message.sent','camp_message.public_a2a_sent')))
    ) WHERE root_id IS NOT NULL AND camp_id IS NOT NULL
    ON CONFLICT(id) DO NOTHING;
    DELETE FROM notification_round_probe WHERE agent_run_id=NEW.agent_run_id;
END;

CREATE TRIGGER context_manifest_v40_only_insert BEFORE INSERT ON context_manifest WHEN NOT ((NEW.source_delivery_id IS NULL AND NEW.context_manifest_version = 54 AND NEW.formatter_version = 54 AND NEW.run_facts_schema_version = 16 AND NEW.context_delivery_profile_version = 16 AND EXISTS(SELECT 1 FROM agent_run r WHERE r.id=NEW.agent_run_id AND r.invocation_kind<>'batch')) OR (NEW.source_delivery_id IS NOT NULL AND NEW.context_manifest_version = 53
    AND NEW.formatter_version=NEW.context_manifest_version AND NEW.run_facts_schema_version=17 AND NEW.context_delivery_profile_version=15
    AND EXISTS(SELECT 1 FROM camp_message_delivery d JOIN camp_message m ON m.id=d.message_id
        JOIN agent_run r ON r.id=d.claimed_agent_run_id WHERE d.id=NEW.source_delivery_id
        AND d.status='claimed' AND d.requested_mode='steer' AND m.author_type IN ('user','agent')
        AND r.id=NEW.agent_run_id AND r.invocation_kind='batch' AND r.execution_epoch=d.target_execution_epoch
        AND r.status IN ('running','waiting') AND r.cancel_requested_at IS NULL
        AND json_array_length(NEW.raw_message_refs_json)=1 AND json_extract(NEW.raw_message_refs_json,'$[0].entityId')=m.id)) OR (NEW.source_delivery_id IS NULL AND (NEW.context_manifest_version = 53 AND NEW.formatter_version = 53
                 AND NEW.run_facts_schema_version = 17 AND NEW.context_delivery_profile_version = 15
                 AND EXISTS(SELECT 1 FROM agent_run AS run
                            WHERE run.id = NEW.agent_run_id AND run.invocation_kind = 'batch'
                              AND run.claim_previous_public_boundary_sequence IS NOT NULL
                              AND run.claim_has_additional_public_messages IS NOT NULL)
                 AND EXISTS(SELECT 1 FROM agent_run_input AS input
                            WHERE input.agent_run_id = NEW.agent_run_id
                              AND input.context_manifest_version = 53)
                 AND NOT EXISTS(SELECT 1 FROM agent_run_input AS input
                                WHERE input.agent_run_id = NEW.agent_run_id
                                  AND input.context_manifest_version IS NOT 53))) OR (NEW.source_delivery_id IS NULL AND NEW.context_manifest_version = 52 AND NEW.formatter_version = 52 AND NEW.run_facts_schema_version = 16 AND NEW.context_delivery_profile_version = 16 AND EXISTS(SELECT 1 FROM agent_run r WHERE r.id=NEW.agent_run_id AND r.invocation_kind<>'batch')) OR (NEW.source_delivery_id IS NOT NULL AND NEW.context_manifest_version = 51
    AND NEW.formatter_version=NEW.context_manifest_version AND NEW.run_facts_schema_version=17 AND NEW.context_delivery_profile_version=15
    AND EXISTS(SELECT 1 FROM camp_message_delivery d JOIN camp_message m ON m.id=d.message_id
        JOIN agent_run r ON r.id=d.claimed_agent_run_id WHERE d.id=NEW.source_delivery_id
        AND d.status='claimed' AND d.requested_mode='steer' AND m.author_type IN ('user','agent')
        AND r.id=NEW.agent_run_id AND r.invocation_kind='batch' AND r.execution_epoch=d.target_execution_epoch
        AND r.status IN ('running','waiting') AND r.cancel_requested_at IS NULL
        AND json_array_length(NEW.raw_message_refs_json)=1 AND json_extract(NEW.raw_message_refs_json,'$[0].entityId')=m.id)) OR (NEW.source_delivery_id IS NULL AND (NEW.context_manifest_version = 51 AND NEW.formatter_version = 51
                 AND NEW.run_facts_schema_version = 17 AND NEW.context_delivery_profile_version = 15
                 AND EXISTS(SELECT 1 FROM agent_run AS run
                            WHERE run.id = NEW.agent_run_id AND run.invocation_kind = 'batch'
                              AND run.claim_previous_public_boundary_sequence IS NOT NULL
                              AND run.claim_has_additional_public_messages IS NOT NULL)
                 AND EXISTS(SELECT 1 FROM agent_run_input AS input
                            WHERE input.agent_run_id = NEW.agent_run_id
                              AND input.context_manifest_version = 51)
                 AND NOT EXISTS(SELECT 1 FROM agent_run_input AS input
                                WHERE input.agent_run_id = NEW.agent_run_id
                                  AND input.context_manifest_version IS NOT 51))) OR (NEW.source_delivery_id IS NOT NULL AND NEW.context_manifest_version = 50
    AND NEW.formatter_version=NEW.context_manifest_version AND NEW.run_facts_schema_version=17 AND NEW.context_delivery_profile_version=15
    AND EXISTS(SELECT 1 FROM camp_message_delivery d JOIN camp_message m ON m.id=d.message_id
        JOIN agent_run r ON r.id=d.claimed_agent_run_id WHERE d.id=NEW.source_delivery_id
        AND d.status='claimed' AND d.requested_mode='steer' AND m.author_type IN ('user','agent')
        AND r.id=NEW.agent_run_id AND r.invocation_kind='batch' AND r.execution_epoch=d.target_execution_epoch
        AND r.status IN ('running','waiting') AND r.cancel_requested_at IS NULL
        AND json_array_length(NEW.raw_message_refs_json)=1 AND json_extract(NEW.raw_message_refs_json,'$[0].entityId')=m.id)) OR (NEW.source_delivery_id IS NULL AND (NEW.context_manifest_version = 50 AND NEW.formatter_version = 50
                 AND NEW.run_facts_schema_version = 17 AND NEW.context_delivery_profile_version = 15
                 AND EXISTS(SELECT 1 FROM agent_run AS run
                            WHERE run.id = NEW.agent_run_id AND run.invocation_kind = 'batch'
                              AND run.claim_previous_public_boundary_sequence IS NOT NULL
                              AND run.claim_has_additional_public_messages IS NOT NULL)
                 AND EXISTS(SELECT 1 FROM agent_run_input AS input
                            WHERE input.agent_run_id = NEW.agent_run_id
                              AND input.context_manifest_version = 50)
                 AND NOT EXISTS(SELECT 1 FROM agent_run_input AS input
                                WHERE input.agent_run_id = NEW.agent_run_id
                                  AND input.context_manifest_version IS NOT 50))) OR (NEW.source_delivery_id IS NOT NULL AND NEW.context_manifest_version = 49
    AND NEW.formatter_version=NEW.context_manifest_version AND NEW.run_facts_schema_version=17 AND NEW.context_delivery_profile_version=15
    AND EXISTS(SELECT 1 FROM camp_message_delivery d JOIN camp_message m ON m.id=d.message_id
        JOIN agent_run r ON r.id=d.claimed_agent_run_id WHERE d.id=NEW.source_delivery_id
        AND d.status='claimed' AND d.requested_mode='steer' AND m.author_type IN ('user','agent')
        AND r.id=NEW.agent_run_id AND r.invocation_kind='batch' AND r.execution_epoch=d.target_execution_epoch
        AND r.status IN ('running','waiting') AND r.cancel_requested_at IS NULL
        AND json_array_length(NEW.raw_message_refs_json)=1 AND json_extract(NEW.raw_message_refs_json,'$[0].entityId')=m.id)) OR (NEW.source_delivery_id IS NULL AND (NEW.context_manifest_version = 49 AND NEW.formatter_version = 49
                 AND NEW.run_facts_schema_version = 17 AND NEW.context_delivery_profile_version = 15
                 AND EXISTS(SELECT 1 FROM agent_run AS run
                            WHERE run.id = NEW.agent_run_id AND run.invocation_kind = 'batch'
                              AND run.claim_previous_public_boundary_sequence IS NOT NULL
                              AND run.claim_has_additional_public_messages IS NOT NULL)
                 AND EXISTS(SELECT 1 FROM agent_run_input AS input
                            WHERE input.agent_run_id = NEW.agent_run_id
                              AND input.context_manifest_version = 49)
                 AND NOT EXISTS(SELECT 1 FROM agent_run_input AS input
                                WHERE input.agent_run_id = NEW.agent_run_id
                                  AND input.context_manifest_version IS NOT 49))) OR (NEW.source_delivery_id IS NULL AND NEW.context_manifest_version = 47 AND NEW.formatter_version = 47 AND NEW.run_facts_schema_version = 16 AND NEW.context_delivery_profile_version = 16 AND EXISTS(SELECT 1 FROM agent_run r WHERE r.id=NEW.agent_run_id AND r.invocation_kind<>'batch')) OR (NEW.source_delivery_id IS NOT NULL AND NEW.context_manifest_version = 48
    AND NEW.formatter_version=NEW.context_manifest_version AND NEW.run_facts_schema_version=17 AND NEW.context_delivery_profile_version=15
    AND EXISTS(SELECT 1 FROM camp_message_delivery d JOIN camp_message m ON m.id=d.message_id
        JOIN agent_run r ON r.id=d.claimed_agent_run_id WHERE d.id=NEW.source_delivery_id
        AND d.status='claimed' AND d.requested_mode='steer' AND m.author_type IN ('user','agent')
        AND r.id=NEW.agent_run_id AND r.invocation_kind='batch' AND r.execution_epoch=d.target_execution_epoch
        AND r.status IN ('running','waiting') AND r.cancel_requested_at IS NULL
        AND json_array_length(NEW.raw_message_refs_json)=1 AND json_extract(NEW.raw_message_refs_json,'$[0].entityId')=m.id)) OR (NEW.source_delivery_id IS NULL AND (NEW.context_manifest_version = 48 AND NEW.formatter_version = 48
                 AND NEW.run_facts_schema_version = 17 AND NEW.context_delivery_profile_version = 15
                 AND EXISTS(SELECT 1 FROM agent_run AS run
                            WHERE run.id = NEW.agent_run_id AND run.invocation_kind = 'batch'
                              AND run.claim_previous_public_boundary_sequence IS NOT NULL
                              AND run.claim_has_additional_public_messages IS NOT NULL)
                 AND EXISTS(SELECT 1 FROM agent_run_input AS input
                            WHERE input.agent_run_id = NEW.agent_run_id
                              AND input.context_manifest_version = 48)
                 AND NOT EXISTS(SELECT 1 FROM agent_run_input AS input
                                WHERE input.agent_run_id = NEW.agent_run_id
                                  AND input.context_manifest_version IS NOT 48))) OR (NEW.source_delivery_id IS NOT NULL AND NEW.context_manifest_version = 45
    AND NEW.formatter_version=NEW.context_manifest_version AND NEW.run_facts_schema_version=14 AND NEW.context_delivery_profile_version=15
    AND EXISTS(SELECT 1 FROM camp_message_delivery d JOIN camp_message m ON m.id=d.message_id
        JOIN agent_run r ON r.id=d.claimed_agent_run_id WHERE d.id=NEW.source_delivery_id
        AND d.status='claimed' AND d.requested_mode='steer' AND m.author_type IN ('user','agent')
        AND r.id=NEW.agent_run_id AND r.invocation_kind='batch' AND r.execution_epoch=d.target_execution_epoch
        AND r.status IN ('running','waiting') AND r.cancel_requested_at IS NULL
        AND json_array_length(NEW.raw_message_refs_json)=1 AND json_extract(NEW.raw_message_refs_json,'$[0].entityId')=m.id)) OR (NEW.source_delivery_id IS NULL AND (NEW.context_manifest_version = 45 AND NEW.formatter_version = 45
                 AND NEW.run_facts_schema_version = 14 AND NEW.context_delivery_profile_version = 15
                 AND EXISTS(SELECT 1 FROM agent_run AS run
                            WHERE run.id = NEW.agent_run_id AND run.invocation_kind = 'batch'
                              AND run.claim_previous_public_boundary_sequence IS NOT NULL
                              AND run.claim_has_additional_public_messages IS NOT NULL)
                 AND EXISTS(SELECT 1 FROM agent_run_input AS input
                            WHERE input.agent_run_id = NEW.agent_run_id
                              AND input.context_manifest_version = 45)
                 AND NOT EXISTS(SELECT 1 FROM agent_run_input AS input
                                WHERE input.agent_run_id = NEW.agent_run_id
                                  AND input.context_manifest_version IS NOT 45))) OR (NEW.source_delivery_id IS NULL AND NEW.context_manifest_version = 44 AND NEW.formatter_version = 44 AND NEW.run_facts_schema_version = 13 AND NEW.context_delivery_profile_version = 16 AND EXISTS(SELECT 1 FROM agent_run r WHERE r.id=NEW.agent_run_id AND r.invocation_kind<>'batch')) OR (NEW.source_delivery_id IS NOT NULL AND NEW.context_manifest_version = 43
    AND NEW.formatter_version=NEW.context_manifest_version AND NEW.run_facts_schema_version=11 AND NEW.context_delivery_profile_version=15
    AND EXISTS(SELECT 1 FROM camp_message_delivery d JOIN camp_message m ON m.id=d.message_id
        JOIN agent_run r ON r.id=d.claimed_agent_run_id WHERE d.id=NEW.source_delivery_id
        AND d.status='claimed' AND d.requested_mode='steer' AND m.author_type='user'
        AND r.id=NEW.agent_run_id AND r.invocation_kind='batch' AND r.execution_epoch=d.target_execution_epoch
        AND r.status IN ('running','waiting') AND r.cancel_requested_at IS NULL
        AND json_array_length(NEW.raw_message_refs_json)=1 AND json_extract(NEW.raw_message_refs_json,'$[0].entityId')=m.id)) OR (NEW.source_delivery_id IS NULL AND (NEW.context_manifest_version = 43 AND NEW.formatter_version = 43
                 AND NEW.run_facts_schema_version = 11 AND NEW.context_delivery_profile_version = 15
                 AND EXISTS(SELECT 1 FROM agent_run AS run
                            WHERE run.id = NEW.agent_run_id AND run.invocation_kind = 'batch'
                              AND run.claim_previous_public_boundary_sequence IS NOT NULL
                              AND run.claim_has_additional_public_messages IS NOT NULL)
                 AND EXISTS(SELECT 1 FROM agent_run_input AS input
                            WHERE input.agent_run_id = NEW.agent_run_id
                              AND input.context_manifest_version = 43)
                 AND NOT EXISTS(SELECT 1 FROM agent_run_input AS input
                                WHERE input.agent_run_id = NEW.agent_run_id
                                  AND input.context_manifest_version IS NOT 43))) OR (NEW.source_delivery_id IS NULL AND NEW.context_manifest_version = 42 AND NEW.formatter_version = 42 AND NEW.run_facts_schema_version = 13 AND NEW.context_delivery_profile_version = 16 AND EXISTS(SELECT 1 FROM agent_run r WHERE r.id=NEW.agent_run_id AND r.invocation_kind<>'batch')) OR (NEW.source_delivery_id IS NOT NULL AND NEW.context_manifest_version = 40
    AND NEW.formatter_version=NEW.context_manifest_version AND NEW.run_facts_schema_version=11 AND NEW.context_delivery_profile_version=15
    AND EXISTS(SELECT 1 FROM camp_message_delivery d JOIN camp_message m ON m.id=d.message_id
        JOIN agent_run r ON r.id=d.claimed_agent_run_id WHERE d.id=NEW.source_delivery_id
        AND d.status='claimed' AND d.requested_mode='steer' AND m.author_type='user'
        AND r.id=NEW.agent_run_id AND r.invocation_kind='batch' AND r.execution_epoch=d.target_execution_epoch
        AND r.status IN ('running','waiting') AND r.cancel_requested_at IS NULL
        AND json_array_length(NEW.raw_message_refs_json)=1 AND json_extract(NEW.raw_message_refs_json,'$[0].entityId')=m.id)) OR (NEW.source_delivery_id IS NULL AND ((NEW.context_manifest_version = 40 AND NEW.formatter_version = 40
                 AND NEW.run_facts_schema_version = 11 AND NEW.context_delivery_profile_version = 15
                 AND EXISTS(SELECT 1 FROM agent_run AS run
                            WHERE run.id = NEW.agent_run_id AND run.invocation_kind = 'batch'
                              AND run.claim_previous_public_boundary_sequence IS NOT NULL
                              AND run.claim_has_additional_public_messages IS NOT NULL)
                 AND EXISTS(SELECT 1 FROM agent_run_input AS input
                            WHERE input.agent_run_id = NEW.agent_run_id
                              AND input.context_manifest_version = 40)
                 AND NOT EXISTS(SELECT 1 FROM agent_run_input AS input
                                WHERE input.agent_run_id = NEW.agent_run_id
                                  AND input.context_manifest_version IS NOT 40)) OR (NEW.context_manifest_version = 41 AND NEW.formatter_version = 41 AND NEW.run_facts_schema_version = 12 AND NEW.context_delivery_profile_version = 16 AND EXISTS(SELECT 1 FROM agent_run r WHERE r.id=NEW.agent_run_id AND r.invocation_kind<>'batch')))) OR (NEW.source_delivery_id IS NOT NULL AND NEW.context_manifest_version IN (37,39)
    AND NEW.formatter_version=NEW.context_manifest_version AND NEW.run_facts_schema_version=10 AND NEW.context_delivery_profile_version=14
    AND EXISTS(SELECT 1 FROM camp_message_delivery d JOIN camp_message m ON m.id=d.message_id
        JOIN agent_run r ON r.id=d.claimed_agent_run_id WHERE d.id=NEW.source_delivery_id
        AND d.status='claimed' AND d.requested_mode='steer' AND m.author_type='user'
        AND r.id=NEW.agent_run_id AND r.invocation_kind='batch' AND r.execution_epoch=d.target_execution_epoch
        AND r.status IN ('running','waiting') AND r.cancel_requested_at IS NULL
        AND json_array_length(NEW.raw_message_refs_json)=1 AND json_extract(NEW.raw_message_refs_json,'$[0].entityId')=m.id)) OR (NEW.source_delivery_id IS NULL AND ((NEW.context_manifest_version = 37 AND NEW.formatter_version = 37
                 AND NEW.run_facts_schema_version = 10 AND NEW.context_delivery_profile_version = 14
                 AND EXISTS(SELECT 1 FROM agent_run AS run
                            WHERE run.id = NEW.agent_run_id AND run.invocation_kind = 'batch'
                              AND run.claim_previous_public_boundary_sequence IS NOT NULL
                              AND run.claim_has_additional_public_messages IS NOT NULL)
                 AND EXISTS(SELECT 1 FROM agent_run_input AS input
                            WHERE input.agent_run_id = NEW.agent_run_id
                              AND input.context_manifest_version = 37)
                 AND NOT EXISTS(SELECT 1 FROM agent_run_input AS input
                                WHERE input.agent_run_id = NEW.agent_run_id
                                  AND input.context_manifest_version IS NOT 37))
 OR
 (NEW.context_manifest_version = 38 AND NEW.formatter_version = 38
                 AND NEW.run_facts_schema_version = 9 AND NEW.context_delivery_profile_version = 13
                 AND EXISTS(SELECT 1 FROM agent_run AS run
                            WHERE run.id = NEW.agent_run_id AND run.invocation_kind = 'batch'
                              AND run.claim_previous_public_boundary_sequence IS NOT NULL
                              AND run.claim_has_additional_public_messages IS NOT NULL)
                 AND EXISTS(SELECT 1 FROM agent_run_input AS input
                            WHERE input.agent_run_id = NEW.agent_run_id
                              AND input.context_manifest_version = 38)
                 AND NOT EXISTS(SELECT 1 FROM agent_run_input AS input
                                WHERE input.agent_run_id = NEW.agent_run_id
                                  AND input.context_manifest_version IS NOT 38))
 OR
 (NEW.context_manifest_version = 39 AND NEW.formatter_version = 39
                 AND NEW.run_facts_schema_version = 10 AND NEW.context_delivery_profile_version = 14
                 AND EXISTS(SELECT 1 FROM agent_run AS run
                            WHERE run.id = NEW.agent_run_id AND run.invocation_kind = 'batch'
                              AND run.claim_previous_public_boundary_sequence IS NOT NULL
                              AND run.claim_has_additional_public_messages IS NOT NULL)
                 AND EXISTS(SELECT 1 FROM agent_run_input AS input
                            WHERE input.agent_run_id = NEW.agent_run_id
                              AND input.context_manifest_version = 39)
                 AND NOT EXISTS(SELECT 1 FROM agent_run_input AS input
                                WHERE input.agent_run_id = NEW.agent_run_id
                                  AND input.context_manifest_version IS NOT 39))
 OR
 (NEW.context_manifest_version = 37 AND NEW.formatter_version = 37 AND NEW.run_facts_schema_version = 6 AND NEW.context_delivery_profile_version = 12 AND EXISTS(SELECT 1 FROM agent_run AS run WHERE run.id=NEW.agent_run_id AND run.invocation_kind <> 'batch')) OR (NEW.context_manifest_version = 36 AND NEW.formatter_version = 36
                 AND NEW.run_facts_schema_version = 9 AND NEW.context_delivery_profile_version = 13
                 AND EXISTS(SELECT 1 FROM agent_run AS run
                            WHERE run.id = NEW.agent_run_id AND run.invocation_kind = 'batch'
                              AND run.claim_previous_public_boundary_sequence IS NOT NULL
                              AND run.claim_has_additional_public_messages IS NOT NULL)
                 AND EXISTS(SELECT 1 FROM agent_run_input AS input
                            WHERE input.agent_run_id = NEW.agent_run_id
                              AND input.context_manifest_version = 36)
                 AND NOT EXISTS(SELECT 1 FROM agent_run_input AS input
                                WHERE input.agent_run_id = NEW.agent_run_id
                                  AND input.context_manifest_version IS NOT 36))
 OR
(NEW.context_manifest_version = 34 AND NEW.formatter_version = 34
                 AND NEW.run_facts_schema_version = 9 AND NEW.context_delivery_profile_version = 11
                 AND EXISTS(SELECT 1 FROM agent_run AS run
                            WHERE run.id = NEW.agent_run_id AND run.invocation_kind = 'batch'
                              AND run.claim_previous_public_boundary_sequence IS NOT NULL
                              AND run.claim_has_additional_public_messages IS NOT NULL)
                 AND EXISTS(SELECT 1 FROM agent_run_input AS input
                            WHERE input.agent_run_id = NEW.agent_run_id
                              AND input.context_manifest_version = 34)
                 AND NOT EXISTS(SELECT 1 FROM agent_run_input AS input
                                WHERE input.agent_run_id = NEW.agent_run_id
                                  AND input.context_manifest_version IS NOT 34))
 OR
 (NEW.context_manifest_version = 35 AND NEW.formatter_version = 35 AND NEW.run_facts_schema_version = 6 AND NEW.context_delivery_profile_version = 12 AND EXISTS(SELECT 1 FROM agent_run AS run WHERE run.id=NEW.agent_run_id AND run.invocation_kind <> 'batch'))
 OR
(NEW.context_manifest_version = 33 AND NEW.formatter_version = 33
                 AND NEW.run_facts_schema_version = 9 AND NEW.context_delivery_profile_version = 10
                 AND EXISTS(SELECT 1 FROM agent_run AS run
                            WHERE run.id = NEW.agent_run_id AND run.invocation_kind = 'batch'
                              AND run.claim_previous_public_boundary_sequence IS NOT NULL
                              AND run.claim_has_additional_public_messages IS NOT NULL)
                 AND EXISTS(SELECT 1 FROM agent_run_input AS input
                            WHERE input.agent_run_id = NEW.agent_run_id
                              AND input.context_manifest_version = 33)
                 AND NOT EXISTS(SELECT 1 FROM agent_run_input AS input
                                WHERE input.agent_run_id = NEW.agent_run_id
                                  AND input.context_manifest_version IS NOT 33))
 OR
(NEW.context_manifest_version = 32 AND NEW.formatter_version = 32
                 AND NEW.run_facts_schema_version = 9 AND NEW.context_delivery_profile_version = 10
                 AND EXISTS(SELECT 1 FROM agent_run AS run
                            WHERE run.id = NEW.agent_run_id AND run.invocation_kind = 'batch'
                              AND run.claim_previous_public_boundary_sequence IS NOT NULL
                              AND run.claim_has_additional_public_messages IS NOT NULL)
                 AND EXISTS(SELECT 1 FROM agent_run_input AS input
                            WHERE input.agent_run_id = NEW.agent_run_id
                              AND input.context_manifest_version = 32)
                 AND NOT EXISTS(SELECT 1 FROM agent_run_input AS input
                                WHERE input.agent_run_id = NEW.agent_run_id
                                  AND input.context_manifest_version IS NOT 32))
 OR
 (NEW.context_manifest_version = 28 AND NEW.formatter_version = 28 AND NEW.run_facts_schema_version = 6 AND NEW.context_delivery_profile_version = 7 AND EXISTS(SELECT 1 FROM agent_run AS run WHERE run.id=NEW.agent_run_id AND run.invocation_kind <> 'batch'))
 OR

                (NEW.context_manifest_version = 31 AND NEW.formatter_version = 31
                 AND NEW.run_facts_schema_version = 8 AND NEW.context_delivery_profile_version = 10
                 AND EXISTS(SELECT 1 FROM agent_run AS run
                            WHERE run.id = NEW.agent_run_id AND run.invocation_kind = 'batch'
                              AND run.claim_previous_public_boundary_sequence IS NOT NULL
                              AND run.claim_has_additional_public_messages IS NOT NULL)
                 AND EXISTS(SELECT 1 FROM agent_run_input AS input
                            WHERE input.agent_run_id = NEW.agent_run_id
                              AND input.context_manifest_version = 31)
                 AND NOT EXISTS(SELECT 1 FROM agent_run_input AS input
                                WHERE input.agent_run_id = NEW.agent_run_id
                                  AND input.context_manifest_version IS NOT 31))
                OR
                (NEW.context_manifest_version = 30 AND NEW.formatter_version = 30
                 AND NEW.run_facts_schema_version = 7 AND NEW.context_delivery_profile_version = 10
                 AND EXISTS(SELECT 1 FROM agent_run_input AS input
                            WHERE input.agent_run_id = NEW.agent_run_id
                              AND input.context_manifest_version = 30)
                 AND NOT EXISTS(SELECT 1 FROM agent_run_input AS input
                                WHERE input.agent_run_id = NEW.agent_run_id
                                  AND input.context_manifest_version IS NOT 30)
                 AND EXISTS(SELECT 1 FROM agent_run AS run
                            WHERE run.id = NEW.agent_run_id AND run.invocation_kind = 'batch'))
                OR
                (NEW.context_manifest_version = 27 AND NEW.formatter_version = 27
                 AND NEW.run_facts_schema_version = 5 AND NEW.context_delivery_profile_version = 7
                 AND EXISTS(SELECT 1 FROM agent_run AS run
                            WHERE run.id = NEW.agent_run_id AND run.invocation_kind <> 'batch'))
                OR
                (NEW.context_manifest_version = 29 AND NEW.formatter_version = 29
                 AND NEW.run_facts_schema_version = 7 AND NEW.context_delivery_profile_version = 9
                 AND EXISTS(SELECT 1 FROM agent_run_input AS input
                            WHERE input.agent_run_id = NEW.agent_run_id
                              AND input.context_manifest_version = 29)
                 AND NOT EXISTS(SELECT 1 FROM agent_run_input AS input
                                WHERE input.agent_run_id = NEW.agent_run_id
                                  AND input.context_manifest_version IS NOT 29)
                 AND EXISTS(SELECT 1 FROM agent_run AS run
                            WHERE run.id = NEW.agent_run_id AND run.invocation_kind = 'batch'))
                OR
                (NEW.context_manifest_version = 26 AND NEW.formatter_version = 26
                 AND NEW.run_facts_schema_version = 5 AND NEW.context_delivery_profile_version = 6
                 AND EXISTS(SELECT 1 FROM agent_run AS run
                            JOIN message_delivery AS delivery
                              ON delivery.id = run.trigger_message_delivery_id
                            WHERE run.id = NEW.agent_run_id AND run.invocation_kind <> 'batch'
                              AND json_extract(delivery.frozen_snapshot_json,
                                  '$.frozenContext.manifestSelection.contextManifestVersion') = 26))
            )
            )) BEGIN SELECT RAISE(ABORT, 'new ContextManifest must use the current projection'); END;

CREATE TRIGGER context_manifest_quote_profile_insert
            BEFORE INSERT ON context_manifest
            WHEN NOT ((NEW.context_manifest_version=53 AND NEW.context_delivery_profile_version=15) OR (NEW.context_manifest_version=54 AND NEW.context_delivery_profile_version=16) OR (NEW.context_manifest_version=51 AND NEW.context_delivery_profile_version=15) OR (NEW.context_manifest_version=52 AND NEW.context_delivery_profile_version=16) OR (NEW.context_manifest_version=50 AND NEW.context_delivery_profile_version=15) OR (NEW.context_manifest_version=49 AND NEW.context_delivery_profile_version=15) OR (NEW.context_manifest_version=47 AND NEW.context_delivery_profile_version=16) OR (NEW.context_manifest_version=48 AND NEW.context_delivery_profile_version=15) OR (NEW.context_manifest_version=45 AND NEW.context_delivery_profile_version=15) OR (NEW.context_manifest_version=43 AND NEW.context_delivery_profile_version=15) OR (NEW.context_manifest_version=44 AND NEW.context_delivery_profile_version=16) OR (NEW.context_manifest_version=42 AND NEW.context_delivery_profile_version=16) OR (NEW.context_manifest_version=40 AND NEW.context_delivery_profile_version=15) OR (NEW.context_manifest_version=41 AND NEW.context_delivery_profile_version=16) OR (NEW.context_manifest_version IN (37,39) AND NEW.context_delivery_profile_version=14) OR (NEW.context_manifest_version=37 AND NEW.context_delivery_profile_version=12) OR (NEW.context_manifest_version=38 AND NEW.context_delivery_profile_version=13) OR (NEW.context_manifest_version = 37 AND NEW.context_delivery_profile_version = 12) OR (NEW.context_manifest_version = 38 AND NEW.context_delivery_profile_version = 13) OR (NEW.context_manifest_version = 36 AND NEW.context_delivery_profile_version = 13) OR (NEW.context_manifest_version = 34 AND NEW.context_delivery_profile_version = 11) OR (NEW.context_manifest_version = 35 AND NEW.context_delivery_profile_version = 12) OR (NEW.context_manifest_version = 33 AND NEW.context_delivery_profile_version = 10) OR (NEW.context_manifest_version = 32 AND NEW.context_delivery_profile_version = 10) OR (NEW.context_manifest_version = 28 AND NEW.context_delivery_profile_version = 7) OR (NEW.context_manifest_version = 31 AND NEW.context_delivery_profile_version = 10)
                   OR (NEW.context_manifest_version = 30 AND NEW.context_delivery_profile_version = 10)
                   OR (NEW.context_manifest_version = 27 AND NEW.context_delivery_profile_version = 7)
                   OR (NEW.context_manifest_version = 29 AND NEW.context_delivery_profile_version = 9)
                   OR (NEW.context_manifest_version = 26 AND NEW.context_delivery_profile_version = 6))
            BEGIN SELECT RAISE(ABORT, 'ContextManifest profile pairing is invalid'); END;

CREATE TRIGGER agent_run_input_v40_only_insert BEFORE INSERT ON agent_run_input WHEN NEW.context_manifest_version IS NOT 53 BEGIN SELECT RAISE(ABORT,'new public Thread AgentRunInput must use ContextManifest v53'); END;

CREATE TRIGGER runtime_input_delivery_attachment_auth_insert
            BEFORE INSERT ON runtime_input_delivery
            WHEN NEW.runtime_request_digest IS NULL OR NOT (
                (NEW.runtime_attachment_auth_receipt_version IS 1
                 AND NEW.runtime_attachment_auth_receipt_json IS NOT NULL
                 AND NEW.runtime_attachment_auth_receipt_digest IS NOT NULL)
                OR
                (NEW.runtime_attachment_auth_receipt_version IS NULL
                 AND NEW.runtime_attachment_auth_receipt_json IS NULL
                 AND NEW.runtime_attachment_auth_receipt_digest IS NULL
                 AND EXISTS(
                     SELECT 1 FROM context_manifest
                     WHERE id = NEW.context_manifest_id
                       AND context_manifest_version IN (26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 47, 48, 49, 50, 51, 52, 53, 54)
                       AND camp_attachment_view_receipt_version IS NULL
                 ))
            )
            BEGIN SELECT RAISE(ABORT, 'Runtime Input Delivery attachment evidence does not match its manifest'); END;

-- Fresh stores have no historical receipts. Host and collection IDs are per installation.

INSERT INTO agent_id_sequence (singleton, next_value) VALUES (1, 5);
INSERT INTO context_index_meta (singleton, index_version, rebuilt_at) VALUES (1, 1, datetime('now'));
INSERT INTO event_sequence (singleton, last_sequence) VALUES (1, 0);
INSERT INTO host_project_preferences (singleton, revision, initialized) VALUES (1, 0, 0);
INSERT INTO memory_preference (singleton, enabled, heads_up_after_global_sequence) VALUES (1, 1, 0);
INSERT INTO memory_search_state (singleton, status, index_version, diagnostic_code, rebuilt_at)
    VALUES (1, 'ready', 2, NULL, datetime('now'));
INSERT INTO mission_execution_host (singleton, id) VALUES (1, lower(hex(randomblob(16))));
INSERT INTO notification_change_clock (singleton, current_sequence, retained_floor_sequence) VALUES (1, 0, 0);
INSERT INTO notification_preference (
    singleton, heads_up_enabled, approval_heads_up_enabled, user_mention_heads_up_enabled,
    turn_completed_heads_up_enabled, turn_incomplete_heads_up_enabled, version, updated_at,
    single_chat_heads_up_enabled, mission_needs_you_heads_up_enabled, mission_status_heads_up_enabled,
    task_status_heads_up_enabled, mission_statuses_json, task_statuses_json
) VALUES (
    1, 1, 1, 1, 1, 1, 1, strftime('%Y-%m-%dT%H:%M:%fZ','now'),
    1, 1, 1, 0, '["completed"]', '["completed","blocked","cancelled"]'
);
INSERT INTO runtime_search_environment_state (singleton, generation, captured_at) VALUES (1, 0, datetime('now'));
INSERT INTO runtime_usage_collection_state (singleton_id, schema_version, collection_epoch, collection_started_at)
    VALUES (1, 2, lower(hex(randomblob(16))), strftime('%Y-%m-%dT%H:%M:%fZ','now'));
INSERT INTO rovai_data_contract (
    singleton, contract_version, projection_schema_version, classifier_version, reset_reason, created_at, updated_at
) VALUES (1, 'v1.72', 199, 'activity-v5', NULL, datetime('now'), datetime('now'));
INSERT INTO schema_migration (version, applied_at) VALUES (249, datetime('now'));
