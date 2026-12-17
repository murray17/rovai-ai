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

    #[test]
    fn registry_projects_the_complete_closed_matrix() {
        let registry = AgentRuntimeAdapterRegistry::default();
        let matrix = registry.platform_admission_matrix();
        assert_eq!(
            matrix.len(),
            AdapterKind::ALL.len() * HostPlatformKey::ALL.len()
        );
        for kind in AdapterKind::ALL {
            let linux = match kind {
                AdapterKind::AntigravityApp
                | AdapterKind::DeepseekHarness
                | AdapterKind::KiloCli
                | AdapterKind::MinimaxCodeCli => Qualified,
                AdapterKind::HermesCli => Enabled,
                AdapterKind::CursorAgent | AdapterKind::ClineCli => NotQualified,
                _ => Preview,
            };
            let windows = match kind {
                AdapterKind::ClineCli | AdapterKind::CursorAgent => NotQualified,
                AdapterKind::CommandCodeCli => Preview,
                AdapterKind::HermesCli => Enabled,
                _ => Qualified,
            };
            let (arm64, x64) = match kind {
                AdapterKind::ClineCli | AdapterKind::CursorAgent => (NotQualified, NotQualified),
                AdapterKind::AntigravityApp => (Qualified, Enabled),
                AdapterKind::GooseCli | AdapterKind::KiloCli | AdapterKind::CommandCodeCli => {
                    (Preview, Preview)
                }
                AdapterKind::HermesCli => (Enabled, Enabled),
                AdapterKind::MinimaxCodeCli => (Preview, Qualified),
                AdapterKind::ZcodeApp => (Qualified, Preview),
                _ => (Qualified, Qualified),
            };
            for platform in HostPlatformKey::ALL {
                let admission = registry.platform_admission(kind, platform);
                let mut rows = matrix
                    .iter()
                    .filter(|row| row.runtime_kind() == kind && row.platform() == platform);
                assert_eq!(rows.next(), Some(&admission));
                assert!(rows.next().is_none());

                let expected = match platform {
                    HostPlatformKey::LinuxX64 => linux,
                    HostPlatformKey::WindowsX64 => windows,
                    HostPlatformKey::MacosArm64 => arm64,
                    HostPlatformKey::MacosX64 => x64,
                };
                let status = admission.status();
                assert_eq!(status, expected, "{kind:?} {platform:?}");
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
        }
    }
}
