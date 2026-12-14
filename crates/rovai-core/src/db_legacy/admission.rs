use super::*;

pub(in crate::db) fn classify(
    connection: &Connection,
    marker: DatabaseContractMarker,
) -> rusqlite::Result<DatabaseContractClassification> {
    let schema = marker.projection_schema_version;
    if schema >= ORDERED_SCHEMA {
        let expected_migration = schema + 50;
        let completed: bool = connection.query_row(
            "SELECT EXISTS(SELECT 1 FROM schema_migration WHERE version=?1)",
            [expected_migration],
            |row| row.get(0),
        )?;
        let valid = completed
            && (schema < 163 || teams::schema_matches(connection, 1000)?)
            && (schema < 162 || web_pasted_text::schema_matches(connection)?)
            && (schema < 161 || shared_environment::schema_matches(connection)?)
            && (schema < 155 || minimax::schema_matches(connection)?)
            && marker.classifier_version == PRE_SUBAGENT_CLASSIFIER_VERSION
            && simplification::current_structure_matches(connection)?
            && (schema < 146 || simplification::schema_matches(connection)?)
            && match schema {
                ..=146 => true,
                147 => member_routing::schema_matches(connection)?,
                148 => claim_context::schema_matches(connection),
                149..=153 => {
                    steer::pre_steer_schema_matches(connection)
                        || steer::legacy_schema_matches(connection)
                        || (schema == 153 && steer::schema_matches(connection))
                }
                154..=155 => steer::schema_matches(connection),
                156 => task_capability::legacy_schema_matches(connection)?,
                157 => task_capability::schema_matches(connection)?,
                158 => single_chat_facts::schema_matches(connection)?,
                159 => notification_interruption::schema_matches(connection)?,
                _ => notification_interruption::exit_schema_matches(connection)?,
            }
            && (schema < 150 || execution_storage::schema_matches(connection)?)
            && (schema < 151 || live_directory::schema_matches(connection)?)
            && (schema < 152 || unified_activity::schema_matches(connection)?)
            && match schema {
                ..=151 => true,
                152 => compact_execution::pre_compact_schema_matches(connection)?,
                // Two releases used 203. Only the complete layouts converge.
                153 => {
                    (compact_execution::schema_matches(connection)?
                        && (steer::pre_steer_schema_matches(connection)
                            || steer::legacy_schema_matches(connection)))
                        || (steer::schema_matches(connection)
                            && compact_execution::pre_compact_schema_matches(connection)?)
                }
                _ => compact_execution::schema_matches(connection)?,
            };
        return Ok(if !valid {
            DatabaseContractClassification::Unknown(Some(marker))
        } else {
            DatabaseContractClassification::SupportedMigrationSource(marker)
        });
    }
    if connection.query_row(
        "SELECT EXISTS(SELECT 1 FROM schema_migration WHERE version >= 195)",
        [],
        |row| row.get::<_, bool>(0),
    )? {
        return Ok(DatabaseContractClassification::Unknown(Some(marker)));
    }
    let migrations = load_receipts(connection)?;
    let legacy_main_source = legacy_main_context_source(connection, &marker, migrations)?;
    let legacy_client_source = legacy_web_client_source(connection, &marker, migrations)?;
    let deployed_tool_source = marker.contract_version == "v1.52"
        && schema == 92
        && marker.classifier_version == V142_CLASSIFIER_VERSION;
    let dsh_schema_matches =
        migrations.applied[157] && dsh_runtime_v157_schema_matches(connection)?;
    let camp_message_agent_run_schema_matches = (migrations.applied[162]
        || migrations.applied[163])
        && camp_message_agent_run_v163_schema_matches(connection)?;
    let agent_run_notification_schema_matches =
        migrations.applied[164] && agent_run_notification_v164_schema_matches(connection)?;
    let single_chat_operation_policy_schema_matches =
        migrations.applied[165] && single_chat_operation_policy_v165_schema_matches(connection)?;
    let default_recipient_mention_schema_matches =
        migrations.applied[166] && default_recipient_mention_v166_schema_matches(connection)?;
    let task_description_schema_matches =
        migrations.applied[167] && task_description_v167_schema_matches(connection)?;
    let execution_lifecycle_schema_matches =
        migrations.applied[168] && execution_lifecycle_v168_schema_matches(connection)?;
    let camp_deletion_schema_matches =
        migrations.applied[169] && camp_deletion_v169_schema_matches(connection)?;
    let tool_output_schema_matches =
        migrations.applied[170] && tool_output_v170_schema_matches(connection)?;
    let task_versionless_schema_matches = migrations.applied[171]
        && (migrations.applied[172] || task_versionless_v171_schema_matches(connection)?);
    let public_context_schema_matches = migrations.applied[172]
        && (migrations.applied[173] || public_context_v172_schema_matches(connection)?);
    let skills_rebuild_schema_matches = migrations.applied[173]
        && (migrations.applied[174] || skills_rebuild_v173_schema_matches(connection)?);
    let public_history_claim_schema_matches =
        migrations.applied[174] && public_history_claim_v174_schema_matches(connection)?;
    let legacy_delivery_first_v162 = legacy_delivery_first_v162_source(
        &marker,
        migrations,
        camp_message_agent_run_schema_matches,
    );
    let mission_context_schema_matches = migrations.applied[158]
        && if migrations.applied[163] || legacy_delivery_first_v162 {
            mission_context::schema_matches_v163(connection)?
        } else {
            mission_context::schema_matches(connection)?
        };
    let mission_details_schema_matches =
        migrations.applied[159] && mission_details::v159_schema_matches(connection)?;
    let mission_delivery_schema_matches = (migrations.applied[159] || migrations.applied[160])
        && mission_details::v160_schema_matches(connection)?;
    let mission_attachment_schema_matches =
        migrations.applied[161] && mission_details::v161_schema_matches(connection)?;
    let mission_workspace_lifecycle_schema_matches =
        migrations.applied[162] && mission_details::v162_schema_matches(connection)?;
    // The Mission preview shipped 157-159 before main assigned 157 to DSH. Admit
    // that exact physical schema only as a source for migration 160, which adds
    // DSH and converges both lineages on the same current schema.
    let legacy_mission_preview = migrations.applied[159]
        && !migrations.applied[160]
        && !dsh_schema_matches
        && mission_context_schema_matches
        && mission_delivery_schema_matches;
    if (!legacy_client_source
        && !legacy_delivery_first_v162
        && !migrations.admits(&marker.contract_version, schema, &marker.classifier_version))
        || (migrations.applied[135]
            && !migrations.applied[139]
            && !pi_runtime_v135_schema_matches(connection)?)
        || (migrations.applied[136]
            && !migrations.applied[138]
            && !pi_runtime_v136_schema_matches(connection)?)
        || (migrations.applied[137] && !source_attachment_v137_schema_matches(connection)?)
        || (migrations.applied[138] && !pi_native_input_v138_schema_matches(connection)?)
        || (migrations.applied[139] && !pi_native_execution_v139_schema_matches(connection)?)
        || (migrations.applied[140] && !single_chat_v140_schema_matches(connection)?)
        || (migrations.applied[145] && !automation_v145_schema_matches(connection)?)
        || (migrations.applied[148] && !message_quote_v148_schema_matches(connection)?)
        || (migrations.applied[149] && !zcode_runtime_v149_schema_matches(connection)?)
        || (migrations.applied[150]
            && !legacy_client_source
            && !dingtalk_display_names_v150_schema_matches(connection)?)
        || (migrations.applied[151] && !runtime_startup_v151_schema_matches(connection)?)
        || (migrations.applied[152] && !model_catalog_v152_schema_matches(connection)?)
        || (migrations.applied[153] && !client_draft_v153_schema_matches(connection)?)
        || (migrations.applied[154] && !private_client_draft_v154_schema_matches(connection)?)
        || (migrations.applied[155] && !automation_time_limit_v155_schema_matches(connection)?)
        || (migrations.applied[157] && !dsh_schema_matches && !legacy_mission_preview)
        || (migrations.applied[158] && !mission_context_schema_matches)
        || (migrations.applied[159]
            && !migrations.applied[160]
            && !legacy_mission_preview
            && !mission_details_schema_matches)
        || (migrations.applied[160] && !mission_delivery_schema_matches)
        || (migrations.applied[161] && !mission_attachment_schema_matches)
        || (migrations.applied[162]
            && !migrations.applied[163]
            && !legacy_delivery_first_v162
            && !mission_workspace_lifecycle_schema_matches)
        || (migrations.applied[163]
            && (!mission_workspace_lifecycle_schema_matches
                || !camp_message_agent_run_schema_matches))
        || (migrations.applied[164] && !agent_run_notification_schema_matches)
        || (migrations.applied[165] && !single_chat_operation_policy_schema_matches)
        || (migrations.applied[166] && !default_recipient_mention_schema_matches)
        || (migrations.applied[167] && !task_description_schema_matches)
        || (migrations.applied[168] && !execution_lifecycle_schema_matches)
        || (migrations.applied[169] && !camp_deletion_schema_matches)
        || (migrations.applied[170] && !tool_output_schema_matches)
        || (migrations.applied[171] && !task_versionless_schema_matches)
        || (migrations.applied[172] && !public_context_schema_matches)
        || (migrations.applied[173] && !skills_rebuild_schema_matches)
        || (migrations.applied[174] && !public_history_claim_schema_matches)
        || (migrations.applied[175] && !notification_model::schema_matches(connection)?)
        || (migrations.applied[176] && !lark_channel_v176_schema_matches(connection)?)
        || (migrations.applied[177] && !navigation_summary_schema_matches(connection)?)
        || (migrations.applied[178]
            && !legacy_main_source
            && !runtime_session_context_schema_matches(connection)?)
        || (migrations.applied[179]
            && !legacy_main_source
            && !runtime_session_context_ratio_schema_matches(connection)?)
        || (migrations.applied[181] && !user_projection::schema_matches(connection)?)
        || (migrations.applied[182] && !member_creation::schema_matches(connection)?)
        || (migrations.applied[183] && !pending_draft::schema_matches(connection)?)
        || (migrations.applied[184]
            && !runtime_v184_source_schema_matches(connection, migrations.applied[185])?)
        || (migrations.applied[186] && !run_continuation::schema_matches(connection)?)
        || (migrations.applied[185]
            && !runtime_v185_source_schema_matches(connection, migrations.applied[186])?)
        || (migrations.applied[187]
            && (!mission_description::schema_matches(connection)?
                || !message_mentions::source_schema_matches(connection)?))
        || (migrations.applied[189] && !message_mentions::schema_matches(connection)?)
        || (migrations.applied[188]
            && (!user_anchors::schema_matches(connection)?
                || (!run_continuation::request_source_schema_matches(connection)?)
                || (!command_code_runtime_v185_schema_matches(connection)?
                    && (!message_mentions::schema_matches(connection)?
                        || (!run_continuation::request_schema_matches(connection)?)))))
        || (migrations.applied[191]
            && !member_environment::schema_matches(connection, migrations.applied[193])?)
        || (migrations.applied[192]
            && !migrations.applied[193]
            && !member_environment::session_schema_matches(connection)?)
        || (migrations.applied[193] && !member_environment::retired_schema_matches(connection)?)
        || (migrations.applied[190]
            && ((!run_continuation::request_schema_matches(connection)?)
                || !command_code_runtime_v185_schema_matches(connection)?))
        || (migrations.applied[156]
            && !migrations.applied[157]
            && !attachment_paths::schema_matches(connection)?
            && !mission_v156_schema_matches(connection)?)
        || (migrations.applied[141]
            && if deployed_tool_source {
                !deployed_tool_v141_image_schema_matches(connection)?
            } else {
                !runtime_image_v141_schema_matches(connection)?
            })
    {
        if connection_has_legacy_feishu_migration_collision(connection)?
            || main_camp_migration_collision(connection)?.is_some()
        {
            return Ok(DatabaseContractClassification::SupportedMigrationSource(
                marker,
            ));
        }
        return Ok(DatabaseContractClassification::Unknown(Some(marker)));
    }
    Ok(DatabaseContractClassification::SupportedMigrationSource(
        marker,
    ))
}

#[derive(Clone, Copy)]
pub(super) struct LegacyReceipts {
    pub(super) applied: [bool; 195],
}

pub(super) fn load_receipts(connection: &Connection) -> rusqlite::Result<LegacyReceipts> {
    let mut applied = [false; 195];
    let mut stmt = connection
        .prepare("SELECT version FROM schema_migration WHERE version BETWEEN 66 AND 194")?;
    for version in stmt.query_map([], |row| row.get::<_, u8>(0))? {
        applied[usize::from(version?)] = true;
    }
    Ok(LegacyReceipts { applied })
}

impl LegacyReceipts {
    fn admits_channel_v125(&self, classifier_admissible: bool, through_v113: bool) -> bool {
        classifier_admissible
            && through_v113
            && self.applied[114..=125].iter().all(|&applied| applied)
    }

    pub(super) fn admits(&self, contract: &str, schema: i64, classifier: &str) -> bool {
        // From 155 through 194 receipts are contiguous and each advances
        // the schema by one. Validate this suffix once, then the branched
        // history up to 154 under its own contract.
        if let Some(last) = (155..=194).rev().find(|&version| self.applied[version]) {
            let expected = match last {
                155..=162 => "v1.59",
                163..=164 => "v1.60",
                165..=166 => "v1.61",
                167 => "v1.63",
                168 => "v1.64",
                169 => "v1.65",
                170 => "v1.66",
                171 => "v1.67",
                172 => "v1.68",
                173 => "v1.69",
                174 => "v1.70",
                175 => "v1.71",
                _ => "v1.72",
            };
            if contract != expected
                || schema != last as i64 - 50
                || !self.applied[154..=last].iter().all(|&applied| applied)
            {
                return false;
            }
            let mut prefix = *self;
            prefix.applied[155..].fill(false);
            return prefix.admits("v1.59", 104, classifier);
        }
        if !self.applied[154] && contract == "v1.59" && schema == 103 {
            let mut completed = *self;
            completed.applied[154] = true;
            return completed.admits("v1.59", 104, classifier);
        }
        if self.applied[154] && (contract != "v1.59" || schema != 104) {
            return false;
        }
        let through_v69 =
            self.applied[66] && self.applied[67] && self.applied[68] && self.applied[69];
        if !through_v69 {
            return false;
        }
        let through_v113 = through_v69
            && self.applied[70]
            && self.applied[71]
            && (self.applied[76..=113].iter().all(|&applied| applied));
        let channel_classifier_admissible =
            classifier == V043_CLASSIFIER_VERSION || classifier == V116_CLASSIFIER_VERSION;
        // Main's 117/118/119 are remapped to 126/127/130 before the channel chain.
        // These feature receipts may therefore precede channel checkpoints; only
        // the final contract seals require the complete preceding channel chain.
        if (self.applied[127] && !self.applied[126])
            || (self.applied[130] && !self.applied[127])
            || ((self.applied[126] || self.applied[127] || self.applied[130]) && !self.applied[116])
        {
            return false;
        }
        let current = contract == "v1.59"
            && schema == 104
            && classifier == PRE_SUBAGENT_CLASSIFIER_VERSION
            && self.applied[142..=154].iter().all(|&applied| applied);
        let model_catalog_source = contract == "v1.58"
            && schema == 101
            && classifier == PRE_SUBAGENT_CLASSIFIER_VERSION
            && self.applied[142..=151].iter().all(|&applied| applied)
            && !self.applied[152];
        let client_draft_source = contract == "v1.58"
            && schema == 102
            && classifier == PRE_SUBAGENT_CLASSIFIER_VERSION
            && self.applied[142..=152].iter().all(|&applied| applied)
            && !self.applied[153];
        if self.applied[153] && !current {
            return false;
        }
        if self.applied[152] && !current && !client_draft_source {
            return false;
        }
        let startup_source = contract == "v1.58"
            && schema == 100
            && classifier == PRE_SUBAGENT_CLASSIFIER_VERSION
            && self.applied[142..=150].iter().all(|&applied| applied)
            && !self.applied[151];
        if self.applied[151] && !current && !model_catalog_source && !client_draft_source {
            return false;
        }
        if self.applied[150]
            && !current
            && !model_catalog_source
            && !client_draft_source
            && !startup_source
        {
            return false;
        }
        let dingtalk_names_source = contract == "v1.57"
            && schema == 99
            && classifier == PRE_SUBAGENT_CLASSIFIER_VERSION
            && self.applied[142..=149].iter().all(|&applied| applied)
            && !self.applied[150];
        if self.applied[149]
            && !current
            && !model_catalog_source
            && !client_draft_source
            && !startup_source
            && !dingtalk_names_source
        {
            return false;
        }
        let zcode_source = contract == "v1.56"
            && schema == 98
            && classifier == PRE_SUBAGENT_CLASSIFIER_VERSION
            && self.applied[142..=148].iter().all(|&applied| applied)
            && !self.applied[149];
        if self.applied[148]
            && !current
            && !model_catalog_source
            && !client_draft_source
            && !startup_source
            && !zcode_source
            && !dingtalk_names_source
        {
            return false;
        }
        let message_quotes_source = contract == "v1.55"
            && schema == 97
            && classifier == PRE_SUBAGENT_CLASSIFIER_VERSION
            && self.applied[142..=147].iter().all(|&applied| applied)
            && !self.applied[148]
            && !self.applied[149];
        let pi_edit_diff_source = contract == V147_MIGRATION_SOURCE_DATA_CONTRACT_VERSION
            && schema == V147_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION
            && classifier == V142_CLASSIFIER_VERSION
            && self.applied[142..=145].iter().all(|&applied| applied)
            && !self.applied[147];
        let scheduled_automation_source = contract == V145_MIGRATION_SOURCE_DATA_CONTRACT_VERSION
            && schema == V145_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION
            && classifier == V142_CLASSIFIER_VERSION
            && self.applied[142]
            && self.applied[143]
            && self.applied[144]
            && !self.applied[145]
            && !self.applied[146]
            && !self.applied[147];
        let command_result_storage_source = contract == V144_MIGRATION_SOURCE_DATA_CONTRACT_VERSION
            && schema == V144_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION
            && classifier == V142_CLASSIFIER_VERSION
            && self.applied[142]
            && self.applied[143]
            && !self.applied[144]
            && !self.applied[145]
            && !self.applied[146]
            && !self.applied[147];
        let evidence_compaction_source = contract == V143_MIGRATION_SOURCE_DATA_CONTRACT_VERSION
            && schema == V143_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION
            && classifier == V142_CLASSIFIER_VERSION
            && self.applied[142]
            && !self.applied[143]
            && !self.applied[144]
            && !self.applied[145]
            && !self.applied[146]
            && !self.applied[147];
        let image_source = contract == V142_MIGRATION_SOURCE_DATA_CONTRACT_VERSION
            && schema == V142_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION
            && classifier == V116_CLASSIFIER_VERSION
            && !self.applied[142]
            && !self.applied[143]
            && !self.applied[144]
            && !self.applied[145]
            && !self.applied[146]
            && !self.applied[147];
        let deployed_tool_source = contract == "v1.52"
            && schema == 92
            && classifier == V142_CLASSIFIER_VERSION
            && !self.applied[142]
            && !self.applied[143]
            && !self.applied[144]
            && !self.applied[145]
            && !self.applied[146]
            && !self.applied[147];
        if current
            || model_catalog_source
            || client_draft_source
            || startup_source
            || dingtalk_names_source
            || message_quotes_source
            || zcode_source
            || pi_edit_diff_source
            || scheduled_automation_source
            || command_result_storage_source
            || evidence_compaction_source
            || image_source
            || deployed_tool_source
        {
            return self.applied[141]
                && self.applied[140]
                && self.applied[139]
                && self.applied[138]
                && self.applied[137]
                && self.applied[136]
                && self.applied[135]
                && self.applied[134]
                && self.applied[133]
                && self.applied[132]
                && self.applied[126]
                && self.applied[127]
                && self.applied[128]
                && self.applied[129]
                && self.applied[130]
                && self.applied[131]
                && self.admits_channel_v125(true, through_v113);
        }
        if self.applied[141]
            || self.applied[142]
            || self.applied[143]
            || self.applied[144]
            || self.applied[145]
            || self.applied[146]
            || self.applied[147]
        {
            return false;
        }
        if contract == V141_MIGRATION_SOURCE_DATA_CONTRACT_VERSION
            && schema == V141_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION
        {
            return channel_classifier_admissible
                && self.applied[140]
                && self.applied[139]
                && self.applied[138]
                && self.applied[137]
                && self.applied[136]
                && self.applied[135]
                && self.applied[134]
                && self.applied[133]
                && self.applied[132]
                && self.applied[126]
                && self.applied[127]
                && self.applied[128]
                && self.applied[129]
                && self.applied[130]
                && self.applied[131]
                && self.admits_channel_v125(true, through_v113);
        }
        if self.applied[140] {
            return false;
        }
        if contract == V140_MIGRATION_SOURCE_DATA_CONTRACT_VERSION
            && schema == V140_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION
        {
            return self.applied[139]
                && self.applied[138]
                && self.applied[137]
                && self.applied[136]
                && self.applied[135]
                && self.applied[134]
                && self.applied[133]
                && self.applied[132]
                && self.applied[126]
                && self.applied[127]
                && self.applied[128]
                && self.applied[129]
                && self.applied[130]
                && self.applied[131]
                && self.admits_channel_v125(channel_classifier_admissible, through_v113);
        }
        if self.applied[139] {
            return false;
        }
        if contract == V139_MIGRATION_SOURCE_DATA_CONTRACT_VERSION
            && schema == V139_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION
        {
            return self.applied[138]
                && self.applied[137]
                && self.applied[136]
                && self.applied[135]
                && self.applied[134]
                && self.applied[133]
                && self.applied[132]
                && self.applied[126]
                && self.applied[127]
                && self.applied[128]
                && self.applied[129]
                && self.applied[130]
                && self.applied[131]
                && self.admits_channel_v125(channel_classifier_admissible, through_v113);
        }
        if self.applied[138] {
            return false;
        }
        if contract == V138_MIGRATION_SOURCE_DATA_CONTRACT_VERSION
            && schema == V138_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION
        {
            return self.applied[137]
                && self.applied[136]
                && self.applied[135]
                && self.applied[134]
                && self.applied[133]
                && self.applied[132]
                && self.applied[126]
                && self.applied[127]
                && self.applied[128]
                && self.applied[129]
                && self.applied[130]
                && self.applied[131]
                && self.admits_channel_v125(channel_classifier_admissible, through_v113);
        }
        if self.applied[137] {
            return false;
        }
        if contract == V137_MIGRATION_SOURCE_DATA_CONTRACT_VERSION
            && schema == V137_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION
        {
            return self.applied[136]
                && self.applied[135]
                && self.applied[134]
                && self.applied[133]
                && self.applied[132]
                && self.applied[126]
                && self.applied[127]
                && self.applied[128]
                && self.applied[129]
                && self.applied[130]
                && self.applied[131]
                && self.admits_channel_v125(channel_classifier_admissible, through_v113);
        }
        if self.applied[136] {
            return false;
        }
        if contract == V136_MIGRATION_SOURCE_DATA_CONTRACT_VERSION
            && schema == V136_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION
        {
            return self.applied[135]
                && self.applied[134]
                && self.applied[133]
                && self.applied[132]
                && self.applied[126]
                && self.applied[127]
                && self.applied[128]
                && self.applied[129]
                && self.applied[130]
                && self.applied[131]
                && self.admits_channel_v125(channel_classifier_admissible, through_v113);
        }
        if self.applied[135] {
            return false;
        }
        if contract == V135_MIGRATION_SOURCE_DATA_CONTRACT_VERSION
            && schema == V135_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION
        {
            return self.applied[134]
                && self.applied[133]
                && self.applied[132]
                && self.applied[126]
                && self.applied[127]
                && self.applied[128]
                && self.applied[129]
                && self.applied[130]
                && self.applied[131]
                && self.admits_channel_v125(channel_classifier_admissible, through_v113);
        }
        if self.applied[134] {
            return false;
        }
        if contract == V134_MIGRATION_SOURCE_DATA_CONTRACT_VERSION
            && schema == V134_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION
        {
            return self.applied[133]
                && self.applied[132]
                && self.applied[126]
                && self.applied[127]
                && self.applied[128]
                && self.applied[129]
                && self.applied[130]
                && self.applied[131]
                && self.admits_channel_v125(channel_classifier_admissible, through_v113);
        }
        if self.applied[133] {
            return false;
        }
        if contract == V133_MIGRATION_SOURCE_DATA_CONTRACT_VERSION
            && schema == V133_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION
        {
            return self.applied[132]
                && self.applied[126]
                && self.applied[127]
                && self.applied[128]
                && self.applied[129]
                && self.applied[130]
                && self.applied[131]
                && self.admits_channel_v125(channel_classifier_admissible, through_v113);
        }
        if self.applied[132] {
            return false;
        }
        if contract == V132_MIGRATION_SOURCE_DATA_CONTRACT_VERSION
            && schema == V132_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION
        {
            return self.applied[126..=131].iter().all(|&applied| applied)
                && self.admits_channel_v125(channel_classifier_admissible, through_v113);
        }
        if self.applied[131] {
            return false;
        }
        if contract == V130_MIGRATION_SOURCE_DATA_CONTRACT_VERSION
            && schema == V130_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION
        {
            return self.applied[126..=129].iter().all(|&applied| applied)
                && self.admits_channel_v125(channel_classifier_admissible, through_v113);
        }
        if self.applied[129] {
            return false;
        }
        if contract == V129_MIGRATION_SOURCE_DATA_CONTRACT_VERSION
            && schema == V129_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION
        {
            return self.applied[126]
                && self.applied[127]
                && self.applied[128]
                && self.admits_channel_v125(channel_classifier_admissible, through_v113);
        }
        if self.applied[128] {
            return false;
        }
        if contract == V128_MIGRATION_SOURCE_DATA_CONTRACT_VERSION
            && schema == V128_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION
        {
            return channel_classifier_admissible
                && through_v113
                && self.applied[114..=125].iter().all(|&applied| applied);
        }
        if self.applied[125] {
            return false;
        }
        if contract == V125_MIGRATION_SOURCE_DATA_CONTRACT_VERSION
            && schema == V125_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION
        {
            return channel_classifier_admissible
                && through_v113
                && self.applied[114..=124].iter().all(|&applied| applied);
        }
        if self.applied[124] {
            return false;
        }
        if contract == V124_MIGRATION_SOURCE_DATA_CONTRACT_VERSION
            && schema == V124_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION
        {
            return channel_classifier_admissible
                && through_v113
                && self.applied[114..=123].iter().all(|&applied| applied);
        }
        if self.applied[123] {
            return false;
        }
        if contract == V123_MIGRATION_SOURCE_DATA_CONTRACT_VERSION
            && schema == V123_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION
        {
            return channel_classifier_admissible
                && through_v113
                && self.applied[114..=122].iter().all(|&applied| applied);
        }
        if self.applied[122] {
            return false;
        }
        if contract == V122_MIGRATION_SOURCE_DATA_CONTRACT_VERSION
            && schema == V122_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION
        {
            return channel_classifier_admissible
                && through_v113
                && self.applied[114..=121].iter().all(|&applied| applied);
        }
        if self.applied[121] {
            return false;
        }
        if contract == V121_MIGRATION_SOURCE_DATA_CONTRACT_VERSION
            && schema == V121_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION
        {
            return channel_classifier_admissible
                && through_v113
                && self.applied[114..=120].iter().all(|&applied| applied);
        }
        if self.applied[120] {
            return false;
        }
        if contract == V120_MIGRATION_SOURCE_DATA_CONTRACT_VERSION
            && schema == V120_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION
        {
            return channel_classifier_admissible
                && through_v113
                && self.applied[114..=119].iter().all(|&applied| applied);
        }
        if self.applied[119] {
            return false;
        }
        if contract == V119_MIGRATION_SOURCE_DATA_CONTRACT_VERSION
            && schema == V119_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION
        {
            return channel_classifier_admissible
                && through_v113
                && self.applied[114..=118].iter().all(|&applied| applied);
        }
        if self.applied[118] {
            return false;
        }
        if contract == V118_MIGRATION_SOURCE_DATA_CONTRACT_VERSION
            && schema == V118_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION
        {
            return channel_classifier_admissible
                && through_v113
                && self.applied[114..=117].iter().all(|&applied| applied);
        }
        if self.applied[117] {
            return false;
        }
        if contract == V117_MIGRATION_SOURCE_DATA_CONTRACT_VERSION
            && schema == V117_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION
        {
            return channel_classifier_admissible
                && through_v113
                && self.applied[114]
                && self.applied[115]
                && self.applied[116];
        }
        if self.applied[116] {
            return false;
        }
        if classifier != V043_CLASSIFIER_VERSION {
            return false;
        }
        if contract == V116_MIGRATION_SOURCE_DATA_CONTRACT_VERSION
            && schema == V116_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION
        {
            return through_v113 && self.applied[114] && self.applied[115];
        }
        if self.applied[115] {
            return false;
        }
        if contract == V115_MIGRATION_SOURCE_DATA_CONTRACT_VERSION
            && schema == V115_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION
        {
            return self.applied[70]
                && self.applied[71]
                && (self.applied[76..=114].iter().all(|&applied| applied));
        }
        if self.applied[114] {
            return false;
        }
        if contract == V114_MIGRATION_SOURCE_DATA_CONTRACT_VERSION
            && schema == V114_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION
        {
            return self.applied[70]
                && self.applied[71]
                && (self.applied[76..=112].iter().all(|&applied| applied));
        }
        if self.applied[112] {
            return false;
        }
        if contract == V112_MIGRATION_SOURCE_DATA_CONTRACT_VERSION
            && schema == V112_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION
        {
            return self.applied[70]
                && self.applied[71]
                && (self.applied[76..=111].iter().all(|&applied| applied));
        }
        if self.applied[111] {
            return false;
        }
        if contract == V111_MIGRATION_SOURCE_DATA_CONTRACT_VERSION
            && schema == V111_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION
        {
            return self.applied[70]
                && self.applied[71]
                && (self.applied[76..=110].iter().all(|&applied| applied));
        }
        if self.applied[110] {
            return false;
        }
        if contract == V110_MIGRATION_SOURCE_DATA_CONTRACT_VERSION
            && schema == V110_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION
        {
            return self.applied[70]
                && self.applied[71]
                && (self.applied[76..=108].iter().all(|&applied| applied));
        }
        if self.applied[108] {
            return false;
        }
        if contract == V108_MIGRATION_SOURCE_DATA_CONTRACT_VERSION
            && schema == V108_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION
        {
            return self.applied[70]
                && self.applied[71]
                && (self.applied[76..=107].iter().all(|&applied| applied));
        }
        if self.applied[107] {
            return false;
        }
        if contract == V107_MIGRATION_SOURCE_DATA_CONTRACT_VERSION
            && schema == V107_MIGRATION_SOURCE_PROJECTION_SCHEMA_VERSION
        {
            return self.applied[70]
                && self.applied[71]
                && (self.applied[76..=106].iter().all(|&applied| applied));
        }
        false
    }
}
