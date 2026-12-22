import { useRef, useState } from 'react'
import { $getRoot, getNearestEditorFromDOMNode } from 'lexical'
import { composerDocumentToStructuredContent } from '../../../apps/desktop/src/renderer/src/composer-document'
import { ReturnToLatest } from '../../../apps/desktop/src/renderer/src/ReturnToLatest'
import { ExecutionLatestContext } from '../../../apps/desktop/src/renderer/src/useExecutionWindow'
import { createRoot } from 'react-dom/client'
import { TaskCapabilityProvider } from '../../../apps/desktop/src/renderer/src/TaskCapabilityProvider'
import { desktopThreadClient } from '../../../apps/desktop/src/renderer/src/desktop-camp-client'
import type {
  AgentProfile,
  ComposerDocument,
  AgentRunView,
  AgentRunExecutionBlock,
  AgentRunExecutionEvidenceView,
  ThreadComposerDraftView,
  ThreadOpenMessageCoverage,
  ThreadOpenProjection,
  LocalAttachmentOwnerLocator,
  NavigationThreadItem,
  NavigationSnapshot
} from '@contracts'
import { AppHeader, campOpenProjectionAsSnapshot } from '../../../apps/desktop/src/renderer/src/App'
import { ThreadWorkspace, RunExecutionDisclosure, type ThreadInspectorTab } from '../../../apps/desktop/src/renderer/src/ThreadWorkspace'
import { ThreadNavigation } from '../../../apps/desktop/src/renderer/src/ThreadNavigation'
import { loadLocalThreadComposerDraft, saveLocalThreadComposerDraft } from '../../../apps/desktop/src/renderer/src/camp-composer-local-store'
import { CurrentUserProfileContext } from '../../../apps/desktop/src/renderer/src/CurrentUserProfile'
import { DEFAULT_CURRENT_USER_PROFILE, type CurrentUserProfile } from '@contracts'
import '../../../apps/desktop/src/renderer/src/styles.css'

let steerFixture = false
let steerFixtureRevision = 0
let steerSent: {mode: string | undefined; attachments: number; recipients: string[]; targets: Array<{agentRunId: string; executionEpoch: number}>} | null = null
const now = '2026-08-31T00:00:00Z'
const threadId = 'rvcamp_01m0wzxbb8e1ht984tsbjmysfe'
const inputHistoryMode = new URLSearchParams(location.search).has('inputHistory')
const singleChatEntryMode = new URLSearchParams(location.search).has('singleChatEntry')
const singleChatEntryReads: string[] = []
let singleChatEntryPending = true
let releaseSingleChatEntryList: () => void
const singleChatEntryGate = new Promise<void>(resolve => {
  releaseSingleChatEntryList = () => { singleChatEntryPending = false; resolve() }
})
const inputHistoryReads: string[] = []
const inputHistorySends: ComposerDocument[] = []
const recallContent: ComposerDocument = { version: 2, segments: [
  { kind: 'atom', atom: { type: 'member', agentId: 'agent-2' } },
  { kind: 'text', text: ' 历史问题 ' },
  { kind: 'atom', atom: { type: 'skill', skillId: 'recall-skill', nameAtSend: 'recall-skill' } }
] }
const fullNarration = `BODY_A ${'完整正文🙂 '.repeat(5000)} LONG_BODY_A_END`
let textReadFailures = 1
const textEvidence: AgentRunExecutionEvidenceView[] = [
  ['A', 'agent.text.block', { blockId: 'A', itemId: 'A', text: 'BODY_A preview', status: 'completed' }],
  ['tool1', 'runtime.action', { toolCallId: 'tool1', title: 'Tool One', status: 'completed' }],
  ['B', 'agent.text.block', { blockId: 'B', itemId: 'B', text: 'BODY_B intermediate', status: 'completed' }],
  ['tool2', 'runtime.action', { toolCallId: 'tool2', title: 'Tool Two', status: 'completed' }],
  ['C', 'agent.text.block', { blockId: 'C', itemId: 'C', text: 'BODY_C interrupted', status: 'interrupted' }],
  ['reasoning', 'agent.thought.block', { blockId: 'reasoning', text: 'HIDDEN_REASONING', status: 'completed' }]
].map(([id, eventType, payload], index) => ({ id: id as string, agentRunId: 'text-run', executionEpoch: 1,
  sequence: (index + 1) * 10, eventType: eventType as string, payload,
  kind: eventType === 'runtime.action' ? 'step' : 'narration', phase: 'completed',
  contentBlobId: id === 'A' ? 'text-blob' : null, contentByteCount: id === 'A' ? 80_000 : 80,
  isTruncated: id === 'A', occurredAt: now }))
const textRun: AgentRunView = {
  id: 'text-run', threadTurnId: 'turn-text', conversationId: 'conversation-text', agentId: 'agent_1',
  taskId: null, responsibilityKey: 'direct:agent_1', responsibilityGeneration: 0, purpose: 'Text acceptance',
  completionRole: 'required', status: 'cancelled', waitReason: null, cancelRequestedAt: now,
  cancelReasonCode: 'user_cancelled', cancelAcknowledgedAt: now, executionEpoch: 1,
  terminalResolutionSource: null, terminalReasonCode: null, failure: null, runtimeModel: null,
  permissionSemantics: 'runtime_managed_v2', invocationKind: 'direct', triggerDeliveryGeneration: 0,
  a2aParentAgentRunId: null, a2aRootAgentRunId: null, a2aDepth: 0, executionEvidenceCount: 6,
  hasUnsettledExternalEffects: false, workspace: { path: '/fixture' }, startingGitObservation: null,
  endingGitObservation: null, version: 1, createdAt: now, startedAt: now, endedAt: now, updatedAt: now
}
const attachmentReviewMode = new URLSearchParams(window.location.search).get('review') === 'attachments'
const executionRequests: { beforeSequence: number | null; limit: number }[] = []
const executionGroupRequests: { groupSequence: number; beforeSequence: number | null; afterSequence?: number }[] = []
const executionContentReads: string[] = []
const executionChanges: number[] = []
let executionThrough = 1000
const executionTails = new Map<string, number>()
let executionReadFailure = false
let runningExecutionScenario = false
let commandInteraction = false
let blockScenario: 'regular' | 'short' | 'long' | 'sparse' = 'regular'
const pendingCommandResults = new Map<string, { resolve(): void; reject(error: Error): void }>()
const executionRun = { ...textRun, id: 'window-run', executionEvidenceCount: 1000 }
function windowEvidence(sequence: number): AgentRunExecutionEvidenceView {
  const id = `window-${sequence}`
  if (commandInteraction && sequence === 81) return {
    id, agentRunId: executionRun.id, executionEpoch: 1, sequence, revision: 1, changeSequence: sequence,
    eventType: 'runtime.compaction.display', kind: 'step', phase: 'started',
    payload: { schemaVersion: 1, compactionId: 'fixture-compact', adapterKind: 'codex-cli',
      phase: 'started', tokens: { before: 12345 }, summaryText: '压缩摘要预览' },
    contentBlobId: 'fixture-compact-body', contentByteCount: 2000, isTruncated: true, occurredAt: now
  }
  const narration = !commandInteraction && !['long', 'sparse'].includes(blockScenario) && sequence % (blockScenario === 'short' ? 2 : 8) === 0
  const file = sequence === 999
  return {
    id, agentRunId: executionRun.id, executionEpoch: 1, sequence, revision: 1, changeSequence: sequence,
    eventType: narration ? 'agent.text.block' : 'activity.completed',
    kind: narration ? 'narration' : 'command', phase: 'completed',
    payload: narration ? { blockId: id, itemId: id, text: blockScenario === 'short' ? `记录 ${sequence}` : `记录 ${sequence}：${'这一页的执行说明。'.repeat(30)}`, status: 'completed' }
      : { item: { id, type: file ? 'fileChange' : blockScenario === 'sparse' && sequence <= 200 ? 'agentMessage' : 'commandExecution', status: 'completed', command: file ? undefined : commandInteraction && sequence === 79 ? "sed -n '1,10p' src/a.ts; sed -n '1,10p' src/b.ts" : `TOKEN=fixture-value echo ${sequence}` } },
    canonical: narration ? null : {
      operationId: id, classifierVersion: 'activity-v4', activityDomain: file ? 'file' : 'shell',
      semanticKind: file ? 'file.write' : 'shell.execute', toolName: null,
      presentationHint: file ? '编辑文件' : '执行命令', phase: commandInteraction && sequence === 80 ? 'started' : 'terminal', outcome: commandInteraction && sequence === 80 ? 'unknown' : 'succeeded',
      credibility: 'runtime_structured', coverageLevel: 'fine_grained', sourceAuthority: 'runtime',
      sourceEvidenceIds: [id], firstEvidenceSequence: sequence, lastEvidenceSequence: sequence, revision: 1,
      diffProjection: file ? { schemaVersion: 1, source: 'runtime_reported', revision: 1, sourceEvidenceIds: [id],
        status: 'available', semanticKind: 'unified_diff_snapshot', entries: [{ path: 'fixture.ts', changeKind: 'update', additions: 1, deletions: 1, diff: '' }] } : null
    }, contentBlobId: null, contentByteCount: 100, isTruncated: !narration, occurredAt: now
  }
}
function windowBlocks(): AgentRunExecutionBlock[] {
  const blocks: AgentRunExecutionBlock[] = []
  for (let sequence = 1; sequence <= executionThrough; sequence++) {
    let item = windowEvidence(sequence)
    const tool = item.eventType === 'activity.completed'
    if (runningExecutionScenario && item.kind === 'narration') item = {
      ...item, isTruncated: true, contentBlobId: `body-${item.id}`, payload: { ...item.payload, text: '正文预览' }
    }
    let block = tool ? blocks.at(-1) : undefined
    if (!block || block.kind !== 'toolGroup') {
      block = { key: `${tool ? 'tools' : 'item'}:${sequence}`, kind: tool ? 'toolGroup' : 'item',
        sequence, lastSequence: sequence, changeSequence: sequence, toolCount: 0,
        counts: { completed: 0, failed: 0, stopped: 0, recorded: 0, running: 0, waiting: 0 }, evidence: [] }
      blocks.push(block)
    }
    block.lastSequence = sequence; block.changeSequence = sequence; block.evidence = [item]
    if (tool && !(blockScenario === 'sparse' && sequence <= 200)) { block.toolCount++; block.counts[item.canonical?.phase === 'started' ? 'running' : 'completed']++ }
  }
  return blocks
}
const createAgent = (
  agentId: string,
  displayName: string,
  teamRole: string,
  memberOrder: number,
  accent: string
): AgentProfile => ({
  agentId, displayName, avatarRef: null, accent, teamRole,
  professionalResponsibilities: '在隔离验收 Camp 中提供稳定的界面数据。', personalityTraits: [],
  workingPrinciples: '', growthTopic: '', defaultCapabilities: [], presence: 'present',
  runtimeConfiguration: { adapterKind: 'opencode-cli', model: { mode: 'runtime_default' },
    permissions: { adapterKind: 'opencode-cli', schemaVersion: 1, values: {} } },
  runtimeReadiness: { status: 'ready', blockers: [] }, memberOrder, version: 1,
  createdAt: now, updatedAt: now, removedAt: null
})
const agents = [
  createAgent('agent-1', '爱丽丝', '五号街卖花女', 0, '#a65f4a'),
  createAgent('agent-2', '奥黛丽', '正义小姐 · 观众途径', 1, '#39777a'),
  createAgent('agent-3', '雾切响子', '超高校级的侦探', 2, '#74628f'),
  createAgent('agent-4', '药师寺惠', '机兵驾驶员 · 咲良高校学生', 3, '#9a6a32')
]
const agent = agents[0]
const messages: ThreadOpenProjection['messages'] = Array.from({ length: 61 }, (_, index) => ({
  id: `message-${index + 1}`, sequence: index + 1, timelineGlobalSequence: null,
  authorType: index % 2 === 0 ? 'user' : 'agent', authorId: index % 2 === 0 ? 'local_user' : agent.agentId,
  sourceAgentRunId: null, body: `第 ${index + 1} 条消息：保留较早历史和当前阅读位置。`,
  content: [{ kind: 'text', text: `第 ${index + 1} 条消息：保留较早历史和当前阅读位置。` }],
  attachments: [], addressMode: 'default', addressedAgentIds: [agent.agentId],
  replyToThreadMessageId: null, threadTurnId: null, presentation: null,
  createdAt: new Date(Date.parse(now) + index * 60_000).toISOString()
}))
const coverage = (count: number) => ({ loadedCount: count, totalCount: count, omittedCount: 0, complete: true })
const projection = (count: number): ThreadOpenProjection => ({
  schemaVersion: 7, throughGlobalSequence: count, tasksEnabled: true,
  thread: { id: threadId, title: '仅业务投影的会话刷新', activationState: 'active', projectBindingKind: 'directory',
    projectPath: '/fixture/workspace', defaultLeadAgentId: agent.agentId, membershipGeneration: 1, version: 1,
    createdAt: now, updatedAt: now },
  members: agents.map((member) => ({
    agentId: member.agentId, displayName: member.displayName, avatarRef: null, teamRole: member.teamRole,
    accent: member.accent ?? '', membershipStatus: 'active' as const, leaveRequestedAt: null,
    profilePresence: 'present' as const, memberOrder: member.memberOrder,
    isDefaultLead: member.agentId === agent.agentId, version: 1
  })),
  membershipReconciliations: [],
  tasks: [{ taskId: 'task-1', threadId, title: '检查业务投影', description: '任务仍然直接来自业务数据，不读取审计事件。',
    status: 'blocked', assigneeAgentId: agent.agentId,
    blockedReason: '业务状态原因', completionSummary: null, cancelReason: null,
    createdByType: 'user', createdById: 'local_user', sourceAgentRunId: null,
    closedByType: null, closedById: null, closedByAgentRunId: null,
    version: 1, createdAt: messages[23].createdAt, updatedAt: messages[23].createdAt, closedAt: null, availableActions: ['update'] }],
  messages: messages.slice(count - 20, count), messageDeliveries: [],
  turns: [{ id: 'stopped-turn', triggerType: 'camp_message', triggerId: 'message-24', status: 'cancelled',
    cancelRequestedAt: messages[23].createdAt, aggregateReasonCode: null, version: 1,
    createdAt: now, updatedAt: messages[23].createdAt, endedAt: messages[23].createdAt,
    executionBudget: { schemaVersion: 1, acceptedAt: now, deadlineAt: messages[60].createdAt,
      elapsedSeconds: 3600, maxAgentRunResponsibilities: 32, maxAcceptedA2a: 16,
      allocatedAgentRunResponsibilities: 1, acceptedA2a: 0, exhaustedAt: null, exhaustionReason: null,
      exhaustionCommandId: null } }],
  agentRuns: [], executionEvidence: [], approvals: [],
  agentRunFileChanges: [{ schemaVersion: 2, agentRunId: 'completed-run', executionEpoch: 1,
    files: [{ evidenceFileId: 'file-1', path: 'src/fixture.ts', changeKind: 'update',
      presentationKind: 'operation_history', operationCount: 1 }],
    fileCount: 1, operationCount: 1, completedAt: messages[23].createdAt }],
  coverage: { tasks: coverage(1), messages: { ...coverage(count), loadedCount: 20, omittedCount: count - 20,
    complete: false, hasEarlier: true, oldestLoadedSequence: count - 19, newestLoadedSequence: count },
    messageDeliveries: coverage(0), turns: coverage(1), agentRuns: coverage(0), executionEvidence: coverage(0), approvals: coverage(0) }
})
// The reader has loaded an earlier page through the existing history API.
const earlier = { ...campOpenProjectionAsSnapshot(projection(60)),
  messages: messages.slice(0, 40).map(message => ({ ...message, timelineGlobalSequence: message.sequence })) }
let current = campOpenProjectionAsSnapshot(projection(60), earlier)
const recallMessages = Array.from({ length: 22 }, (_, index) => ({
  ...current.messages[0], id: `recall-${21 - index}`, sequence: index + 1,
  authorType: 'user' as const, authorId: 'local_user', withdrawn: false, version: 1,
  body: index === 21 ? '历史问题' : `old ${21 - index}`,
  content: index === 21 ? composerDocumentToStructuredContent(recallContent) : [{ kind: 'text' as const, text: `old ${21 - index}` }]
}))
if (inputHistoryMode) current = { ...current, messages: [], agentRuns: [], turns: [], timeline: [] }

let updateSnapshot: (snapshot: typeof current) => void
let updateCurrentUserProfile: (profile: CurrentUserProfile) => void
let updateMessageHistory: (coverage: ThreadOpenMessageCoverage | null) => void
let completeEntrySnapshot: () => void
let closeTask: () => void
type FixtureImageResult = { displayName: string; mediaType: string; data: string }
const mockImageResult = (
  displayName: string,
  accent: string,
  secondary: string,
  label: string
): FixtureImageResult => ({
  displayName,
  mediaType: 'image/svg+xml',
  data: btoa(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="720" viewBox="0 0 1200 720">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${accent}"/><stop offset="1" stop-color="${secondary}"/></linearGradient></defs>
    <rect width="1200" height="720" rx="42" fill="url(#g)"/>
    <rect x="76" y="74" width="1048" height="572" rx="28" fill="#f7f8f8" fill-opacity=".91"/>
    <circle cx="126" cy="121" r="10" fill="${accent}"/><circle cx="158" cy="121" r="10" fill="${secondary}"/><circle cx="190" cy="121" r="10" fill="#d3a45f"/>
    <rect x="116" y="184" width="236" height="390" rx="20" fill="${accent}" fill-opacity=".13"/>
    <rect x="392" y="184" width="672" height="74" rx="18" fill="${secondary}" fill-opacity=".16"/>
    <rect x="392" y="290" width="286" height="208" rx="22" fill="${accent}" fill-opacity=".28"/>
    <rect x="706" y="290" width="358" height="98" rx="20" fill="${secondary}" fill-opacity=".22"/>
    <rect x="706" y="412" width="358" height="86" rx="20" fill="#d3a45f" fill-opacity=".25"/>
    <text x="392" y="562" fill="#35434d" font-family="-apple-system,sans-serif" font-size="34" font-weight="700">${label}</text>
  </svg>`)
})
const reviewImages = [
  mockImageResult('会话布局参考.svg', '#526f88', '#9fb2bf', 'CAMP LAYOUT'),
  mockImageResult('附件密度参考.svg', '#39777a', '#8fbeb7', 'ATTACHMENT DENSITY'),
  mockImageResult('交付卡片参考.svg', '#a65f4a', '#d3a45f', 'DELIVERY CARDS')
]
let imageResult: FixtureImageResult = reviewImages[0]
let imageResultsById = new Map<string, FixtureImageResult>()
let draft: ThreadComposerDraftView = { threadId, body: '', content: { version: 2, segments: [] }, revision: 1, attachments: [], quotes: [],
  replyIntent: null, continuationIntent: null, updatedAt: now, expiresAt: null }

const attachmentFile = (id: string, displayName: string, mediaType: string, options: {
  previewKind?: 'image' | 'none'
  kind?: 'file' | 'directory'
  fileCount?: number
} = {}) => ({
  id, displayName, kind: options.kind ?? 'file', fileCount: options.fileCount ?? 1,
  mediaType, byteSize: id.length * 2048, previewKind: options.previewKind ?? 'none',
  availability: 'available' as const
})
const draftAttachmentId = (index: number): string => `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`

function installAttachmentSurfaceState(result: FixtureImageResult): void {
  const supplied = { ...result, displayName: result.displayName || '会话布局参考' }
  imageResult = supplied
  const imageVariants = [supplied, reviewImages[1], reviewImages[2]]
  imageResultsById = new Map([
    ['user-image-one', imageVariants[0]], ['user-image-two', imageVariants[1]], ['user-image-three', imageVariants[2]],
    ['agent-preview-one', imageVariants[2]], ['agent-preview-two', imageVariants[0]],
    ['agent-runtime-preview', imageVariants[1]],
    [draftAttachmentId(2), imageVariants[0]], [draftAttachmentId(3), imageVariants[1]], [draftAttachmentId(7), imageVariants[2]]
  ])
  const userAttachments = [
    attachmentFile('user-report', '调研说明.pdf', 'application/pdf'),
    attachmentFile('user-image-one', '参考界面.svg', 'image/svg+xml', { previewKind: 'image' }),
    attachmentFile('user-sheet', '附件矩阵.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'),
    attachmentFile('user-image-two', '布局标注.svg', 'image/svg+xml', { previewKind: 'image' }),
    attachmentFile('user-notes', '展示规则.md', 'text/markdown'),
    attachmentFile(
      'user-long-html',
      'rovai-file-reference-and-tab-icons-md-doc-code-larger.html',
      'text/html'
    ),
    attachmentFile('user-image-three', '交付样式.svg', 'image/svg+xml', { previewKind: 'image' }),
    attachmentFile('user-code', 'surface-spec.py', 'text/x-python'),
    attachmentFile('user-archive', '参考素材.zip', 'application/zip')
  ]
  const agentFiles = [
    attachmentFile('agent-web', 'rovai-file-surfaces.html', 'text/html'),
    attachmentFile('agent-code', 'file-icon-map.ts', 'text/typescript'),
    attachmentFile('agent-notes', 'implementation-notes.md', 'text/markdown'),
    attachmentFile('agent-pdf', 'attachment-spec.pdf', 'application/pdf'),
    attachmentFile('agent-word', 'copy-guide.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'),
    attachmentFile('agent-sheet', 'attachment-matrix.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'),
    attachmentFile('agent-slide', 'handoff-slides.pptx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'),
    attachmentFile('agent-image', 'corrupt-preview.webp', 'image/webp'),
    attachmentFile('agent-archive', 'design-export.zip', 'application/zip'),
    attachmentFile('agent-generic', 'handoff.asset', 'application/octet-stream')
  ]
  const agentImages = [
    attachmentFile('agent-preview-one', '交付预览一.svg', 'image/svg+xml', { previewKind: 'image' }),
    attachmentFile('agent-preview-two', '交付预览二.svg', 'image/svg+xml', { previewKind: 'image' })
  ]
  const composerFiles = [
    attachmentFile(draftAttachmentId(1), '文件展示参考.pdf', 'application/pdf'),
    attachmentFile(draftAttachmentId(2), '会话截图.svg', 'image/svg+xml', { previewKind: 'image' }),
    attachmentFile(draftAttachmentId(3), '布局参考.svg', 'image/svg+xml', { previewKind: 'image' }),
    attachmentFile(draftAttachmentId(4), '参考素材', 'inode/directory', { kind: 'directory', fileCount: 12 }),
    attachmentFile(draftAttachmentId(5), '交互记录.log', 'text/plain'),
    attachmentFile(draftAttachmentId(6), 'surface-spec.py', 'text/x-python'),
    attachmentFile(draftAttachmentId(7), '交付预览.svg', 'image/svg+xml', { previewKind: 'image' }),
    attachmentFile(draftAttachmentId(8), '导出结果.zip', 'application/zip'),
    attachmentFile(draftAttachmentId(9), 'icon-map.json', 'application/json')
  ]
  const draftBody = '请按交互稿核对附件尺寸、顺序、图标和视觉层级。'
  draft = {
    ...draft,
    body: draftBody,
    content: { version: 2, segments: [{ kind: 'text', text: draftBody }] },
    revision: draft.revision + 1,
    attachments: composerFiles.map((attachment) => ({
      ...attachment, state: 'ready' as const, errorMessage: null, createdAt: now
    }))
  }
  current = {
    ...current,
    thread: { ...current.thread, title: '附件呈现验收 · 全量 Mock Camp' },
    tasks: [], turns: [], agentRuns: [], agentRunFileChanges: [], messageDeliveries: [],
    messages: [{
      ...messages[0], id: 'attachment-surface-user', sequence: 101, authorType: 'user', authorId: 'local_user',
      sourceAgentRunId: null,
      body: '短消息。',
      content: [{ kind: 'text', text: '短消息。' }],
      attachments: userAttachments
    }, {
      ...messages[1], id: 'attachment-surface-agent', sequence: 102, authorType: 'agent', authorId: agent.agentId,
      sourceAgentRunId: 'attachment-output-run',
      body: '已按交互稿整理：正文在前，图片单独成组，十类交付文件在下方按行排列。',
      content: [{ kind: 'text', text: '已按交互稿整理：正文在前，图片单独成组，十类交付文件在下方按行排列。' }],
      attachments: [agentFiles[0], ...agentImages, ...agentFiles.slice(1)]
    }],
    agentRunImages: [{
      agentRunId: 'attachment-output-run', executionEpoch: 1, createdAt: now,
      images: [{ id: 'agent-runtime-preview', displayName: imageVariants[1].displayName,
        mediaType: imageVariants[1].mediaType, byteSize: atob(imageVariants[1].data).length }]
    }]
  }
}

if (attachmentReviewMode) installAttachmentSurfaceState(reviewImages[0])
let copiedPublicText = ''

Object.assign(window, { rovai: {
  platform: 'darwin', onEvent: () => () => {},
  clipboard: { write: async ({ text }: { text: string }) => { copiedPublicText = text } },
  request: async (method: string, params?: {
    cursor?: string | null
    imageId?: string
    evidenceId?: string
    agentRunId?: string
    afterChangeSequence?: number
    refreshEvidenceIds?: string[]
    projection?: string
    groupSequence?: number
    fromSequence?: number
    toSequence?: number
    afterSequence?: number
    beforeSequence?: number | null
    limit?: number
  }): Promise<unknown> => {
    if (singleChatEntryMode && method.startsWith('singleChat.')) singleChatEntryReads.push(method)
    if (method === 'preferences.tasks.get') return { enabled: true, headsUpAfterSequence: 0, observedThroughChangeSequence: 0 }
    if (method === 'singleChat.list') {
      if (!singleChatEntryMode) return []
      await singleChatEntryGate
      return [{ id: 'entry-single-chat', threadId, agentId: agent.agentId, version: 1, status: 'active',
        lastMessageSequence: 0, lastAcceptedPublicBoundarySequence: 0, activeAgentRunId: null,
        createdAt: now, updatedAt: now, endedAt: null }]
    }
    if (inputHistoryMode && method.startsWith('thread.messages.')) inputHistoryReads.push(method)
    if (steerFixture && method === 'thread.messages.anchors') return {schemaVersion:1,threadId,throughGlobalSequence:current.throughGlobalSequence,totalCount:0,items:[]}
    if (method === 'agentRunExecution.page') {
      const beforeSequence = params?.beforeSequence ?? null, afterSequence = params?.afterSequence ?? null
      const limit = params?.limit ?? 24
      const empty = params?.agentRunId?.startsWith('empty-failed-')
      const through = executionThrough
      const blocks = empty ? [] : windowBlocks()
      if (params?.groupSequence !== undefined) {
        const group = blocks.find(block => block.sequence === params.groupSequence && block.kind === 'toolGroup')
        if (!group) throw new Error('Missing fixture group')
        executionGroupRequests.push({ groupSequence: group.sequence, beforeSequence, ...(afterSequence === null ? {} : { afterSequence }) })
        if (executionReadFailure) throw new Error('Fixture group offline')
        const rows = Array.from({ length: group.lastSequence - group.sequence + 1 }, (_, i) => windowEvidence(group.sequence + i))
          .filter(item => (beforeSequence === null || item.sequence < beforeSequence) && (afterSequence === null || item.sequence > afterSequence))
        const evidence = afterSequence === null ? rows.slice(-limit) : rows.slice(0, limit)
        const hasMore = rows.length > limit
        return { schemaVersion: 3, threadId, agentRunId: executionRun.id, groupSequence: group.sequence,
          requestedBeforeSequence: beforeSequence, requestedAfterSequence: afterSequence,
          nextBeforeSequence: hasMore && afterSequence === null ? evidence[0].sequence : null,
          nextAfterSequence: hasMore && afterSequence !== null ? evidence.at(-1)!.sequence : null,
          throughChangeSequence: executionThrough, hasMore, evidence }
      }
      if (!empty) executionRequests.push({ beforeSequence, limit })
      if (runningExecutionScenario) await new Promise(resolve => setTimeout(resolve, 120))
      if (executionReadFailure && beforeSequence !== null) throw new Error('Fixture page offline')
      const rows = blocks.filter(block => (beforeSequence === null || block.sequence < beforeSequence)
        && (afterSequence === null || block.sequence > afterSequence))
      const selected = afterSequence === null ? rows.slice(-limit) : rows.slice(0, limit)
      const hasMore = rows.length > limit
      return { schemaVersion: 3, threadId, agentRunId: params?.agentRunId ?? executionRun.id,
        requestedBeforeSequence: beforeSequence, requestedAfterSequence: afterSequence,
        nextBeforeSequence: hasMore && afterSequence === null ? selected[0].sequence : null,
        nextAfterSequence: hasMore && afterSequence !== null ? selected.at(-1)!.sequence : null,
        throughSequence: empty ? 0 : through, throughChangeSequence: empty ? 0 : through,
        runtimePhase: 'executing', hasMore, blocks: selected, activeBlocks: [] }
    }
    if (method === 'agentRunExecution.changes') {
      const after = params?.afterChangeSequence ?? 0, limit = params?.limit ?? 96
      if (params?.groupSequence !== undefined) {
        const group = windowBlocks().find(block => block.sequence === params.groupSequence)!
        const evidence = Array.from({ length: group.lastSequence - group.sequence + 1 }, (_, i) => windowEvidence(group.sequence + i))
          .filter(item => item.sequence > after && item.sequence >= (params?.fromSequence ?? 0) && item.sequence <= (params?.toSequence ?? Infinity))
        const hasMore = evidence.length > limit
        evidence.length = Math.min(evidence.length, limit)
        return { schemaVersion: 2, threadId, agentRunId: executionRun.id, requestedAfterChangeSequence: after,
          nextAfterChangeSequence: hasMore ? evidence.at(-1)!.changeSequence : executionThrough,
          throughSequence: executionThrough, throughChangeSequence: executionThrough, hasMore, evidence, refreshedEvidence: [] }
      }
      const changed = windowBlocks().filter(block => block.changeSequence > after)
      const blocks = changed.slice(0, limit), hasMore = changed.length > limit
      executionChanges.push(after)
      return { schemaVersion: 3, threadId, agentRunId: executionRun.id, requestedAfterChangeSequence: after,
        nextAfterChangeSequence: hasMore ? blocks.at(-1)!.changeSequence : executionThrough,
        throughSequence: executionThrough, throughChangeSequence: executionThrough,
        runtimePhase: 'executing', hasMore, blocks }
    }
    if (method === 'agentRunEvidence.list') return { schemaVersion: 1, agentRunId: 'text-run',
      requestedAfterSequence: 0, nextAfterSequence: 60, throughSequence: 60, hasMore: false, evidence: textEvidence }
    if (method === 'agentRunEvidence.getContent') {
      if (params?.evidenceId?.startsWith('window-')) {
        executionContentReads.push(params.evidenceId)
        const evidence = windowEvidence(Number(params.evidenceId.slice(7)))
        if (commandInteraction) {
          await new Promise<void>((resolve, reject) => pendingCommandResults.set(params!.evidenceId!, { resolve, reject }))
          if (evidence.eventType === 'runtime.compaction.display') return { payload: { ...evidence.payload, summaryText: '完整压缩结果\n'.repeat(60) } }
          return { payload: { item: { aggregatedOutput: '完整指令结果\n'.repeat(60) } }, canonical: evidence.canonical }
        }
        if (evidence.kind === 'narration') {
          await new Promise(resolve => setTimeout(resolve, 180))
          return { payload: evidence.payload }
        }
        if (evidence.canonical?.diffProjection?.entries) evidence.canonical.diffProjection.entries[0].diff = '@@ -1 +1 @@\n-old\n+TOKEN=fixture-value\n'
        return { payload: { item: { aggregatedOutput: 'OUTPUT_TOKEN=fixture-value' } }, canonical: evidence.canonical }
      }
      if (params?.evidenceId !== 'A') throw new Error('Unexpected full-content request')
      if (textReadFailures-- > 0) throw new Error('Transient Blob read error')
      return { payload: { text: fullNarration } }
    }
    if (method === 'skills.candidates') return { skills: inputHistoryMode ? [{
      id: 'recall-skill', name: 'recall-skill', description: 'Fixture', source: 'toolbox',
      sourceScope: 'user', entryPath: '/fixture/SKILL.md', memberIds: ['agent-2']
    }] : [], errors: [] }
    if (method === 'skills.list' || method === 'skills.deliveryGroups.list') return []
    if (method === 'agentRunImages.read') return imageResultsById.get(params?.imageId ?? '') ?? imageResult
    throw new Error(`Unexpected fixture API: ${method}`)
  },
  composerAttachments: { preview: async (locator: LocalAttachmentOwnerLocator) => {
    const result = imageResultsById.get(locator.attachmentRefId) ?? imageResult
    return { availability: 'available', preview: { mediaType: result.mediaType,
      bytes: Uint8Array.from(atob(result.data), character => character.charCodeAt(0)) } }
  } }
} })

const navigationCamp = (
  id: string,
  title: string,
  projectBindingKind: 'quick_chat' | 'directory',
  projectPath: string,
  marker: NavigationThreadItem['marker'] = 'none'
): NavigationThreadItem => ({
  id, title, activationState: 'active', projectBindingKind, projectPath,
  defaultLead: { agentId: agent.agentId, displayName: agent.displayName }, marker,
  lastActivityAt: now, lastActivityGlobalSequence: 102,
  latestCompletionGlobalSequence: marker === 'unread_completed' ? 102 : 0, version: 1
})
const activeNavigationCamp = navigationCamp(
  threadId,
  attachmentReviewMode ? '附件呈现验收 · 全量 Mock Camp' : '仅业务投影的会话刷新',
  'directory',
  '/fixture/workspace'
)
const navigation: NavigationSnapshot = {
  schemaVersion: 3,
  throughGlobalSequence: 102,
  quickChat: {
    totalCount: 2,
    recentThreads: [
      navigationCamp('mock-quick-1', '设计讨论与视觉对照', 'quick_chat', '/fixture/quick-chat'),
      navigationCamp('mock-quick-2', '交互细节复核', 'quick_chat', '/fixture/quick-chat', 'unread_completed')
    ]
  },
  projects: [{
    projectKey: 'directory:/fixture/workspace', projectPath: '/fixture/workspace', name: 'rovai-ai',
    lastActivityAt: now, lastActivityGlobalSequence: 102, totalCount: 3,
    recentThreads: [
      activeNavigationCamp,
      navigationCamp('mock-project-2', 'Runtime 图片解码验证', 'directory', '/fixture/workspace'),
      navigationCamp('mock-project-3', 'Composer 附件键盘导航', 'directory', '/fixture/workspace')
    ]
  }]
}

function Fixture({ executionPlacement = 'bottom', windowed = false, entryPreview = false }: {
  executionPlacement?: 'bottom' | 'inspector'; windowed?: boolean; entryPreview?: boolean
}): React.JSX.Element {
  const [snapshot, setSnapshot] = useState(current)
  const [profile, setProfile] = useState(DEFAULT_CURRENT_USER_PROFILE)
  const [messageHistory, setMessageHistory] = useState<ThreadOpenMessageCoverage | null>(steerFixture ? {loadedCount:0,totalCount:0,omittedCount:0,complete:true,oldestLoadedSequence:null,newestLoadedSequence:null,hasEarlier:false} : null)
  const [activePlacement, setActivePlacement] = useState(executionPlacement)
  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState<ThreadInspectorTab>(attachmentReviewMode ? 'members' : 'tasks')
  const [entryHost, setEntryHost] = useState<HTMLElement | null>(null)
  const [entrySnapshotReady, setEntrySnapshotReady] = useState(!entryPreview && !singleChatEntryMode)
  updateSnapshot = setSnapshot
  updateCurrentUserProfile = setProfile
  updateMessageHistory = setMessageHistory
  completeEntrySnapshot = () => setEntrySnapshotReady(true)
  closeTask = () => setOpen(false)
  return <TaskCapabilityProvider client={desktopThreadClient}><CurrentUserProfileContext.Provider value={{
    profile, ready: true, error: null, reload: () => {},
    save: async (next) => { setProfile(next); return next }
  }}><div className="app-shell app-shell-camp">
    <ThreadNavigation view="camp" state="ready" navigation={navigation} activeThreadId={threadId}
      currentProjectKey="directory:/fixture/workspace" pendingMemoryCount={2}
      onNewConversation={() => {}} onMembers={() => {}} onMemory={() => {}} onSettings={() => {}}
      onOpenProject={() => {}} onCamp={() => {}} onRemoveProject={async () => {}}
      onRename={async () => {}} onDelete={async () => {}} onError={error => { throw error }} />
    <AppHeader threadTitle={snapshot.thread.title}
      contextLabel={attachmentReviewMode ? 'Mock Camp · 无 Core / LLM' : '隔离验收'} thread={snapshot}
      detailEntryHostRef={setEntryHost} onFocusApprovals={() => {}} />
    <main className="content task-content">
      <ThreadWorkspace snapshot={snapshot} projectName="rovai-ai" agents={agents} busy={false} stopping={false}
        initialComposerDraft={draft.attachments.length > 0 ? draft : null}
        messageHistory={messageHistory}
        onLoadEarlierMessages={async () => {
          current = { ...current, messages: [...current.messages, messages[60]] }
          setSnapshot(current)
          await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
          current = { ...current, messages: [...messages.slice(0, 20), ...current.messages] }
          setSnapshot(current)
          setMessageHistory({ loadedCount: 61, totalCount: 61, omittedCount: 0, complete: true,
            oldestLoadedSequence: 1, newestLoadedSequence: 61, hasEarlier: false })
        }}
        onSend={async (value, mode, targets) => {
          if (inputHistoryMode) {
            inputHistorySends.push(structuredClone(value.content))
            return { threadMessageId: `accepted-${inputHistorySends.length}`, deliveryIds: [], agentRunIds: [], addressedAgentIds: ['agent-2'] }
          }
          steerSent = { mode, attachments: value.attachments.length,
          recipients: value.content.segments.flatMap(segment => segment.kind === 'atom' && segment.atom.type === 'member' && !segment.atom.mentionOnly ? [segment.atom.agentId] : []),
          targets: targets ?? [] }; return { deliveryIds: [], agentRunIds: [], addressedAgentIds: [] } }} onChangeLead={async () => {}} onTasksChanged={async () => {}}
        onResolveApproval={() => {}} onStop={() => {}} worldMapEnabled={false} executionPlacement={activePlacement}
        onExecutionPlacementChange={async next => { setActivePlacement(next); return next }}
        executionAutoOpen={entryPreview}
        workspaceEntrySnapshotReady={entrySnapshotReady}
        openCoverage={windowed ? projection(60).coverage : null}
        inspectorVisible={open} inspectorTab={tab} detailEntryHost={entryHost}
        onInspectorTabChange={setTab}
        onOpenInspector={next => { setTab(next); setOpen(true) }} onCloseInspector={() => setOpen(false)} />
    </main>
  </div></CurrentUserProfileContext.Provider></TaskCapabilityProvider>
}
function StaticExecutionWindow({ placement }: { placement: string }) {
  const viewportRef = useRef<HTMLDivElement>(null)
  const [request, setRequest] = useState(0)
  const [hasNewer, setHasNewer] = useState(false)
  return <section className={`execution-drawer placement-${placement}`} style={{ position: 'relative', width: placement === 'inspector' ? 440 : 'calc(100% - 48px)', height: 430, maxHeight: 430, margin: 24 }}>
    <div ref={viewportRef} className="execution-drawer-body" data-following-latest="false" style={{ height: 380, overflow: 'auto' }}>
      <div data-window-spacer style={{ height: 600 }} />
      <ExecutionLatestContext.Provider value={{ runId: executionRun.id, request, setHasNewer }}>
        <RunExecutionDisclosure run={executionRun} threadId={threadId} windowedEvidence />
      </ExecutionLatestContext.Provider>
    </div>
    <ReturnToLatest viewportRef={viewportRef} ownerKey={executionRun.id} contentRevision={executionThrough}
      scope="execution" hasNewer={hasNewer} onLatest={() => setRequest(value => value + 1)} />
  </section>
}
let updateReturnWindow: (state: { revision: number; hasNewer: boolean }) => void
function HistoricalReturnWindow() {
  const viewportRef = useRef<HTMLDivElement>(null)
  const [state, setState] = useState({ revision: 1, hasNewer: true })
  updateReturnWindow = setState
  return <section className="execution-drawer" style={{ position: 'relative', height: 300 }}>
    <div ref={viewportRef} className="execution-drawer-body" style={{ height: 240, overflow: 'auto' }}>
      <p>已加载的历史窗口；较新的缓存尚未恢复。</p>
    </div>
    <ReturnToLatest viewportRef={viewportRef} ownerKey="historical-return-window" scope="execution"
      contentRevision={state.revision} hasNewer={state.hasNewer} onLatest={() => setState({ ...state, hasNewer: false })} />
  </section>
}
const reactRoot = createRoot(document.getElementById('root')!)
reactRoot.render(<Fixture />)
const element = (selector: string): HTMLElement => document.querySelector(selector)!
let anchor: HTMLElement | null = null
Object.assign(window, { campOpenTest: {
  setHistoryMessages: (refresh = false) => {
    current = { ...current, messages: refresh ? [...recallMessages, {
      ...recallMessages[0], id: 'arrived-later', sequence: 23, body: 'arrived later',
      content: [{ kind: 'text', text: 'arrived later' }]
    }] : recallMessages }
    updateSnapshot(current)
  },
  historyBoundary: (end = false) => {
    const editor = getNearestEditorFromDOMNode(element('#camp-message'))
    editor.update(() => { if (end) $getRoot().selectEnd(); else $getRoot().selectStart() }, { discrete: true })
    element('#camp-message').focus()
  },
  inputHistoryState: () => ({
    reads: inputHistoryReads, sends: inputHistorySends, expected: recallContent,
    stored: loadLocalThreadComposerDraft(threadId)?.content,
    text: element('#camp-message')?.textContent,
    atoms: element('#camp-message')?.querySelectorAll('[data-composer-atom]').length,
    sendDisabled: Array.from(document.querySelectorAll<HTMLButtonElement>('.composer-primary-action')).at(-1)?.disabled
  }),
  showSteer: (scenario: string) => {
    steerFixture = true; steerSent = null; localStorage.clear()
    const continuation = scenario === 'continuation'
    const busy = { ...textRun, id: 'steer-running', agentId: agents[continuation ? 1 : 0].agentId, status: 'running' as const, failure: null,
      startedAt: new Date().toISOString(), executionEvidenceCount: 0, cancelRequestedAt: null, endedAt: null, canSteer: scenario !== 'unsupported' }
    current = { ...campOpenProjectionAsSnapshot(projection(60)), tasks: [], messages: [], messageDeliveries: [],
      agentRunFileChanges: [], executionEvidence: [], agentRuns: [busy, ...(['multi', 'mention-only', 'flushed-recipient'].includes(scenario) ? [{...busy,id:'other-running',agentId:agents[1].agentId,canSteer:scenario !== 'multi'}] : [])] }
    current = {...current,turns:[],timeline:[]}
    draft = { ...draft, body: scenario === 'attachment' ? '' : '请按补充要求继续',
      content: {version:2,segments: scenario === 'multi' ? [{kind:'atom',atom:{type:'all_members'}},{kind:'text',text:'请按补充要求继续'}] : scenario === 'attachment' ? [] : [{kind:'text',text:'请按补充要求继续'}]},
      attachments: scenario === 'attachment' ? [attachmentFile(draftAttachmentId(1),'补充要求.txt','text/plain')] : [], quotes: [], replyIntent: null,
      continuationIntent: continuation ? { sourceThreadMessageId: 'previous-explicit-message', recipientSelectionRequired: false,
        recipient: { agentId: agents[1].agentId, displayName: agents[1].displayName, recipientAvailability: 'available' } } : null }
    if (scenario === 'mention-only') draft.content = { version: 2, segments: [
      { kind: 'atom', atom: { type: 'member', agentId: agents[0].agentId, mentionOnly: true } },
      { kind: 'atom', atom: { type: 'member', agentId: agents[1].agentId } }
    ] }
    // Active Threads load their saved local draft. Prefill only applies to Pending.
    saveLocalThreadComposerDraft(draft)
    reactRoot.render(<Fixture key={`steer-${scenario}-${++steerFixtureRevision}`} />)
  },
  sendWithPendingRecipient: () => {
    const editor = element('.composer-box [contenteditable="true"]')
    editor.focus()
    const selection = window.getSelection()!
    selection.selectAllChildren(editor)
    selection.collapseToEnd()
    const clipboardData = new DataTransfer()
    clipboardData.setData('application/x-rovai-composer+json', JSON.stringify({ version: 2,
      segments: [{ kind: 'atom', atom: { type: 'member', agentId: agents[1].agentId } }] }))
    editor.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData }))
    // Send in the same browser task, before the debounced draft projection renders.
    editor.closest('form')!.requestSubmit()
  },
  finishSteer: () => { current = {...current,agentRuns:current.agentRuns.map(run=>({...run,status:'succeeded',canSteer:false,endedAt:now}))};updateSnapshot(current) },
  steerSent: () => steerSent,
  commandInteraction: (enabled: boolean) => { commandInteraction = enabled },
  releaseCommandResult: (fail = false) => {
    for (const pending of pendingCommandResults.values()) {
      if (fail) pending.reject(new Error('验收：结果读取失败'))
      else pending.resolve()
    }
    pendingCommandResults.clear()
  },
  pendingCommandResults: () => pendingCommandResults.size,
  showEntryPreview: (sample: number) => {
    const runningRun: AgentRunView = { ...textRun, id: `entry-running-${sample}`, agentId: agents[0].agentId,
      status: 'running', failure: null, executionEvidenceCount: 0, cancelRequestedAt: null,
      cancelAcknowledgedAt: null, cancelReasonCode: null, endedAt: null }
    const historicalRun: AgentRunView = { ...textRun, id: `entry-history-${sample}`, agentId: agents[1].agentId,
      status: 'succeeded', failure: null, executionEvidenceCount: 0, cancelRequestedAt: null,
      cancelAcknowledgedAt: null, cancelReasonCode: null }
    current = { ...campOpenProjectionAsSnapshot(projection(60)), tasks: [], messages: [],
      agentRunFileChanges: [], executionEvidence: [], agentRuns: [historicalRun, runningRun] }
    reactRoot.render(<Fixture key={`entry-preview-${sample}`} entryPreview />)
  },
  completeEntrySnapshot: () => completeEntrySnapshot(),
  releaseSingleChatEntryList: () => releaseSingleChatEntryList(),
  singleChatEntryState: () => ({
    reads: [...singleChatEntryReads], pending: singleChatEntryPending,
    count: document.querySelector('[data-detail="single-chat"] small')?.textContent,
    messages: document.querySelectorAll('[data-message-id]').length,
    editable: document.querySelector('#camp-message')?.getAttribute('contenteditable') === 'true'
  }),
  entryState: () => ({
    selectedAgentId: document.querySelector<HTMLElement>('.run-pulse-chip.is-selected')?.dataset.agentId ?? null,
    focusedRunId: document.querySelector<HTMLElement>('.execution-process-stage.is-focused')?.dataset.agentRunId ?? null,
    expanded: document.querySelector('.execution-bottom-collapse-button')?.getAttribute('aria-expanded') === 'true',
    drawerLabel: document.querySelector('.execution-drawer')?.getAttribute('aria-label') ?? null
  }),
  showHistoricalReturnWindow: () => reactRoot.render(<HistoricalReturnWindow />),
  updateReturnWindow: (revision: number, hasNewer: boolean) => updateReturnWindow({ revision, hasNewer }),
  appendCollapsedRunningExecution: () => {
    current = { ...current, agentRuns: [...current.agentRuns, { ...executionRun,
      id: 'empty-failed-latest-running', agentId: agent.agentId, threadTurnId: 'stopped-turn',
      status: 'running', failure: null, executionEvidenceCount: 0, cancelRequestedAt: null,
      cancelAcknowledgedAt: null, cancelReasonCode: null, endedAt: null,
      createdAt: new Date(Date.parse(now) + 5000).toISOString() }] }
    updateSnapshot(current)
  },
  showFailedExecutions: (placement: 'bottom' | 'inspector') => {
    current = { ...campOpenProjectionAsSnapshot(projection(60)), tasks: [], messages: [], agentRunFileChanges: [],
      agentRuns: Array.from({ length: 4 }, (_, index) => ({ ...executionRun,
        id: `empty-failed-${placement}-${index}`, agentId: agent.agentId, threadTurnId: 'stopped-turn',
        status: 'failed' as const, executionEvidenceCount: 0,
        createdAt: new Date(Date.parse(now) + index * 1000).toISOString(),
        failure: { runtimeKind: 'opencode-cli' as const, origin: 'runtime' as const, phase: 'terminal' as const,
          code: 'runtime_start_failed', summary: '运行时启动失败', detail: '连接中断，本次执行没有产生正文或命令。', retryable: true } })),
      executionEvidence: [] }
    reactRoot.render(<Fixture key={`failed-${placement}`} executionPlacement={placement} windowed />)
  },
  showCurrentUserProfile: () => {
    current = { ...current, tasks: [], turns: [], agentRuns: [], messageDeliveries: [], timeline: [],
      agentRunImages: [], agentRunFileChanges: [],
      thread: { ...current.thread, title: '当前用户资料卡' },
      messages: [
        { ...messages[0], id: 'profile-user', body: '请确认这版设计。',
          content: [{ kind: 'text', text: '请确认这版设计。' }] },
        { ...messages[1], id: 'profile-agent', body: '@你 正文 @你 与 `@你` 保持原样。',
          content: [{ kind: 'current_user_mention', userId: 'local_user' },
            { kind: 'text', text: '正文 @你 与 `@你` 保持原样。' }] },
        { ...messages[2], id: 'profile-external', authorType: 'external_principal', authorId: 'owner',
          body: '从已绑定的个人渠道回复。', content: [{ kind: 'text', text: '从已绑定的个人渠道回复。' }] }
      ] }
    updateMessageHistory(null)
    updateSnapshot(current)
  },
  updateCurrentUserProfile: (profile: CurrentUserProfile) => updateCurrentUserProfile(profile),
  currentUserMessages: () => JSON.stringify(current.messages),
  showMessageGroups: (scenario: 'short' | 'image' | 'files' | 'long' | 'diff' = 'short') => {
    const message = (index: number, body: string): ThreadOpenProjection['messages'][number] => ({
      ...messages[0], id: `group-${index}`, sequence: index, authorType: 'agent', authorId: agent.agentId,
      sourceAgentRunId: 'group-run', threadTurnId: 'group-turn', body,
      content: body ? [{ kind: 'text', text: body }] : [],
      createdAt: new Date(Date.parse(now) + index * 10_000).toISOString()
    })
    const groupMessages = [message(1, '我把消息区的层次收紧了一些。'), message(2, '连续发来的短消息共用身份信息。'),
      message(3, ''), message(4, '这里补充交付说明，复制和回复仍对应这一条消息。'),
      { ...message(5, '新一轮任务重新显示身份。'), threadTurnId: 'next-turn', sourceAgentRunId: null },
      { ...message(6, '我来检查这些文件。'), authorId: agents[1].agentId, sourceAgentRunId: null }]
    groupMessages[2].attachments = Array.from({ length: scenario === 'files' ? 3 : 2 }, (_, index) =>
      attachmentFile(`group-file-${index}`, `设计说明-${index + 1}.md`, 'text/markdown'))
    if (scenario === 'files') {
      groupMessages[2].body = '请核对附件里的三份设计说明，包括文件名、按钮布局和窄屏阅读顺序。'.repeat(5)
      groupMessages[2].content = [{ kind: 'text', text: groupMessages[2].body }]
    }
    if (scenario === 'long') {
      groupMessages[2].attachments = []
      groupMessages[2].body = Array.from({ length: 24 }, (_, index) => `第 ${index + 1} 段说明：正文内容按实际呈现高度判断。`).join('\n\n')
      groupMessages[2].content = [{ kind: 'text', text: groupMessages[2].body }]
    }
    if (scenario === 'image') {
      const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="900"><rect width="480" height="900" fill="#eef1f3"/><rect x="35" y="80" width="410" height="700" rx="16" fill="#c7d3dc"/></svg>'
      imageResult = { displayName: '完整设计图.svg', mediaType: 'image/svg+xml', data: btoa(svg) }
      imageResultsById.clear()
      groupMessages[2].attachments = []
      // Only this message owns the image Run, so its Runtime image stays attached here.
      groupMessages[2].sourceAgentRunId = 'group-image-run'
    }
    current = { ...current, tasks: [], turns: [], agentRuns: [], messageDeliveries: [], timeline: [],
      thread: { ...current.thread, title: '连续发言与附件归属' }, messages: groupMessages,
      agentRunImages: scenario === 'image' ? [{ agentRunId: 'group-image-run', executionEpoch: 1,
        createdAt: groupMessages[2].createdAt,
        images: [{ id: 'group-image', displayName: imageResult.displayName,
          mediaType: imageResult.mediaType, byteSize: atob(imageResult.data).length }] }] : [],
      agentRunFileChanges: scenario === 'diff' ? [{ schemaVersion: 2, agentRunId: 'group-diff-run', executionEpoch: 1,
        files: [{ evidenceFileId: 'group-diff', path: 'message-layout.ts', changeKind: 'update',
          presentationKind: 'operation_history', operationCount: 1 }],
        fileCount: 1, operationCount: 1, completedAt: groupMessages[2].createdAt }] : []
    }
    if (scenario === 'diff') groupMessages[2].sourceAgentRunId = 'group-diff-run'
    updateMessageHistory(null)
    updateSnapshot(current)
  },
  messageGroupState: () => ({
    copiedPublicText,
    repliedPublicMessageId: loadLocalThreadComposerDraft(threadId)?.replyIntent?.replyToThreadMessageId ?? null,
    overflow: document.documentElement.scrollWidth > innerWidth,
    messages: [...document.querySelectorAll<HTMLElement>('.public-agent-message')].map(node => {
      const content = node.querySelector<HTMLElement>('.message-surface')!
      const meta = node.querySelector<HTMLElement>('.bubble-meta')!
      const body = node.querySelector<HTMLElement>('.final-copy, .message-bubble')
      const actions = node.querySelector<HTMLElement>('.message-actions')
      return { id: node.dataset.messageId, height: content.getBoundingClientRect().height,
        head: getComputedStyle(meta).display !== 'none', continuation: node.classList.contains('is-group-continuation'),
        label: node.getAttribute('aria-label'), background: body ? getComputedStyle(body).backgroundColor : null,
        contentBackground: getComputedStyle(content).backgroundColor,
        actions: Array.from(actions?.querySelectorAll('button') ?? [], button => button.getAttribute('aria-label')),
        actionPosition: actions ? getComputedStyle(actions).position : null,
        left: content.getBoundingClientRect().left, top: node.getBoundingClientRect().top,
        bottom: node.getBoundingClientRect().bottom }
    }),
    emptyBubbles: document.querySelectorAll('.final-copy:empty, .message-bubble:empty').length
  }),
  showRunArtifacts: (withMessage = false) => {
    imageResult = reviewImages[0]
    imageResultsById.clear()
    const runs: AgentRunView[] = agents.slice(0, 2).map((member, index) => ({
      ...textRun, id: `artifact-run-${index}`, agentId: member.agentId,
      status: index === 0 ? 'failed' : 'cancelled', executionEvidenceCount: 0,
      cancelRequestedAt: index === 0 ? null : now,
      cancelReasonCode: index === 0 ? null : 'user_requested_agent_run_stop'
    }))
    current = { ...current, tasks: [], turns: [], messageDeliveries: [], executionEvidence: [],
      thread: { ...current.thread, title: '终态运行产物归属' }, agentRuns: runs,
      messages: withMessage ? [{ ...messages[1], id: 'artifact-message', sourceAgentRunId: runs[0].id }] : [],
      agentRunImages: [{ agentRunId: runs[0].id, executionEpoch: 1, createdAt: now,
        images: [{ id: 'artifact-image', displayName: imageResult.displayName,
          mediaType: imageResult.mediaType, byteSize: atob(imageResult.data).length }] }],
      agentRunFileChanges: runs.map(item => ({ schemaVersion: 2, agentRunId: item.id, executionEpoch: 1,
        files: [{ evidenceFileId: `file-${item.id}`, path: `${item.id}/result.ts`, changeKind: 'update',
          presentationKind: 'operation_history', operationCount: 1 }],
        fileCount: 1, operationCount: 1, completedAt: now })) }
    updateMessageHistory(null)
    updateSnapshot(current)
  },
  showTextEvidence: () => reactRoot.render(<RunExecutionDisclosure run={textRun} threadId={threadId} />),
  showBlockPagination: (scene: 'short' | 'long' | 'sparse' | 'failure', placement: 'bottom' | 'inspector') => {
    blockScenario = scene === 'failure' ? 'short' : scene
    commandInteraction = false
    executionReadFailure = scene === 'failure'
    executionRun.id = `blocks-${scene}-${placement}`
    executionThrough = scene === 'sparse' ? 220 : scene === 'long' ? 120 : scene === 'failure' ? 40 : 14
    runningExecutionScenario = false
    executionRequests.length = 0; executionGroupRequests.length = 0; executionContentReads.length = 0
    const run = { ...executionRun, agentId: agent.agentId, executionEvidenceCount: executionThrough, threadTurnId: 'stopped-turn' }
    current = { ...campOpenProjectionAsSnapshot(projection(60)), tasks: [], messages: [],
      agentRunFileChanges: [], agentRuns: [run], executionEvidence: [] }
    reactRoot.render(<Fixture key={`blocks-${scene}-${placement}`} executionPlacement={placement} windowed />)
  },
  showExecutionWindow: (placement: 'bottom' | 'inspector' = 'bottom') => {
    blockScenario = 'regular'
    executionRun.id = `window-static-${placement}`
    executionThrough = 1000
    runningExecutionScenario = false
    executionRequests.length = 0
    executionGroupRequests.length = 0
    executionContentReads.length = 0
    reactRoot.render(<StaticExecutionWindow key={placement} placement={placement} />)
  },
  showRunningExecution: (placement: 'bottom' | 'inspector', sample: number, initialCount = 1000) => {
    blockScenario = 'regular'
    executionRun.id = `window-live-${placement}-${sample}`
    executionThrough = executionTails.get(executionRun.id) ?? initialCount
    runningExecutionScenario = true
    executionChanges.length = 0
    executionRequests.length = 0
    executionGroupRequests.length = 0
    executionContentReads.length = 0
    const run = { ...executionRun, executionEvidenceCount: executionThrough, agentId: agent.agentId, threadTurnId: 'stopped-turn', status: 'running' as const,
      cancelRequestedAt: null, cancelAcknowledgedAt: null, cancelReasonCode: null, endedAt: null }
    current = { ...campOpenProjectionAsSnapshot(projection(60)), tasks: [], messages: [],
      agentRunFileChanges: [], agentRuns: [run], executionEvidence: [],
      turns: [{ ...projection(60).turns[0], status: 'running', cancelRequestedAt: null, endedAt: null }] }
    reactRoot.render(<Fixture key={`running-${placement}-${sample}`} executionPlacement={placement} windowed />)
  },
  appendExecution: (count: number) => {
    executionThrough += count
    executionTails.set(executionRun.id, executionThrough)
    current = { ...current, agentRuns: current.agentRuns.map(run => ({ ...run,
      executionEvidenceCount: executionThrough, updatedAt: `${now}:${executionThrough}` })) }
    updateSnapshot(current)
  },
  executionWindowState: () => ({
    changes: executionChanges, through: executionThrough,
    requests: executionRequests, groupRequests: executionGroupRequests, blockCount: windowBlocks().length, contentReads: executionContentReads,
    dom: document.querySelectorAll('*').length,
    toolRows: document.querySelectorAll('.tool-group-items .tool-call-disclosure, .tool-group-items .modified-file-row').length,
    diffLines: document.querySelectorAll('.modified-file-diff-line').length,
    text: document.querySelector('.process-content')?.textContent ?? '',
    overflow: document.documentElement.scrollWidth > innerWidth
  }),
  failExecutionRead: (fail: boolean) => { executionReadFailure = fail },
  settle: async () => { await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))) },
  remount: () => reactRoot.render(<Fixture key="local-draft-remount" />),
  localDraftState: () => ({
    body: loadLocalThreadComposerDraft(threadId)?.body ?? null,
    text: element('#camp-message')?.textContent ?? null,
    editable: element('#camp-message')?.getAttribute('contenteditable') ?? null,
    pendingRows: document.querySelectorAll('.pending-input-row').length
  }),
  openTask: () => element('.task-event-card').click(),
  closeTask: () => closeTask(),
  bookmark: () => {
    anchor = element('[data-message-id="message-25"]')
    anchor.scrollIntoView({ block: 'center' })
    element('.timeline-scroll').dispatchEvent(new Event('scroll'))
  },
  refresh: (append: boolean) => {
    current = campOpenProjectionAsSnapshot({ ...projection(append ? 61 : 60), throughGlobalSequence: append ? 101 : 100 }, current)
    updateSnapshot(current)
  },
  prepareHistoryLoad: () => {
    current = { ...current, messages: messages.slice(20, 60) }
    updateSnapshot(current)
    updateMessageHistory({ loadedCount: 40, totalCount: 61, omittedCount: 21, complete: false,
      oldestLoadedSequence: 21, newestLoadedSequence: 60, hasEarlier: true })
  },
  loadEarlier: async () => {
    element('.camp-history-text-button').click()
    for (let index = 0; index < 6; index += 1) {
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
    }
  },
  showImages: (result: { displayName: string; mediaType: string; data: string }, count = 1) => {
    imageResult = result
    imageResultsById.clear()
    const images = Array.from({ length: count }, (_, index) => ({ id: `image-${index}`, displayName: result.displayName,
      mediaType: result.mediaType, byteSize: atob(result.data).length }))
    current = { ...current, tasks: [], turns: [], agentRuns: [], agentRunFileChanges: [], messageDeliveries: [],
      // Two distinct Runs deliberately show identical bytes to compare the two presentation paths.
      messages: ['Tool 返回的图片', '通过 send 发送的图片'].map((body, index) => ({
        ...messages[index], id: `image-message-${index}`, authorType: 'agent', authorId: agent.agentId,
        sourceAgentRunId: index === 0 ? 'tool-run' : 'send-run', body, content: [{ kind: 'text', text: body }],
        attachments: index === 0 ? [] : images.map(image => ({ ...image, kind: 'file', fileCount: 1,
          previewKind: 'image', availability: 'available' }))
      })),
      agentRunImages: [{ agentRunId: 'tool-run', executionEpoch: 1, createdAt: now, images }]
    }
    updateSnapshot(current)
  },
  showAttachmentSurfaces: (result: { displayName: string; mediaType: string; data: string }) => {
    installAttachmentSurfaceState(result)
    reactRoot.render(<Fixture key="attachment-surfaces" />)
  },
  setComposerText: (value: string) => {
    const editor = element('#camp-message')
    editor.focus()
    editor.textContent = value
    editor.dispatchEvent(new InputEvent('input', {
      bubbles: true,
      data: value,
      inputType: 'insertText'
    }))
  },
  scrollAttachmentSurface: (surface: 'user' | 'agent') => {
    element(`[data-message-id="attachment-surface-${surface}"]`).scrollIntoView({ block: surface === 'agent' ? 'center' : 'start' })
  },
  browseComposerAttachments: (key: 'ArrowLeft' | 'ArrowRight' | 'Home' | 'End') => {
    const strip = element('.composer-attachment-strip')
    strip.focus()
    strip.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
    return strip.scrollLeft
  },
  wheelComposerAttachments: (deltaY: number) => {
    const strip = element('.composer-attachment-strip')
    strip.scrollLeft = 0
    const event = new WheelEvent('wheel', { deltaY, bubbles: true, cancelable: true })
    strip.dispatchEvent(event)
    return { scrollLeft: strip.scrollLeft, defaultPrevented: event.defaultPrevented }
  },
  setAgentOutputWidth: (width: number | null) => {
    const outputs = element('[data-message-id="attachment-surface-agent"] .agent-message-outputs')
    outputs.style.width = width === null ? '' : `${width}px`
  },
  attachmentSurfaceState: () => {
    const user = element('[data-message-id="attachment-surface-user"]')
    const agent = element('[data-message-id="attachment-surface-agent"]')
    const userImages = user.querySelector('.user-message-images')!
    const userFiles = user.querySelector('.user-message-files')!
    const userAttachments = user.querySelector<HTMLElement>('.user-message-attachments')!
    const userBody = user.querySelector('.message-bubble')!
    const userAvatar = user.querySelector<HTMLElement>('.local-message-avatar')!
    const agentAvatar = agent.querySelector<HTMLElement>('.message-author-avatar-trigger, .member-avatar')!
    const agentMessageBody = agent.querySelector<HTMLElement>('.message-body')!
    const agentBody = agent.querySelector('.final-copy')!
    const agentImages = agent.querySelector('.agent-output-images')!
    const agentFiles = agent.querySelector('.agent-output-files')!
    const imageTile = user.querySelector<HTMLElement>('.image-tile-preview')!
    const userFileCards = Array.from(user.querySelectorAll<HTMLElement>('.user-timeline'))
    const longUserFileCard = userFileCards.find((card) => card.textContent?.includes('rovai-file-reference'))
    const longUserFileName = longUserFileCard?.querySelector<HTMLElement>('.attachment-title-line strong')
    const composerCards = Array.from(document.querySelectorAll<HTMLElement>('.composer-attachment-card'))
    const composerFileCards = composerCards.filter(card => !card.classList.contains('composer-image-attachment'))
    const fileGroup = agent.querySelector<HTMLElement>('.agent-output-file-grid')!
    const themeColor = document.createElement('span').style
    themeColor.backgroundColor = getComputedStyle(fileGroup).getPropertyValue('--surface-raised').trim()
    const userAttachmentBounds = userAttachments.getBoundingClientRect()
    const userBodyBounds = userBody.getBoundingClientRect()
    const userAvatarBounds = userAvatar.getBoundingClientRect()
    const agentAvatarBounds = agentAvatar.getBoundingClientRect()
    const agentMessageBodyBounds = agentMessageBody.getBoundingClientRect()
    return {
      decodedImages: document.querySelectorAll('.image-tile-preview img').length,
      userImageCount: user.querySelectorAll('.image-tile-preview').length,
      agentImageCount: agent.querySelectorAll('.image-tile-preview').length,
      composerImageCount: document.querySelectorAll('.composer-image-attachment').length,
      userFileCount: userFileCards.length,
      order: {
        userImagesBeforeFiles: Boolean(userImages.compareDocumentPosition(userFiles) & Node.DOCUMENT_POSITION_FOLLOWING),
        userFilesBeforeBody: Boolean(userFiles.compareDocumentPosition(userBody) & Node.DOCUMENT_POSITION_FOLLOWING),
        agentBodyBeforeImages: Boolean(agentBody.compareDocumentPosition(agentImages) & Node.DOCUMENT_POSITION_FOLLOWING),
        agentImagesBeforeFiles: Boolean(agentImages.compareDocumentPosition(agentFiles) & Node.DOCUMENT_POSITION_FOLLOWING)
      },
      userImage: { width: Math.round(imageTile.getBoundingClientRect().width), height: Math.round(imageTile.getBoundingClientRect().height) },
      userLayout: {
        attachmentWidth: Math.round(userAttachmentBounds.width),
        attachmentLeft: Math.round(userAttachmentBounds.left),
        attachmentRight: Math.round(userAttachmentBounds.right),
        messageWidth: Math.round(userBodyBounds.width),
        messageLeft: Math.round(userBodyBounds.left),
        messageRight: Math.round(userBodyBounds.right),
        userAvatarLeft: Math.round(userAvatarBounds.left),
        agentAvatarLeft: Math.round(agentAvatarBounds.left),
        agentMessageBodyLeft: Math.round(agentMessageBodyBounds.left)
      },
      userFileHeights: userFileCards.map(card => Math.round(card.getBoundingClientRect().height)),
      userFileWidths: userFileCards.map(card => Math.round(card.getBoundingClientRect().width)),
      longUserFile: longUserFileCard && longUserFileName
        ? {
            cardWidth: Math.round(longUserFileCard.getBoundingClientRect().width),
            nameClientWidth: Math.round(longUserFileName.clientWidth),
            nameScrollWidth: Math.round(longUserFileName.scrollWidth),
            title: longUserFileName.title
          }
        : null,
      userFormatLabels: user.querySelectorAll('.user-timeline .file-extension-label').length,
      agentFileCount: agent.querySelectorAll('.agent-timeline').length,
      agentIconTypes: Array.from(agent.querySelectorAll('.agent-artifact-icon')).map(icon =>
        Array.from(icon.classList).find(name => name.startsWith('type-'))),
      agentColumns: getComputedStyle(agent.querySelector('.agent-output-file-grid')!).gridTemplateColumns.split(' ').length,
      composerHeights: composerCards.map(card => Math.round(card.getBoundingClientRect().height)),
      composerFileWidths: composerFileCards.map(card => Math.round(card.getBoundingClientRect().width)),
      composerImageWidths: Array.from(document.querySelectorAll<HTMLElement>('.composer-image-attachment')).map(card =>
        Math.round(card.getBoundingClientRect().width)),
      composerText: element('#camp-message').textContent?.trim() ?? '',
      composerOverflow: element('.composer-attachment-strip').scrollWidth > element('.composer-attachment-strip').clientWidth,
      composerScrollbar: getComputedStyle(element('.composer-attachment-strip')).scrollbarWidth,
      agentOutputWidth: Math.round(agent.querySelector<HTMLElement>('.agent-message-outputs')!.getBoundingClientRect().width),
      agentFileGroupLabel: fileGroup.getAttribute('aria-label'),
      agentVisibleHeadingCount: agent.querySelectorAll('.agent-delivery-heading').length,
      agentFileOpenButtons: fileGroup.querySelectorAll('button.attachment-open').length,
      agentListWidth: Math.round(fileGroup.getBoundingClientRect().width),
      agentListBackground: getComputedStyle(fileGroup).backgroundColor,
      surfaceRaised: themeColor.backgroundColor,
      theme: document.documentElement.dataset.theme ?? '',
      overflow: document.documentElement.scrollWidth > innerWidth
    }
  },
  imageAppearance: (source: 'tool' | 'send') => {
    const container = element(`[data-message-id="image-message-${source === 'tool' ? 0 : 1}"] .agent-output-images`)
    const previews = Array.from(container.querySelectorAll<HTMLButtonElement>('.image-tile-preview'))
    container.scrollIntoView({ block: 'center' })
    return previews.map(preview => {
      const image = preview.querySelector('img')!
      const bounds = preview.getBoundingClientRect()
      const style = getComputedStyle(preview)
      return { decoded: Boolean(image?.naturalWidth), width: Math.round(bounds.width), height: Math.round(bounds.height),
        left: Math.round(bounds.left), border: style.border, radius: style.borderRadius, background: style.backgroundColor,
        fit: image ? getComputedStyle(image).objectFit : null,
        extraText: container.querySelector('.image-gallery')!.textContent!.trim() }
    })
  },
  state: () => {
    const scroll = element('.timeline-scroll')
    const node = element('[data-message-id="message-25"]')
    return {
      messages: Array.from(document.querySelectorAll('article[data-message-id]')).map(node => node.getAttribute('data-message-id')),
      timelineLength: current.timeline.length, allEventSequencesNull: current.messages.every(message => message.timelineGlobalSequence === null),
      cards: { task: document.querySelectorAll('.task-event-card').length, stop: document.querySelectorAll('.run-stopped-event').length,
        files: document.querySelectorAll('.run-file-changes-card').length },
      auditText: element('.task-detail')?.textContent ?? '', scrollTop: scroll.scrollTop,
      bottomGap: scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight,
      anchorTop: node?.getBoundingClientRect().top, sameAnchorNode: node === anchor
    }
  }
} })
