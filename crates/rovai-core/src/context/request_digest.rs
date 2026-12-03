use super::{Result, Serialize, canonical_json_digest, json, sha256_text};

/// The immutable parts of a v1 Runtime request. Preparation borrows the current
/// values and recovery reads the same fields from the selected delivery.
pub(super) struct Metadata<S> {
    pub agent_run_id: S,
    pub execution_epoch: i64,
    pub context_manifest_id: S,
    pub native_binding_id: S,
    pub native_binding_generation: i64,
    pub dynamic_payload_digest: S,
    pub bootstrap_redelivery_revision: Option<i64>,
    pub runtime_attachment_auth_receipt_digest: Option<S>,
}

impl<S: Serialize> Metadata<S> {
    pub(super) fn digest(&self, runtime_payload_digest: &str) -> Result<String> {
        canonical_json_digest(&json!({
            "schemaVersion": 1,
            "agentRunId": self.agent_run_id,
            "executionEpoch": self.execution_epoch,
            "contextManifestId": self.context_manifest_id,
            "nativeBindingId": self.native_binding_id,
            "nativeBindingGeneration": self.native_binding_generation,
            "dynamicPayloadDigest": self.dynamic_payload_digest,
            "runtimePayloadDigest": runtime_payload_digest,
            "bootstrapRedeliveryRevision": self.bootstrap_redelivery_revision,
            "runtimeAttachmentAuthReceiptDigest": self.runtime_attachment_auth_receipt_digest,
        }))
    }
}

pub(super) struct FrozenRequest {
    expected: String,
    metadata: Metadata<String>,
}

impl FrozenRequest {
    pub(super) fn from_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<Option<Self>> {
        let Some(expected) = row.get("runtime_request_digest")? else {
            return Ok(None);
        };
        Ok(Some(Self {
            expected,
            metadata: Metadata {
                agent_run_id: row.get("agent_run_id")?,
                execution_epoch: row.get("execution_epoch")?,
                context_manifest_id: row.get("context_manifest_id")?,
                native_binding_id: row.get("native_binding_id")?,
                native_binding_generation: row.get("delivery_generation")?,
                dynamic_payload_digest: row.get("dynamic_payload_digest")?,
                bootstrap_redelivery_revision: row.get("bootstrap_redelivery_revision")?,
                runtime_attachment_auth_receipt_digest: row
                    .get("runtime_attachment_auth_receipt_digest")?,
            },
        }))
    }

    pub(super) fn matches(&self, payload: &str) -> Result<bool> {
        Ok(self.metadata.digest(&sha256_text(payload))? == self.expected)
    }
}
