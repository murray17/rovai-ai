use serde::Serialize;

use crate::{agent_profile::AdapterKind, platform::HostPlatformKey};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum RuntimePlatformAdmissionStatus {
    Enabled,
    Qualified,
    Preview,
    NotQualified,
    Unsupported,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub enum RuntimePlatformAdmissionReasonCode {
    #[serde(rename = "runtime_platform.qualification_evidence_missing")]
    QualificationEvidenceMissing,
    #[serde(rename = "runtime_platform.adapter_not_implemented")]
    AdapterNotImplemented,
    #[serde(rename = "runtime_platform.upstream_unsupported")]
    UpstreamUnsupported,
    #[serde(rename = "runtime_platform.authentication_unqualified")]
    AuthenticationUnqualified,
    #[serde(rename = "runtime_platform.session_unqualified")]
    SessionUnqualified,
    #[serde(rename = "runtime_platform.builtin_transport_unqualified")]
    BuiltinTransportUnqualified,
    #[serde(rename = "runtime_platform.lifecycle_unqualified")]
    LifecycleUnqualified,
    #[serde(rename = "runtime_platform.filesystem_semantics_unqualified")]
    FilesystemSemanticsUnqualified,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RuntimePlatformAdmission {
    runtime_kind: AdapterKind,
    platform: HostPlatformKey,
    status: RuntimePlatformAdmissionStatus,
    reason_code: Option<RuntimePlatformAdmissionReasonCode>,
}

impl RuntimePlatformAdmission {
    /// Ordinary product availability without claiming completed qualification.
    pub fn enabled(runtime_kind: AdapterKind, platform: HostPlatformKey) -> Self {
        Self {
            runtime_kind,
            platform,
            status: RuntimePlatformAdmissionStatus::Enabled,
            reason_code: None,
        }
    }

    pub fn qualified(runtime_kind: AdapterKind, platform: HostPlatformKey) -> Self {
        Self {
            runtime_kind,
            platform,
            status: RuntimePlatformAdmissionStatus::Qualified,
            reason_code: None,
        }
    }

    pub fn not_qualified(
        runtime_kind: AdapterKind,
        platform: HostPlatformKey,
        reason_code: RuntimePlatformAdmissionReasonCode,
    ) -> Self {
        Self {
            runtime_kind,
            platform,
            status: RuntimePlatformAdmissionStatus::NotQualified,
            reason_code: Some(reason_code),
        }
    }

    pub fn preview(
        runtime_kind: AdapterKind,
        platform: HostPlatformKey,
        reason_code: RuntimePlatformAdmissionReasonCode,
    ) -> Self {
        Self {
            runtime_kind,
            platform,
            status: RuntimePlatformAdmissionStatus::Preview,
            reason_code: Some(reason_code),
        }
    }

    pub fn unsupported(
        runtime_kind: AdapterKind,
        platform: HostPlatformKey,
        reason_code: RuntimePlatformAdmissionReasonCode,
    ) -> Self {
        Self {
            runtime_kind,
            platform,
            status: RuntimePlatformAdmissionStatus::Unsupported,
            reason_code: Some(reason_code),
        }
    }

    pub const fn runtime_kind(&self) -> AdapterKind {
        self.runtime_kind
    }

    pub const fn platform(&self) -> HostPlatformKey {
        self.platform
    }

    pub const fn status(&self) -> RuntimePlatformAdmissionStatus {
        self.status
    }

    pub const fn reason_code(&self) -> Option<RuntimePlatformAdmissionReasonCode> {
        self.reason_code
    }

    pub const fn is_qualified(&self) -> bool {
        matches!(self.status, RuntimePlatformAdmissionStatus::Qualified)
    }

    pub const fn allows_runtime_use(&self) -> bool {
        matches!(
            self.status,
            RuntimePlatformAdmissionStatus::Enabled
                | RuntimePlatformAdmissionStatus::Qualified
                | RuntimePlatformAdmissionStatus::Preview
        )
    }

    pub const fn blocker_code(&self) -> Option<&'static str> {
        match self.status {
            RuntimePlatformAdmissionStatus::Enabled
            | RuntimePlatformAdmissionStatus::Qualified
            | RuntimePlatformAdmissionStatus::Preview => None,
            RuntimePlatformAdmissionStatus::NotQualified => Some("runtime_platform_not_qualified"),
            RuntimePlatformAdmissionStatus::Unsupported => Some("runtime_platform_unsupported"),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::agent_runtime_adapter::AgentRuntimeAdapterRegistry;
    use RuntimePlatformAdmissionStatus::{Enabled, NotQualified, Preview, Qualified, Unsupported};
    use serde_json::json;

    #[test]
    fn registry_projects_the_complete_closed_matrix() {
        let registry = AgentRuntimeAdapterRegistry::default();
        let matrix = registry.platform_admission_matrix();
        assert_eq!(
            matrix.len(),
            AdapterKind::ALL.len() * HostPlatformKey::ALL.len()
        );
        for kind in AdapterKind::ALL {
            for platform in HostPlatformKey::ALL {
                let admission = registry.platform_admission(kind, platform);
                let mut rows = matrix
                    .iter()
                    .filter(|row| row.runtime_kind() == kind && row.platform() == platform);
                assert_eq!(rows.next(), Some(&admission));
                assert!(rows.next().is_none());

                let status = admission.status();
                let (reason, blocker) = match status {
                    Enabled | Qualified => (None, None),
                    Preview => (
                        Some(RuntimePlatformAdmissionReasonCode::QualificationEvidenceMissing),
                        None,
                    ),
                    NotQualified => (
                        Some(RuntimePlatformAdmissionReasonCode::QualificationEvidenceMissing),
                        Some("runtime_platform_not_qualified"),
                    ),
                    Unsupported => panic!("unexpected unsupported row: {kind:?} {platform:?}"),
                };
                assert_eq!(admission.reason_code(), reason);
                assert_eq!(admission.blocker_code(), blocker);
                assert_eq!(admission.allows_runtime_use(), blocker.is_none());
                assert_eq!(admission.is_qualified(), status == Qualified);
            }

            let linux = registry.platform_admission(kind, HostPlatformKey::LinuxX64);
            let expected = match kind {
                AdapterKind::DeepseekHarness | AdapterKind::MinimaxCodeCli => Qualified,
                AdapterKind::HermesCli => Enabled,
                AdapterKind::CursorAgent | AdapterKind::ClineCli | AdapterKind::AntigravityApp => {
                    NotQualified
                }
                _ => Preview,
            };
            assert_eq!(linux.status(), expected, "{kind:?}");
        }
    }

    #[test]
    fn windows_catalog_projects_adapter_specific_admission() {
        let registry = AgentRuntimeAdapterRegistry::default();
        for kind in AdapterKind::ALL {
            let expected = match kind {
                AdapterKind::ClineCli | AdapterKind::CursorAgent | AdapterKind::AntigravityApp => {
                    NotQualified
                }
                AdapterKind::CommandCodeCli => Preview,
                AdapterKind::HermesCli => Enabled,
                _ => Qualified,
            };
            assert_eq!(
                registry
                    .platform_admission(kind, HostPlatformKey::WindowsX64)
                    .status(),
                expected,
                "{kind:?}"
            );
        }
    }

    #[test]
    fn macos_catalog_distinguishes_arm64_and_x64_qualification() {
        let registry = AgentRuntimeAdapterRegistry::default();
        for kind in AdapterKind::ALL {
            let (arm64, x64) = match kind {
                AdapterKind::ClineCli | AdapterKind::CursorAgent => (NotQualified, NotQualified),
                AdapterKind::GooseCli | AdapterKind::KiloCli | AdapterKind::CommandCodeCli => {
                    (Preview, Preview)
                }
                AdapterKind::HermesCli => (Enabled, Enabled),
                AdapterKind::MinimaxCodeCli => (Preview, Qualified),
                AdapterKind::AntigravityApp => (Preview, NotQualified),
                AdapterKind::ZcodeApp => (Qualified, Preview),
                _ => (Qualified, Qualified),
            };
            assert_eq!(
                registry
                    .platform_admission(kind, HostPlatformKey::MacosArm64)
                    .status(),
                arm64,
                "{kind:?}"
            );
            assert_eq!(
                registry
                    .platform_admission(kind, HostPlatformKey::MacosX64)
                    .status(),
                x64,
                "{kind:?}"
            );
        }
    }

    #[test]
    fn wire_projection_uses_contract_field_and_enum_names() {
        let registry = AgentRuntimeAdapterRegistry::default();
        for (platform, name) in [
            (HostPlatformKey::MacosArm64, "macos-arm64"),
            (HostPlatformKey::MacosX64, "macos-x64"),
            (HostPlatformKey::WindowsX64, "windows-x64"),
            (HostPlatformKey::LinuxX64, "linux-x64"),
        ] {
            for (kind, kind_name, status, reason) in [
                (
                    AdapterKind::DeepseekHarness,
                    "deepseek-harness",
                    "qualified",
                    None,
                ),
                (AdapterKind::HermesCli, "hermes-cli", "enabled", None),
                (
                    AdapterKind::CommandCodeCli,
                    "command-code-cli",
                    "preview",
                    Some("runtime_platform.qualification_evidence_missing"),
                ),
                (
                    AdapterKind::CursorAgent,
                    "cursor-agent",
                    "not_qualified",
                    Some("runtime_platform.qualification_evidence_missing"),
                ),
            ] {
                assert_eq!(
                    serde_json::to_value(registry.platform_admission(kind, platform)).unwrap(),
                    json!({
                        "runtimeKind": kind_name, "platform": name, "status": status, "reasonCode": reason
                    })
                );
            }
        }
        let unsupported = RuntimePlatformAdmission::unsupported(
            AdapterKind::Pi,
            HostPlatformKey::WindowsX64,
            RuntimePlatformAdmissionReasonCode::UpstreamUnsupported,
        );
        assert!(!unsupported.allows_runtime_use());
        assert!(!unsupported.is_qualified());
        assert_eq!(
            unsupported.blocker_code(),
            Some("runtime_platform_unsupported")
        );
        assert_eq!(
            serde_json::to_value(unsupported).unwrap(),
            json!({
                "runtimeKind": "pi", "platform": "windows-x64", "status": "unsupported",
                "reasonCode": "runtime_platform.upstream_unsupported"
            })
        );
    }
}
