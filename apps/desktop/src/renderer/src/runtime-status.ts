import { uiAttribute } from './interface-language'
import type {
  AdapterKind,
  AgentProfile,
  HostPlatformKey,
  ProductRuntimeAvailability,
  RuntimePlatformAdmission
} from '@contracts'

export type RuntimeUserStatus =
  | 'unconfigured'
  | 'checking'
  | 'available'
  | 'authentication_required'
  | 'not_installed'
  | 'version_unsupported'
  | 'unavailable'
  | 'not_qualified'
  | 'unsupported'
  | 'unknown'

export interface RuntimeStatusPresentation {
  status: RuntimeUserStatus
  label: string
  detail: string | null
}

type RuntimeAvailabilityEvidence = { status: string } & Partial<Pick<
  ProductRuntimeAvailability,
  'runtimeKind' | 'checking' | 'reportedVersion' | 'diagnosticCode' | 'failure'
>>

function publicFailureDetail(
  availability: RuntimeAvailabilityEvidence,
  fallback: string
): string {
  const failure = availability.failure
  if (!failure) return fallback
  const detail = failure.detail?.trim()
  return detail && detail !== failure.summary
    ? `${failure.summary}\n${detail}`
    : failure.summary
}

function incompatibleRuntimeDetail(availability: RuntimeAvailabilityEvidence): string {
  const fallback = availability.reportedVersion
    ? uiAttribute('当前版本 {0} 不受支持，请更新后重试。', availability.reportedVersion)
    : uiAttribute('当前版本或必要能力不受支持，请更新后重试。')
  const detail = publicFailureDetail(availability, fallback)
  if (availability.runtimeKind !== 'deepseek-harness' || detail.includes('0.1.5-rc.2')) {
    return detail
  }
  return `${detail}\n${uiAttribute('DeepSeek Harness 需要 0.1.5-rc.2 或更高版本。')}`
}

const STATUS_LABELS: Record<RuntimeUserStatus, string> = {
  unconfigured: '未配置智能体',
  checking: '正在检查…',
  available: '可用',
  authentication_required: '认证未通过',
  not_installed: '未检测到',
  version_unsupported: '版本不支持',
  unavailable: '不可用',
  not_qualified: '当前平台尚未验证',
  unsupported: '此平台不支持',
  unknown: '暂时无法确认'
}

function presentation(
  status: RuntimeUserStatus,
  detail: string | null = null
): RuntimeStatusPresentation {
  return { status, label: uiAttribute(STATUS_LABELS[status]), detail }
}

export function runtimeAvailabilityPresentation(
  availability: RuntimeAvailabilityEvidence | null,
  pending = false
): RuntimeStatusPresentation {
  if (!availability) {
    return pending
      ? presentation('checking')
      : presentation('unknown', uiAttribute('尚未检测到可执行入口。'))
  }
  if (availability.diagnosticCode === 'runtime_startup_configuration_invalid') {
    return {
      status: 'unavailable',
      label: uiAttribute('配置异常'),
      detail: uiAttribute('启动设置已损坏，请重新选择程序或恢复自动检测后保存。')
    }
  }

  switch (availability.status) {
    case 'detecting':
    case 'checking':
      return presentation('checking')
    case 'found_uninspected':
    case 'light_ready':
    case 'installed_unverified':
      return presentation('available')
    case 'ready':
      if (availability.runtimeKind === 'zcode-app') {
        return presentation(
          'available',
          uiAttribute('已加载本机原生配置并连接成功；本次检查未调用模型，生成能力、余额和高级能力将在实际任务中确认。')
        )
      }
      return presentation(
        'available',
        availability.checking ? uiAttribute('正在后台刷新最近一次检查结果。') : null
      )
    case 'refresh_failed_using_last_success':
      return presentation(
        'available',
        uiAttribute('后台刷新失败，当前继续使用最近一次可用结果。')
      )
    case 'authentication_required':
      return presentation(
        'authentication_required',
        publicFailureDetail(availability, uiAttribute('请检查该智能体的登录状态或凭据配置。'))
      )
    case 'needs_attention':
      return {
        status: 'unavailable',
        label: uiAttribute('需要处理'),
        detail: publicFailureDetail(
          availability,
          uiAttribute('最近一次智能体验证未完成，请重试扫描或检查，并按诊断提示处理。')
        )
      }
    case 'missing':
    case 'path_missing':
      return presentation(
        'not_installed',
        publicFailureDetail(availability, uiAttribute('本机未找到可用的智能体入口。'))
      )
    case 'incompatible':
      return presentation(
        'version_unsupported',
        incompatibleRuntimeDetail(availability)
      )
    case 'disabled':
      return presentation('unavailable', uiAttribute('该智能体已停用。'))
    default:
      return presentation('unknown')
  }
}

export function runtimePlatformAdmissionFor(
  hostPlatform: HostPlatformKey | null,
  admissions: readonly RuntimePlatformAdmission[],
  runtimeKind: AdapterKind
): RuntimePlatformAdmission | null {
  if (!hostPlatform) return null
  return admissions.find((row) => (
    row.platform === hostPlatform && row.runtimeKind === runtimeKind
  )) ?? null
}

export function runtimePlatformAdmissionAllowsUse(
  admission: RuntimePlatformAdmission | null
): boolean {
  return admission?.status === 'enabled' || admission?.status === 'qualified' || admission?.status === 'preview'
}

export function runtimeProductPresentation(
  admission: RuntimePlatformAdmission | null,
  availability: ProductRuntimeAvailability | null,
  pending = false
): RuntimeStatusPresentation {
  if (!admission) {
    return pending
      ? presentation('checking')
      : presentation('unknown', uiAttribute('尚无当前平台的智能体准入信息。'))
  }
  if (admission.status === 'not_qualified') {
    const windows = admission.platform === 'windows-x64'
    return {
      status: 'not_qualified',
      label: windows ? uiAttribute('Windows 尚未验证') : uiAttribute('当前平台尚未验证'),
      detail: windows
        ? uiAttribute('该智能体尚未完成 Windows 资格验证；这不是本机安装、登录或扫描故障。')
        : uiAttribute('该智能体尚未完成当前平台资格验证；这不是本机安装、登录或扫描故障。')
    }
  }
  if (admission.status === 'unsupported') {
    return presentation('unsupported', uiAttribute('该智能体不支持当前平台。'))
  }
  return runtimeAvailabilityPresentation(availability, pending)
}

export function memberRuntimePresentation(
  agent: AgentProfile,
  selectedRuntimeKind: AdapterKind | null,
  availability: ProductRuntimeAvailability | null,
  pending = false,
  admission: RuntimePlatformAdmission | null = null,
  platformAdmissionKnown = false
): RuntimeStatusPresentation {
  if (!selectedRuntimeKind) return presentation('unconfigured')

  const availabilityStatus = admission || platformAdmissionKnown
    ? runtimeProductPresentation(admission, availability, pending)
    : runtimeAvailabilityPresentation(availability, pending)
  const isPersistedSelection =
    selectedRuntimeKind === agent.runtimeConfiguration?.adapterKind

  if (!isPersistedSelection) return availabilityStatus

  if (agent.runtimeReadiness.status === 'ready') {
    if (
      availabilityStatus.status === 'authentication_required'
      || availabilityStatus.status === 'not_installed'
      || availabilityStatus.status === 'version_unsupported'
      || availabilityStatus.status === 'unavailable'
      || availabilityStatus.status === 'not_qualified'
      || availabilityStatus.status === 'unsupported'
    ) {
      return availabilityStatus
    }
    return presentation(
      'available',
      availabilityStatus.status === 'checking'
        ? uiAttribute('正在后台刷新最近一次检查结果。')
        : availabilityStatus.detail
    )
  }

  if (agent.runtimeReadiness.status === 'light_ready' || agent.runtimeReadiness.status === 'installed_unverified') {
    if (availabilityStatus.status === 'not_qualified' || availabilityStatus.status === 'unsupported') return availabilityStatus
    return presentation('available')
  }

  const blockerCodes = new Set(agent.runtimeReadiness.blockers.map((blocker) => blocker.code))
  if (blockerCodes.has('runtime_authentication_required')) {
    return presentation('authentication_required', uiAttribute('请检查该智能体的登录状态或凭据配置。'))
  }

  if (agent.runtimeReadiness.status === 'needs_attention') {
    const environmentBlocker = [
      'runtime_probe_required',
      'runtime_snapshot_stale',
      'adapter_installation_missing',
      'adapter_installation_disabled'
    ].some((code) => blockerCodes.has(code))
    if (!environmentBlocker) {
      return presentation(
        'unavailable',
        uiAttribute('当前配置已失效，请检查模型、参数或权限后重新保存。')
      )
    }
  }

  if (
    availabilityStatus.status !== 'available'
    && availabilityStatus.status !== 'unknown'
  ) {
    return availabilityStatus
  }

  if (agent.runtimeReadiness.status === 'needs_attention') {
    return presentation(
      'unavailable',
      uiAttribute('当前配置已失效，请检查模型、参数或权限后重新保存。')
    )
  }
  return presentation('unavailable')
}

export function runtimeReadinessLabel(
  status: AgentProfile['runtimeReadiness']['status']
): string | null {
  return ({
    runtime_not_configured: uiAttribute('未配置智能体'),
    needs_attention: uiAttribute('不可用'),
    light_ready: null,
    installed_unverified: null,
    ready: null
  })[status]
}
