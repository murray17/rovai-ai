use serde::{Deserialize, Serialize};

pub mod local_ipc;
pub(crate) mod private_storage;
#[cfg(windows)]
pub(crate) mod windows_file_tree;
#[cfg(windows)]
pub(crate) mod windows_security;

#[cfg(windows)]
pub use private_storage::{WebAuthPathError, atomic_write_web_auth_bytes, open_web_auth_read_file};
pub use private_storage::{
    WindowsBootstrapLayout, WindowsDataRootLayout, atomic_write_private_bytes,
    open_private_read_file, prepare_private_directory, prepare_windows_bootstrap_root,
    prepare_windows_data_root,
};

/// Closed identity for build targets Rovai can ship.
///
/// This is not host-envelope or Runtime Platform Admission evidence. Callers
/// must evaluate those authorities separately before enabling execution.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum HostPlatformKey {
    MacosArm64,
    MacosX64,
    WindowsX64,
    LinuxX64,
}

impl HostPlatformKey {
    pub const ALL: [Self; 4] = [
        Self::MacosArm64,
        Self::MacosX64,
        Self::WindowsX64,
        Self::LinuxX64,
    ];

    pub const fn as_str(self) -> &'static str {
        match self {
            Self::MacosArm64 => "macos-arm64",
            Self::MacosX64 => "macos-x64",
            Self::WindowsX64 => "windows-x64",
            Self::LinuxX64 => "linux-x64",
        }
    }

    pub const fn current() -> Option<Self> {
        CURRENT_HOST_PLATFORM
    }
}

#[cfg(all(target_os = "macos", target_arch = "aarch64"))]
const CURRENT_HOST_PLATFORM: Option<HostPlatformKey> = Some(HostPlatformKey::MacosArm64);

#[cfg(all(target_os = "macos", target_arch = "x86_64"))]
const CURRENT_HOST_PLATFORM: Option<HostPlatformKey> = Some(HostPlatformKey::MacosX64);

#[cfg(all(target_os = "windows", target_arch = "x86_64"))]
const CURRENT_HOST_PLATFORM: Option<HostPlatformKey> = Some(HostPlatformKey::WindowsX64);

#[cfg(all(target_os = "linux", target_arch = "x86_64"))]
const CURRENT_HOST_PLATFORM: Option<HostPlatformKey> = Some(HostPlatformKey::LinuxX64);

#[cfg(not(any(
    all(target_os = "macos", target_arch = "aarch64"),
    all(target_os = "macos", target_arch = "x86_64"),
    all(target_os = "windows", target_arch = "x86_64"),
    all(target_os = "linux", target_arch = "x86_64")
)))]
const CURRENT_HOST_PLATFORM: Option<HostPlatformKey> = None;
