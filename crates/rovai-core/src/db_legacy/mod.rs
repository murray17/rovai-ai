//! Direct upgrades from released databases before 0.5.0. Fresh and current
//! databases never enter this module.
use super::*;

// From schema 145 an admitted marker determines the last committed number.
// Schema 164 (0.5.0) is where the current upgrade loop takes over.
pub(super) const ORDERED_SCHEMA: i64 = 145;
pub(super) const BASELINE_SCHEMA: i64 = 164;

#[cfg(all(test, feature = "extended-tests"))]
pub(crate) use teams::downgrade_to_schema_163;

mod admission;
mod schema;
pub(super) use admission::classify;
use admission::{LegacyReceipts, load_receipts};
use schema::*;

mod attachment_paths;
mod claim_context;
mod compact_execution;
mod delivery_first;
mod execution_storage;
mod live_directory;
mod member_creation;
mod member_environment;
mod member_routing;
mod message_mentions;
mod message_senders;
mod minimax;
mod mission_context;
mod mission_description;
mod mission_details;
mod notification_interruption;
mod notification_model;
mod pending_draft;
mod run_continuation;
mod shared_environment;
mod simplification;
mod single_chat_facts;
mod steer;
mod task_capability;
mod teams;
mod thread_names;
mod unified_activity;
mod user_anchors;
mod user_projection;
mod v107_115;
mod v116_132;
mod v133_155;
mod v156_162;
mod v164_170;
mod v171_174;
mod v175_195;
mod web_pasted_text;

impl Database {
    pub(super) fn upgrade_legacy(
        &mut self,
        source_schema: i64,
        progress: &mut dyn FnMut(u32, Duration),
    ) -> Result<()> {
        // Some early builds assigned the same receipt to different changes.
        // Converge those layouts before consulting individual receipts.
        let ordered = source_schema >= ORDERED_SCHEMA;
        if !ordered {
            self.reconcile_legacy_feishu_migration_collision()?;
            self.reconcile_main_metrics_lineage()?;
        }
        type Step = fn(&mut Database) -> Result<()>;
        const STEPS: &[(u32, Step)] = &[
            (107, Database::migrate_grok_runtime_catalog_v107),
            (108, Database::migrate_grok_compaction_detector_v108),
            (
                109,
                Database::migrate_runtime_entrypoint_locator_identity_v109,
            ),
            (110, Database::migrate_dynamic_camp_membership_v110),
            (
                111,
                Database::migrate_message_delivery_zero_attempt_cancellation_v111,
            ),
            (112, Database::migrate_managed_attachment_v2_v112),
            (113, Database::migrate_planned_shutdown_protocol_v3_v113),
            (114, Database::migrate_command_diff_projection_v114),
            (115, Database::migrate_agent_run_file_changes_v115),
            (116, Database::reconcile_runtime_activity_channel_v116),
            (117, Database::migrate_feishu_developer_session_v117),
            (118, Database::migrate_feishu_owner_camp_binding_v118),
            (119, Database::migrate_feishu_channel_execution_console_v119),
            (
                120,
                Database::migrate_feishu_execution_console_view_state_v120,
            ),
            (
                121,
                Database::migrate_feishu_execution_console_terminal_sealing_v121,
            ),
            (122, Database::migrate_dingtalk_channel_v122),
            (123, Database::migrate_dingtalk_direct_open_platform_v123),
            (124, Database::migrate_channel_storage_v124),
            (125, Database::migrate_execution_console_snapshots_v125),
            (126, Database::migrate_pending_camp_inputs_v126),
            (127, Database::migrate_camp_member_fast_v127),
            (128, Database::migrate_merged_channel_contract_v128),
            (129, Database::migrate_execution_evidence_index_v129),
            (130, Database::migrate_fast_preference_lifetime_v130),
            (131, Database::migrate_fast_lifetime_contract_v131),
            (132, Database::migrate_pending_quick_chat_v132),
            (133, Database::migrate_runtime_images_v133),
            (134, Database::migrate_cancellation_settlement_v134),
            (135, Database::migrate_pi_runtime_v135),
            (136, Database::migrate_pi_native_capabilities_v136),
            (137, Database::migrate_source_path_user_attachments_v137),
            (138, Database::migrate_pi_native_input_v138),
            (139, Database::migrate_pi_native_execution_v139),
            (140, Database::migrate_single_chat_v140),
            (
                141,
                Database::migrate_runtime_image_public_display_source_v141,
            ),
            (142, Database::migrate_runtime_activity_classifier_v142),
            (143, Database::migrate_execution_evidence_compaction_v143),
            (144, Database::migrate_command_result_storage_v144),
            (145, Database::migrate_scheduled_automations_v145),
            (146, Database::migrate_notification_single_chat_v146),
            (147, Database::migrate_pi_edit_diff_classifier_v147),
            (148, Database::migrate_message_quotes_v148),
            (149, Database::migrate_zcode_runtime_v149),
            (150, Database::migrate_dingtalk_display_names_v150),
            (151, Database::migrate_runtime_startup_v151),
            (152, Database::migrate_model_catalog_v152),
            (153, Database::migrate_client_drafts_v153),
            (154, Database::migrate_private_client_drafts_v154),
            (155, Database::migrate_automation_time_limit_v155),
            (156, Database::migrate_attachment_paths_v156),
            (157, Database::migrate_dsh_runtime_v157),
            (158, Database::migrate_mission_context_v158),
            (159, Database::migrate_mission_details_v159),
            (160, Database::migrate_mission_delivery_v160),
            (161, Database::migrate_mission_attachments_v161),
            (162, Database::migrate_mission_workspace_lifecycle_v162),
            (163, Database::migrate_camp_message_agent_run_v163),
            (164, Database::migrate_agent_run_notification_v164),
            (165, Database::migrate_single_chat_operation_policy_v165),
            (166, Database::migrate_default_recipient_mention_v166),
            (167, Database::migrate_task_description_v167),
            (168, Database::migrate_execution_lifecycle_v168),
            (169, Database::migrate_camp_deletion_v169),
            (170, Database::migrate_tool_output_v170),
            (171, Database::migrate_task_versionless_v171),
            (172, Database::migrate_public_context_v172),
            (173, Database::migrate_skills_rebuild_v173),
            (174, Database::migrate_public_history_claim_v174),
            (175, notification_model::migrate),
            (176, Database::migrate_lark_channel_v176),
            (177, Database::migrate_navigation_summary_v177),
            (178, Database::migrate_runtime_session_context_v178),
            (179, Database::migrate_runtime_session_context_ratio_v179),
            (180, thread_names::migrate),
            (181, user_projection::migrate),
            (182, member_creation::migrate),
            (183, pending_draft::migrate),
            (184, Database::migrate_cline_runtime_v184),
            (185, Database::migrate_command_code_runtime_v185),
            (186, run_continuation::migrate),
            (187, mission_description::migrate),
            (188, user_anchors::migrate),
            (189, message_mentions::migrate),
            (190, run_continuation::migrate_requests),
            (191, member_environment::migrate),
            (192, member_environment::migrate_sessions),
            (193, member_environment::retire_snapshots),
            (194, Database::migrate_async_usage_settlement),
            (195, Database::migrate_run_bootstrap_evidence),
            (196, simplification::migrate),
            (197, member_routing::migrate),
            (198, claim_context::migrate),
            (199, message_senders::migrate),
            (200, execution_storage::migrate),
            (201, live_directory::migrate),
            (202, unified_activity::migrate),
            (203, compact_execution::migrate),
            (204, steer::migrate),
            (205, minimax::migrate),
            (206, task_capability::migrate),
            (207, task_capability::migrate_notification_boundary),
            (208, single_chat_facts::migrate),
            (209, notification_interruption::migrate),
            (210, notification_interruption::migrate_exit_attention),
            (211, shared_environment::migrate),
            (212, web_pasted_text::migrate),
            (213, teams::migrate),
            (214, teams::migrate_guidance_limit),
        ];
        for &(version, migrate) in STEPS {
            // 116 joined channel and runtime classifier histories. Both may
            // have used this number, so the receipt alone is insufficient.
            let applied = if ordered {
                i64::from(version) <= source_schema + 50
            } else {
                version != 116 && self.schema_migration_applied(i64::from(version))?
            };
            if applied {
                continue;
            }
            let started = Instant::now();
            let result = migrate(self);
            progress(version, started.elapsed());
            result?;
        }
        Ok(())
    }
}
