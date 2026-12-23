import { defaultThreadNaming } from '../../../apps/desktop/src/renderer/src/automation-thread-naming'
import { templates } from '../../../apps/desktop/src/renderer/src/automation-workspace-model'
import { loadLocalThreadComposerDraft } from '../../../apps/desktop/src/renderer/src/camp-composer-local-store'
import { changeInterfaceLanguage } from '../../../apps/desktop/src/renderer/src/interface-language'
import { missionDescriptionText, missionMentionIds } from '../../../apps/desktop/src/renderer/src/mission-description'
import {runMissionMentionAcceptance,runMissionAcceptance,runMissionCheckoutViewAcceptance,runMissionDeleteAcceptance,runMissionLargeDiffAcceptance} from './acceptance'
import React from 'react'
import {createRoot} from 'react-dom/client'
import {BusinessApp} from '../../../apps/desktop/src/renderer/src/BusinessApp'
import type { NavigationTarget } from '../../../apps/desktop/src/renderer/src/desktop-navigation'
import {ThreadClientProvider} from '../../../apps/desktop/src/renderer/src/camp-client'
import {CurrentUserProfileContext} from '../../../apps/desktop/src/renderer/src/CurrentUserProfile'
import {createReviewModel} from '../../../scripts/fixtures/host-web-parity/model'
import {initial, initialDraft, agents, installations, navigation, now, run} from '../../../scripts/fixtures/host-web-parity/data'
import {DEFAULT_GENERAL_PREFERENCES} from '../../../apps/desktop/src/shared/general-preferences-model'
import {DEFAULT_APPEARANCE} from '../../../apps/desktop/src/shared/appearance'
import {EMPTY_SNAPSHOT} from '../../../apps/desktop/src/shared/navigation-preferences-model'
import {applyAppearanceSnapshot} from '../../../apps/desktop/src/renderer/src/theme'
import '../../../apps/desktop/src/renderer/src/styles.css'
import '../../../apps/web/src/mobile.css'
import type {MissionRecord, ThreadOpenProjection, NotificationEpisodeChange, NotificationEpisodeView, NotificationActionView} from '@contracts'

// UI-only acceptance: production BusinessApp/components, deterministic memory adapter.
const query=new URLSearchParams(location.search), theme=query.get('theme')==='night'?'night':'day'
const appearance={...DEFAULT_APPEARANCE,preference:theme,resolvedTheme:theme} as const
applyAppearanceSnapshot(document.documentElement,appearance)
const model=createReviewModel('web','camp')
const profiles=[...agents, ...Array.from({length:18},(_,i)=>({...agents[i%agents.length],agentId:`extra-${i}`,displayName:`扩展队员 ${String(i+1).padStart(2,'0')}`}))]
profiles[0] = { ...profiles[0], runtimeConfiguration: { ...profiles[0].runtimeConfiguration!, model: {mode:'explicit',modelId:'gpt-5.4',options:{}} } }
const missionInstallations = installations.map(installation => installation.adapterKind === 'codex-cli'
 ? {...installation,snapshot:{...installation.snapshot,models:installation.snapshot.models.map(model => model.id === 'gpt-5.4' ? {...model,displayName:'使命模型显示名'} : model)}}
 : installation)
const missionSourceAttachments=[
 {id:'mission-source-directory',displayName:'需求资料',kind:'directory' as const,fileCount:null,mediaType:'inode/directory',byteSize:null,previewKind:'none' as const,availability:'unknown' as const},
 {id:'mission-source-pdf',displayName:'requirements.pdf',kind:'file' as const,fileCount:1,mediaType:'application/pdf',byteSize:4096,previewKind:'none' as const,availability:'unknown' as const},
 {id:'mission-source-md',displayName:'acceptance-notes.md',kind:'file' as const,fileCount:1,mediaType:'text/markdown',byteSize:1024,previewKind:'none' as const,availability:'unknown' as const},
 {id:'mission-source-json',displayName:'fixture.json',kind:'file' as const,fileCount:1,mediaType:'application/json',byteSize:768,previewKind:'none' as const,availability:'unknown' as const},
 {id:'mission-source-txt',displayName:'handoff.txt',kind:'file' as const,fileCount:1,mediaType:'text/plain',byteSize:512,previewKind:'none' as const,availability:'unknown' as const},
 ...Array.from({length:3},(_,i)=>({id:`mission-source-extra-${i}`,displayName:`additional-acceptance-notes-${i}.md`,kind:'file' as const,fileCount:1,mediaType:'text/markdown',byteSize:1024,previewKind:'none' as const,availability:'unknown' as const}))
]
const items:MissionRecord[]=[
 ['需要核对窄窗口的目录布局','needs_you',['交互','体验优化']],['补齐使命工作区恢复路径','in_progress',['Core']],['更新首次使用引导文案','not_started',['文案']],['使命累计变更回归测试','completed',['测试']]
].map(([title,status,tags],i)=>({missionId:`mission-${i}`,number:18-i,threadId:`rvcamp_01h47kvsy5fk1shh6w1g60eec${i}`,title:title as string,description:'让使命从保存、开始、恢复到交付都有清晰的状态。复用现有会话组件，并验证工作目录、草稿和文件预览。\n这段描述用于验证完整描述展开后的布局。',status:status as any,tags:tags as string[],attachments:i===0?structuredClone(missionSourceAttachments):[],projectPath:'/workspace/rovai-ai',projectBindingKind:'directory',detailsVersion:1,sourceMessageId:null,createdAt:now,updatedAt:new Date(Date.now()-86400000).toISOString(),memberAgentIds:profiles.slice(0,i===0?8:4).map(a=>a.agentId),defaultLeadAgentId:profiles[0].agentId,runningAgentIds:status==='in_progress'?profiles.slice(0,4).map(a=>a.agentId):[],startAvailable:status!=='in_progress',hasUnread:i===0,workspaceEverCreated:i!==2,workspaceResourcesPresent:i!==2,cleanupAvailable:i!==1&&i!==2}))
if(query.has('pointerCatalog')) items[1].tags.push(...Array.from({length:16},(_,i)=>`扩展标签 ${String(i+1).padStart(2,'0')}`))
const events=new Set<(e:any)=>void>(),calls:any[]=[]
let failNextMissionRefresh=false, missionRefreshPending=false, failNextMissionStart=false, failNextMissionChanges=false, delayNextMissionChanges=false, missionChangesSequence=0, missionChangesInFlight=0, missionChangesMaxInFlight=0, checkoutBranch='rovai/mission/018-validation'
const orphanCleanups:any[]=[]
const missionChangedFiles=[
 {id:'file-a',path:'src/mission.ts',oldPath:null,kind:'modified',additions:2,deletions:1,binary:false,oldMode:'100644',newMode:'100644'},
 {id:'file-b',path:'src/runtime/worker.ts',oldPath:'src/runtime/runner.ts',kind:'renamed',additions:1,deletions:1,binary:false,oldMode:'100644',newMode:'100644'},
 {id:'file-c',path:'src/styles/mission.css',oldPath:null,kind:'modified',additions:8,deletions:2,binary:false,oldMode:'100644',newMode:'100644'},
 {id:'file-d',path:'src/types.ts',oldPath:null,kind:'modified',additions:3,deletions:0,binary:false,oldMode:'100644',newMode:'100644'},
 {id:'file-e',path:'src/ui/activity.tsx',oldPath:null,kind:'added',additions:24,deletions:0,binary:false,oldMode:null,newMode:'100644'},
 {id:'file-f',path:'src/runtime/cache.ts',oldPath:null,kind:'modified',additions:5,deletions:4,binary:false,oldMode:'100644',newMode:'100644'},
 {id:'file-g',path:'src/runtime/status.ts',oldPath:null,kind:'deleted',additions:0,deletions:12,binary:false,oldMode:'100644',newMode:null},
 ...(query.has('largeDiff')?Array.from({length:1193},(_,index)=>({id:`large-${index}`,path:`zzzz/file-${String(index).padStart(4,'0')}.ts`,oldPath:null,kind:'modified',additions:1,deletions:1,binary:false,oldMode:'100644',newMode:'100644'})):[])
]
// Hidden Electron acceptance windows still model an attentive foreground user.
Object.defineProperty(document, 'hasFocus', { value: () => true })
Object.defineProperty(document, 'visibilityState', { value: 'visible' })
const notificationJournal: NotificationEpisodeChange[] = []
let notificationSequence = 0
let nextArchiveFailure: 'transport' | 'rejected' | undefined
function takeArchiveFailure() {
 const failure = nextArchiveFailure
 nextArchiveFailure = undefined
 if (failure === 'transport') throw Object.assign(new Error('fixture connection lost'), { code: 'core_request_timeout' })
 if (failure === 'rejected') return { status: 'rejected', code: 'camp.deletion_in_progress', payload: {} }
}
let threadOpenGate: Promise<void> | undefined
let releaseThreadOpen: (() => void) | undefined
let missionStartGate: Promise<void> | undefined
const snapshots=new Map(),drafts=new Map()
function snapshot(m:MissionRecord):ThreadOpenProjection {
 if(snapshots.has(m.threadId)) return snapshots.get(m.threadId)
 const s=JSON.parse(JSON.stringify(initial).replaceAll(initial.thread.id,m.threadId))
 s.thread={...s.thread,id:m.threadId,missionId:m.missionId,title:m.title,activationState:'active',projectPath:m.projectPath}
 if(query.has('executionAutoOpen'))s.agentRuns=[{...structuredClone(run),threadTurnId:null,executionEvidenceCount:0,inputMessageIds:[s.messages[0].id],anchorMessageId:s.messages[0].id}]
 s.schemaVersion=9
 const collection=(n:number)=>({totalCount:n,loadedCount:n,omittedCount:0,complete:true})
 s.coverage={tasks:collection(s.tasks.length),messages:{...collection(s.messages.length),hasEarlier:false,oldestLoadedSequence:s.messages[0]?.sequence??null,newestLoadedSequence:s.messages.at(-1)?.sequence??null},messageDeliveries:collection(s.messageDeliveries.length),turns:collection(s.turns.length),agentRuns:collection(s.agentRuns.length),approvals:collection(s.approvals.length)}
 snapshots.set(m.threadId,s);return s
}
const projects=[{projectKey:'directory:/workspace/rovai-ai',projectPath:'/workspace/rovai-ai',name:'rovai-ai',lastActivityAt:now,lastActivityGlobalSequence:0,totalCount:0,recentThreads:[]},...Array.from({length:14},(_,i)=>({projectKey:`directory:/workspace/sample-${i+1}`,projectPath:`/workspace/sample-${i+1}`,name:`示例项目 ${String(i+1).padStart(2,'0')}`,lastActivityAt:now,lastActivityGlobalSequence:0,totalCount:0,recentThreads:[]}))]
// Empty project groups are pruned by the real navigation owner. Seed an ordinary Camp in each picker project.
const populatedProjects=projects.map((project,index)=>({...project,totalCount:1,recentThreads:[{...navigation(initial).projects[0].recentThreads[0],id:`fixture-project-camp-${index}`,title:`${project.name} 的普通对话`,projectPath:project.projectPath}]}))
const nav={schemaVersion:3,throughGlobalSequence:10,quickChat:{totalCount:0,recentThreads:[]},projects:populatedProjects}
const archiveChat = nav.projects[0].recentThreads[0]
const archiveChatRecord = { ...items[0], threadId: archiveChat.id, missionId: null, title: archiveChat.title } as unknown as MissionRecord
if (query.has('projectArchive')) {
 const group = nav.projects[0]
 group.recentThreads.push({ ...archiveChat, id: 'project-pending-draft', title: '项目草稿', activationState: 'pending' })
 group.totalCount = group.recentThreads.length
 nav.projects[1].recentThreads = []
 nav.projects[1].totalCount = 0
}
const prefs={...DEFAULT_GENERAL_PREFERENCES,interfaceLanguagePreference:'zh-CN',interfaceLanguage:'zh-CN',systemLanguage:'zh-CN',languageRevision:0,readError:null,newConversationDefaults:{memberAgentIds:profiles.map(a=>a.agentId),defaultLeadAgentId:profiles[0].agentId}}
if(query.has('executionAutoOpen')){prefs.executionConsolePlacement='right';prefs.executionConsoleAutoOpen=query.get('executionAutoOpen')==='1'}
const navigationPrefs={...structuredClone(EMPTY_SNAPSHOT)}
if (query.has('projectArchive')) navigationPrefs.pins.push({ kind: 'project', targetKey: projects[0].projectKey, pinnedAt: now })
// Team mode uses the production BusinessApp handoff with controllable list replies.
const missionTeams = [
 {id:'team-alpha',name:'日常开发',memberAgentIds:profiles.slice(0,6).map(a=>a.agentId),defaultLeadAgentId:profiles[1].agentId,guidance:Array.from({length:40},(_,i)=>`${i+1}. 先确认目标与现有实现，再完成实现、复核和回报。保留证据，明确未完成的范围。`).join('\n\n'),version:1},
 {id:'team-beta',name:'小组复核',memberAgentIds:profiles.slice(0,2).map(a=>a.agentId),defaultLeadAgentId:profiles[0].agentId,guidance:'先验证，再回报。',version:4}
]
let holdTeams = query.has('missionTeams'), failTeams = false
let createFailure: 'team.conflict' | 'transport' | null = null
const teamReplies: Array<(teams: typeof missionTeams) => void> = []
if (query.has('missionTeams')) {
 prefs.newConversationTeamId = missionTeams[0].id
 prefs.newConversationDefaults = {memberAgentIds:profiles.slice(0,2).map(a=>a.agentId),defaultLeadAgentId:profiles[0].agentId}
}
function setArchive(mission: MissionRecord, archived: boolean) {
 const projection = snapshot(mission)
 mission.archivedAt = archived ? now : null
 projection.thread.archivedAt = mission.archivedAt
 projection.throughGlobalSequence++
 changed()
 events.forEach(fn => fn({ method: 'navigation.invalidated', params: { reason: 'threads.archive_changed', threadId: mission.threadId, scope: 'group', throughGlobalSequence: projection.throughGlobalSequence } }))
}
const changed=()=>events.forEach(fn=>fn({method:'missions.invalidated',params:{}}))
let projectArchiveGate: Promise<void> | undefined
let finishProjectArchive: (() => void) | undefined
function setProjectChatArchived(archived: boolean) {
 const group = nav.projects[0]
 const projection = snapshot(archiveChatRecord)
 archiveChatRecord.archivedAt = archived ? now : null
 projection.thread.archivedAt = archiveChatRecord.archivedAt
 projection.throughGlobalSequence = ++nav.throughGlobalSequence
 group.recentThreads = group.recentThreads.filter(row => row.id !== archiveChat.id)
 if (!archived) group.recentThreads.unshift(archiveChat)
 group.totalCount = group.recentThreads.length
 events.forEach(fn => fn({ method: 'navigation.invalidated', params: { reason: 'threads.archive_changed', scope: 'all', throughGlobalSequence: nav.throughGlobalSequence } }))
}
const seedScrollableLanes=(count=10)=>{
 if(items.some(item=>item.missionId.startsWith('scroll-')))return
 const states=['needs_you','not_started','in_progress','completed'] as const
 states.forEach((status,statusIndex)=>Array.from({length:count},(_,index)=>{
  const seed=structuredClone(items[0])
  items.push({...seed,missionId:`scroll-${status}-${index}`,threadId:`rvcamp_scroll_${status}_${index}`,number:300+statusIndex*count+index,title:`${status} 滚动样本 ${String(index+1).padStart(2,'0')}`,description:'用于验证状态列独立滚动与拖拽边缘自动滚动。',status,tags:[],attachments:[],createdAt:now,updatedAt:now,memberAgentIds:profiles.slice(0,2).map(agent=>agent.agentId),defaultLeadAgentId:profiles[0].agentId,runningAgentIds:[],startAvailable:true,hasUnread:false,workspaceEverCreated:false,workspaceResourcesPresent:false,cleanupAvailable:false,workspaceCleanup:undefined})
 }))
 changed()
}
const clearScrollableLanes=()=>{for(let index=items.length-1;index>=0;--index)if(items[index].missionId.startsWith('scroll-'))items.splice(index,1);changed()}
const applied=(payload:any={})=>({status:'applied',code:'ok',payload})
const accepted=(payload:any={})=>({status:'accepted',code:'camp.delete_accepted',payload})
const workspaceFor=(m:MissionRecord,state?:'cleanup_pending'|'cleanup_failed'|'cleaned')=>{
 const n=String(m.number).padStart(3,'0'),cleanup=m.workspaceCleanup
 return {id:`workspace-${m.missionId}`,missionId:m.missionId,threadId:m.threadId,executionHostId:'host',sourceDirectory:'/workspace/rovai-ai',repositoryRoot:'/workspace/rovai-ai',gitCommonDir:'/workspace/rovai-ai/.git',workingDirectory:'/workspace/rovai-ai-mission-'+n,worktreePath:'/workspace/rovai-ai-mission-'+n,baseBranch:'main',managedBranch:'rovai/mission/'+n,baseSha:'a'.repeat(40),state:state??(cleanup?.state==='cleaning'?'cleanup_pending':cleanup?.state==='failed'?'cleanup_failed':cleanup?.state==='cleaned'||!m.workspaceResourcesPresent?'cleaned':'ready'),cleanupWorktreeRemoved:cleanup?.worktreeRemoved??!m.workspaceResourcesPresent,cleanupBranchRemoved:cleanup?.branchRemoved??!m.workspaceResourcesPresent,diagnostic:cleanup?.diagnostic??null}
}
function admitMissionNotification(missionId: string, kind: 'open_camp_message' | 'open_camp' | 'open_mission' = 'open_camp_message'): string {
 const mission = items.find(item => item.missionId === missionId)!
 const s = snapshot(mission) as any, n = ++notificationSequence
 const messageId = `mission-notification-message-${n}`
 const source = { ...structuredClone(s.messages[1]), id: messageId, sequence: Math.max(...s.messages.map((message:any) => message.sequence)) + 1,
  body: `使命通知来源 ${n}`, content: [{ kind: 'text', text: `使命通知来源 ${n}` }], attachments: [] }
 s.messages.push(source); s.throughGlobalSequence += 1
 s.coverage.messages = { ...s.coverage.messages, totalCount: s.messages.length, loadedCount: s.messages.length, newestLoadedSequence: source.sequence }
 const semantic = kind === 'open_mission' ? 'mission_status_changed' : kind === 'open_camp_message' ? 'user_mention' : 'turn_incomplete'
 const action: NotificationActionView = { actionId: `mission-action-${n}`, kind, available: true,
  threadId: mission.threadId, threadTurnId: null, agentRunId: null,
  messageId: kind === 'open_camp_message' ? messageId : null, approvalId: null, acknowledgementId: `mission-occurrence-${n}`,
  observedEpisodeVersion: n, singleChat: null,
  subject: kind === 'open_mission' ? { kind: 'mission', id: missionId, title: mission.title, status: mission.status,
    sourceMessageId: null, sourceAgentRunId: null, relatedRunIds: [] } : null }
 const episode: NotificationEpisodeView = { id: `mission-episode-${n}`, kind: kind === 'open_mission' ? 'mission' : 'collaboration', episodeVersion: n,
  attentionRevision: n, changeSequence: n, thread: { id: mission.threadId, title: mission.title }, threadTurnId: null, agentRunId: null,
  primarySemantic: semantic, unread: true, resolved: false, satisfied: false, pendingApprovalCount: 0, mentionCount: 1,
  unacknowledgedMentionCount: 1, mention: null, reasons: [], primaryAction: action, secondaryActions: [], createdAt: now, updatedAt: now }
 notificationJournal.push({ changeSequence: n, episodeId: episode.id, episodeVersion: n, attentionRevision: n, operation: 'upsert',
  changeCause: 'occurrence_admitted', headsUpSignal: { semantic, admittedAttentionRevision: n, action, mention: null },
  headsUpInvalidation: null, changedAt: now, episode })
 events.forEach(fn => fn({ method: 'notification_episode.changed', params: {} }))
 return messageId
}
let failNextMissionSave = false
function projectDescription(m: any, command: any) {
  if (!command.descriptionContent) return
  m.description = missionDescriptionText(command.descriptionContent, profiles)
  m.memberAgentIds = [...new Set([...m.memberAgentIds, ...missionMentionIds(command.descriptionContent)])]
}
const client={...model.client,onInvalidated:undefined,onEvent:(fn:any)=>{events.add(fn);return()=>events.delete(fn)},missionAttachments:{
 update:async(_commandId:string,patch:any,keepAttachmentIds:string[],attachments:any[])=>{
  calls.push({method:'missions.updateWithAttachments',p:{patch,keepAttachmentIds,attachments}})
  const m=items.find(item=>item.missionId===patch.missionId)!
  if(patch.expectedDetailsVersion!==m.detailsVersion)return {...applied({missionId:m.missionId}),status:'rejected',code:'mission.details_version_conflict'}
  const next=[...(m.attachments??[]).filter(attachment=>keepAttachmentIds.includes(attachment.id)),...attachments.map(({id,file,kindHint})=>({id,displayName:file.name,kind:kindHint,mediaType:kindHint==='directory'?'inode/directory':file.type||null,byteSize:kindHint==='directory'?null:file.size,fileCount:kindHint==='directory'?null:1,previewKind:kindHint==='file'&&file.type.startsWith('image/')?'image':'none',availability:'unknown'}))]
  const detailsChanged=patch.descriptionContent!==undefined&&JSON.stringify(patch.descriptionContent)!==JSON.stringify(m.descriptionContent)||patch.title!==undefined&&patch.title!==m.title||patch.description!==undefined&&patch.description!==m.description||JSON.stringify(next)!==JSON.stringify(m.attachments??[])
  Object.assign(m,patch,{attachments:next,detailsVersion:m.detailsVersion+(detailsChanged?1:0),updatedAt:new Date().toISOString()});delete (m as any).expectedDetailsVersion;projectDescription(m,patch);changed();return applied({missionId:m.missionId,changed:detailsChanged||patch.tags!==undefined})
 },
 create:async(_commandId:string,command:any,attachments:any[])=>{
  calls.push({method:'missions.createWithAttachments',p:{command,attachments}})
  const m={...items[0],...command,attachments:attachments.map(({id,file,kindHint})=>({id,displayName:file.name,kind:kindHint,mediaType:kindHint==='directory'?'inode/directory':file.type||null,byteSize:kindHint==='directory'?null:file.size,fileCount:kindHint==='directory'?null:1,previewKind:kindHint==='file'&&file.type.startsWith('image/')?'image':'none',availability:'unknown'})),number:Math.max(0,...items.map(item=>item.number))+1,missionId:'created-'+items.length,threadId:'rvcamp_01h47kvsy5fk1shh6w1g60eed'+items.length,status:'not_started',sourceMessageId:null,detailsVersion:1,hasUnread:false,runningAgentIds:[],startAvailable:true,workspaceEverCreated:false,workspaceResourcesPresent:false,cleanupAvailable:false,createdAt:now,updatedAt:now}
  projectDescription(m,m);items.unshift(m);changed();return applied({threadId:m.threadId,missionId:m.missionId})
 }
},request:async(method:string,p:any={})=>{
 calls.push({method,p})
 if (method === query.get('failRead')) throw new Error(`Unavailable: ${method}`)
 if (method === 'automations.list') {
  // Filters live on the populated overview, not in the editor.
  const { name, prompt, schedule } = templates['issue-pr']
  return { automations: [{
   automationId: 'review', version: 1, name, prompt, schedule, threadNaming: defaultThreadNaming(),
   enabled: false, memberId: profiles[0].agentId, projectRef: { kind: 'directory', path: '/workspace/rovai-ai' },
   notifyChannels: [], nextRunAt: null, lastRun: null, createdAt: now, updatedAt: now
  }], nextCursor: null, truncated: false }
 }
 if (method==='teams.list' && query.has('missionTeams')) {
  if (holdTeams) return new Promise(resolve => teamReplies.push(resolve))
  if (failTeams) throw new Error('fixture team list unavailable')
  return structuredClone(missionTeams)
 }
 const c=p.command??p,m=items.find(m=>m.missionId===c.missionId||m.threadId===c.threadId)
  ?? (c.threadId === archiveChat.id ? archiveChatRecord : undefined)
 if (method === 'threads.archive.projectCount' || method === 'threads.archive.project') {
  const available = c.projectPath === archiveChatRecord.projectPath && !archiveChatRecord.archivedAt
  if (method === 'threads.archive.projectCount') return { count: Number(available) }
  calls.at(-1).savedDraft = loadLocalThreadComposerDraft(archiveChat.id)?.body
  const failure = takeArchiveFailure()
  if (failure) return failure
  if (projectArchiveGate) await projectArchiveGate
  if (available) setProjectChatArchived(true)
  return applied({ projectPath: c.projectPath, archivedAt: available ? now : null, threadIds: available ? [archiveChat.id] : [] })
 }
 if (method === 'threads.unarchive.batch') {
  const restoring = c.threadIds.includes(archiveChat.id) && archiveChatRecord.archivedAt
  if (restoring) setProjectChatArchived(false)
  return applied({ threadIds: restoring ? [archiveChat.id] : [] })
 }
 if (method === 'threads.archive.list') {
  const archived = [...items, archiveChatRecord].filter(item => item.archivedAt)
  return { items: archived.map(item => ({
    threadId: item.threadId, missionId: item.missionId, title: item.title,
    projectKey: `directory:${item.projectPath}`,
    lastMessageAt: item.missionId === 'mission-1' ? '2026-10-01T12:00:00Z' : now
  })), nextCursor: null }
 }
 if(method==='missions.get')return structuredClone(m ?? null)
 if(method==='missions.list'){
  if(failNextMissionRefresh){failNextMissionRefresh=false;missionRefreshPending=true;await new Promise(resolve=>setTimeout(resolve,150));missionRefreshPending=false;throw new Error('fixture mission refresh failed')}
  return structuredClone(items.filter(item => !item.archivedAt))
 }
 if(method==='missions.cleanup.list')return structuredClone(orphanCleanups)
 if(method==='members.list')return profiles
 if(method==='runtime.installations.list')return missionInstallations
 if(method==='memory.hearthReviewItems.list')return []
 if (method === 'preferences.projects.get' || method === 'preferences.projects.restore') return { revision: 0, projects: nav.projects.map(project => ({ projectPath: project.projectPath, name: project.name })), removedProjectPaths: [] }
 if(method==='navigation.snapshot')return nav
 if(method==='preferences.tasks.get')return {enabled:false,headsUpAfterSequence:0,observedThroughChangeSequence:notificationSequence}
 if(method==='navigation.threads')return {throughGlobalSequence:nav.throughGlobalSequence,groupKeys:[],threads:[]}
 if(method==='navigation.findCamp')return items.find(m=>m.threadId===p.threadId)?{...snapshot(items.find(m=>m.threadId===p.threadId)!).thread}:null
 if(method==='threads.exists')return !!m
 if(method==='threads.open'||method==='threads.enter'){
  if (threadOpenGate) await threadOpenGate
  if(typeof p.traceId!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(p.traceId))throw new Error('missing field `traceId`')
  return structuredClone(snapshots.get(c.threadId) ?? snapshot(m!))
 }
 if(method==='thread.messages.around')return {schemaVersion:1,threadId:c.threadId,anchorMessageId:c.messageId,sourceAvailable:true,messages:structuredClone(snapshot(m!).messages)}
 if(method==='navigation.campViewed'){if(m)m.hasUnread=false;return {threadId:c.threadId,lastSeenGlobalSequence:c.throughGlobalSequence,changed:true,navigation:{throughGlobalSequence:c.throughGlobalSequence,groupKeys:[],threads:[]}}}
 if(method==='thread.composerDraft.get'){if(!drafts.has(c.threadId))drafts.set(c.threadId,{...structuredClone(initialDraft),threadId:c.threadId,body:'',content:{schemaVersion:1,segments:[]},attachments:[]});return structuredClone(drafts.get(c.threadId))}
 if(method==='thread.composerDraft.save'){const d=drafts.get(c.threadId);Object.assign(d,{content:c.content,body:c.content.segments.map((s:any)=>s.text??'').join(''),revision:d.revision+1});return structuredClone(d)}
 if(method==='thread.pendingInputs.get')return {threadId:c.threadId,executionActive:false,items:[],editSession:null,submissionOutcomes:[]}
 if(method==='notifications.inbox')return {schemaVersion:11,items:[],unreadCount:0,throughChangeSequence:notificationSequence,nextCursor:null}
 if(method==='notifications.preference.get')return {version:1,updatedAt:now,headsUpEnabled:true,approvalHeadsUpEnabled:true,userMentionHeadsUpEnabled:true,turnCompletedHeadsUpEnabled:true,turnIncompleteHeadsUpEnabled:true,singleChatHeadsUpEnabled:true,missionNeedsYouHeadsUpEnabled:true,missionStatusHeadsUpEnabled:true,taskStatusHeadsUpEnabled:false,missionStatuses:['completed'],taskStatuses:['completed','blocked','cancelled']}
 if(method==='notifications.changesSince')return {schemaVersion:11,requestedAfterChangeSequence:c.afterChangeSequence,nextChangeSequence:notificationSequence,throughChangeSequence:notificationSequence,taskCapability:{enabled:false,headsUpAfterSequence:0,observedThroughChangeSequence:notificationSequence},retainedFloorChangeSequence:0,hasMore:false,resetRequired:false,changes:notificationJournal.filter(change=>change.changeSequence>c.afterChangeSequence)}
 if(method==='notifications.acknowledgeVisibleSources'||method==='notifications.acknowledge')return applied()
 if(method==='events.subscribe')return {schemaVersion:9,events:[],requestedAfterGlobalSequence:c.afterGlobalSequence,nextGlobalSequence:c.afterGlobalSequence,throughGlobalSequence:c.afterGlobalSequence,hasMore:false,resetRequired:false}
 if(method==='workspaces.inspect')return {name:'rovai-ai',projectPath:p.path,gitObservation:{state:'git_valid',branch:'main',head:'a'.repeat(40),repositoryRoot:p.path,objectFormat:'sha1',dirty:false,reason:null}}
 if(method==='missions.update'){
  if(failNextMissionSave){failNextMissionSave=false;throw new Error('fixture save failure')}

  if((c.title!==undefined||c.description!==undefined||c.descriptionContent!==undefined)&&c.expectedDetailsVersion!==m!.detailsVersion)return {...applied({missionId:m!.missionId}),status:'rejected',code:'mission.details_version_conflict'}
  const detailsChanged=(c.descriptionContent!==undefined&&JSON.stringify(c.descriptionContent)!==JSON.stringify(m!.descriptionContent))||(c.title!==undefined&&c.title!==m!.title)||(c.description!==undefined&&c.description!==m!.description)
  Object.assign(m!,c,{detailsVersion:m!.detailsVersion+(detailsChanged?1:0),updatedAt:new Date().toISOString()});delete (m! as any).expectedDetailsVersion;projectDescription(m,c);changed();return applied({missionId:m!.missionId,changed:detailsChanged||c.tags!==undefined})
 }
 if(method==='missions.status'){m!.status=c.status;changed();return applied({missionId:m!.missionId,changed:true})}
 if(method==='missions.workspace.cleanup'){
  if(m!.workspaceCleanup?.state==='cleaning')return {...applied({missionId:m!.missionId}),status:'rejected',code:'mission.workspace_cleanup_pending'}
  const previous=m!.workspaceCleanup
  m!.workspaceCleanup={state:'cleaning',worktreeRemoved:previous?.worktreeRemoved??false,branchRemoved:previous?.branchRemoved??false,diagnostic:null};m!.cleanupAvailable=false;changed();return applied({missionId:m!.missionId,scheduled:true})
 }
 if(method==='missions.cleanup.retry'){
  const row=orphanCleanups.find(row=>row.id===p.workspaceId)
  if(row?.state==='cleanup_failed'){row.state='cleanup_pending';row.diagnostic=null;changed();return {pending:true,scheduled:true}}
  return {pending:!!row,scheduled:false}
 }
 if(method==='missions.start'){
  const gate = missionStartGate
  missionStartGate = undefined
  await gate
  if(failNextMissionStart){failNextMissionStart=false;return {...applied({missionId:m!.missionId}),status:'rejected',code:'mission.lead_unavailable'}}
  const s=snapshot(m!),sequence=Math.max(0,...s.messages.map((message:any)=>message.sequence))+1
  const trigger={...structuredClone(s.messages[0]),id:`${m!.missionId}-mission-start`,sequence,authorType:'user',authorId:'local_user',sourceAgentRunId:null,body:'开始使命',content:{schemaVersion:1,segments:[{kind:'text',text:'开始使命'}]},attachments:[],missionStart:{missionId:m!.missionId,title:m!.title,description:m!.description},createdAt:new Date().toISOString()}
  s.messages.push(trigger)
  s.coverage.messages={...s.coverage.messages,totalCount:s.messages.length,loadedCount:s.messages.length,newestLoadedSequence:sequence}
  m!.startAvailable=false;m!.updatedAt=new Date().toISOString()
  changed();return applied({missionId:m!.missionId,threadId:m!.threadId})
 }
 if(method==='missions.activity')return [{id:1,kind:'created',actorType:'user',actorId:'user',changes:{},createdAt:now}]
 if(method==='missions.delivery' && query.has('nonGit'))return {threadId:m!.threadId,workingDirectory:'/workspace/plain',git:false,workspace:null,pullRequests:[],files:[]}
 if(method==='missions.delivery'){const n=String(m!.number).padStart(3,'0');return {threadId:m!.threadId,workingDirectory:'/workspace/rovai-ai-mission-'+n,git:true,workspace:workspaceFor(m!),pullRequests:[{id:'legacy-pr',url:'https://github.com/rovai-ai/rovai/pull/18',title:'历史关联',createdAt:now}],files:[{attachmentId:'review-attachment',displayName:'interaction-review.md',kind:'file',fileCount:1,mediaType:'text/markdown',byteSize:1024,previewKind:'none',messageId:snapshot(m!).messages[1].id,agentId:profiles[0].agentId,createdAt:now}]}}
 if(method==='missions.changes'){
  const viewId=`mission-view-${++missionChangesSequence}`, branch=checkoutBranch, delayed=delayNextMissionChanges
  delayNextMissionChanges=false
  missionChangesInFlight+=1;missionChangesMaxInFlight=Math.max(missionChangesMaxInFlight,missionChangesInFlight)
  try {
   if(delayed)await new Promise(resolve=>setTimeout(resolve,260))
   if(failNextMissionChanges){failNextMissionChanges=false;throw new Error('fixture mission changes failed')}
   return {checkoutState:{kind:'branch',branch,head:'b'.repeat(40)},viewId,files:structuredClone(missionChangedFiles),diffError:null}
  } finally { missionChangesInFlight-=1 }
 }
 if(method==='missions.fileDiff'){
  const file=structuredClone(missionChangedFiles.find(file=>file.id===p.fileId)!)
  // The current target read can differ from the retained list statistics.
  if(file.id==='file-a')file.additions=1
  if(file.id==='file-b')await new Promise(resolve=>setTimeout(resolve,90))
  return {file:structuredClone(file),hunks:[{oldStart:1,newStart:1,lines:[{kind:'deletion',text:`old-${file.id}`,oldLine:1,newLine:null},{kind:'addition',text:`new-${file.id}`,oldLine:null,newLine:1}]}],patch:''}
 }
 if(method==='missions.diffSession.release')return {released:true}
 if(method==='missions.create'){
  if (createFailure) { const failure=createFailure; createFailure=null; if(failure==='transport')throw new Error('fixture uncertain create');return {status:'rejected',code:failure,payload:{}} }
  const m={...items[0],...c,number:Math.max(0,...items.map(item=>item.number))+1,missionId:'created-'+items.length,threadId:'rvcamp_01h47kvsy5fk1shh6w1g60eed'+items.length,status:'not_started',hasUnread:false,workspaceEverCreated:false,workspaceResourcesPresent:false,cleanupAvailable:false};projectDescription(m,m);items.unshift(m);changed();return applied({threadId:m.threadId,missionId:m.missionId})}
 if(method==='threads.changeDefaultLead'){m!.defaultLeadAgentId=c.successorAgentId;snapshot(m!).thread.defaultLeadAgentId=c.successorAgentId;changed();return applied()}
 if(method==='threads.archive'||method==='threads.unarchive'){
  calls.at(-1).savedDraft = loadLocalThreadComposerDraft(m!.threadId)?.body
  const failure = takeArchiveFailure()
  if (failure) return failure
  const archived = method === 'threads.archive'
  if (m === archiveChatRecord) {
   nav.projects[0].recentThreads = archived ? [] : [archiveChat]
   nav.projects[0].totalCount = nav.projects[0].recentThreads.length
  }
  setArchive(m!, archived)
  return applied({threadId:m!.threadId,archivedAt:m!.archivedAt,changed:true})
 }
 if(method==='threads.delete'){
  if(c.workspaceDisposition==='cleanup'&&m!.workspaceResourcesPresent)orphanCleanups.push(workspaceFor(m!,'cleanup_pending'))
  items.splice(items.indexOf(m!),1);changed();return accepted({threadId:m!.threadId,operationId:p.commandId,workspaceCleanupScheduled:c.workspaceDisposition==='cleanup'})
 }
 return model.client.request(method as any,p)
}}
const preferences:any={appearance:{get:async()=>appearance,onChanged:()=>()=>{}},generalPreferences:new Proxy({}, {get:(_,key)=>key==='onChanged'?()=>()=>{}:async(...args:any[])=>{if(key==='setInterfaceLanguagePreference')Object.assign(prefs,{interfaceLanguage:args[0],interfaceLanguagePreference:args[0],languageRevision:prefs.languageRevision+1});if(String(key).startsWith('set'))calls.push({method:`preferences.${String(key)}`,p:args});if(key==='setNewConversationDefaults')prefs.newConversationDefaults=args[0];return structuredClone(prefs)}}),navigationPreferences:new Proxy({}, {get:(_,key)=>key==='onChanged'?()=>()=>{}:async()=>navigationPrefs})}
let traverse: ((state: any) => Promise<unknown>) | undefined
const navigationHistory={initial:{entries:[{kind:'missions' as const}],index:0},write:(state:any)=>state,go:async()=>false,listen:(fn: typeof traverse)=>{traverse=fn;return()=>{traverse=undefined}}}
const environment:any={client,files:{...model.fileApi,open:async(req:any)=>{calls.push({method:"fixture.file.open",p:req});return model.fileApi.open({...req,...(req.threadId?{threadId:initial.thread.id}:{})} as any)}},preferences,navigationHistory,selectWorkspaceDirectory:async()=>({name:'rovai-ai',projectPath:'/workspace/rovai-ai'})}
;(window as any).missionQA={items,calls,errors:[],runMentions:runMissionMentionAcceptance,failNextMissionSave:()=>{failNextMissionSave=true},run:runMissionAcceptance,runCheckoutView:runMissionCheckoutViewAcceptance,runDelete:runMissionDeleteAcceptance,runLargeDiff:runMissionLargeDiffAcceptance,admitMissionNotification,
 failNextArchive: (failure: 'transport' | 'rejected') => {nextArchiveFailure = failure},
 holdThreadOpen: () => {threadOpenGate = new Promise<void>(resolve => {releaseThreadOpen = resolve})},
 releaseThreadOpen: () => {releaseThreadOpen?.(); threadOpenGate = undefined},
 missionTeams, prefs, profiles, storedDraft: loadLocalThreadComposerDraft, setArchive, setProjectChatArchived,
 holdProjectArchive: () => { projectArchiveGate = new Promise(resolve => { finishProjectArchive = resolve }) },
 releaseProjectArchive: () => { finishProjectArchive?.(); projectArchiveGate = undefined },
 openStoredLink: (threadId: string) => traverse?.({ entries: [{ kind: 'camp', threadId }], index: 0 }),
 openPage: (entry: NavigationTarget) => traverse?.({ entries: [entry], index: 0 }),
 archivedChatLink: () => {
   const threadId = 'fixture-archived-chat'
   const source = { ...items[0], threadId, missionId: null } as unknown as MissionRecord
   const projection = snapshot(source)
   projection.thread.archivedAt = now
   return threadId
 },
 setLanguage:(language:'en'|'zh-CN')=>changeInterfaceLanguage(preferences.generalPreferences,language),
 setTheme:(theme:any)=>applyAppearanceSnapshot(document.documentElement,{...appearance,preference:theme,resolvedTheme:['night','ember'].includes(theme)?'night':'day'}),
 resolveTeams:()=>{holdTeams=false;teamReplies.splice(0).forEach(resolve=>resolve(structuredClone(missionTeams)))},
 holdTeamRefresh:()=>{holdTeams=true;events.forEach(fn=>fn({method:'teams.changed',params:{}}))},
 restoreTeams:()=>{failTeams=false;events.forEach(fn=>fn({method:'teams.changed',params:{}}))},
 failTeamRefresh:()=>{failTeams=true;events.forEach(fn=>fn({method:'teams.changed',params:{}}))},
 upgradeTeam:()=>{missionTeams[0]={...missionTeams[0],version:2};events.forEach(fn=>fn({method:'teams.changed',params:{}}))},
 failMissionCreate:(failure:'team.conflict'|'transport')=>{createFailure=failure},
 seedScrollableLanes,clearScrollableLanes,
 failNextMissionRefresh:()=>{failNextMissionRefresh=true},missionRefreshPending:()=>missionRefreshPending,
 failNextMissionStart:()=>{failNextMissionStart=true},
 holdMissionStart:(gate: Promise<void>)=>{missionStartGate=gate},
 claimMissionRun:(missionId:string)=>{const m=items.find(item=>item.missionId===missionId)!;m.runningAgentIds=[m.defaultLeadAgentId!];m.startAvailable=false;changed()},
 delayNextMissionChanges:()=>{delayNextMissionChanges=true},failNextMissionChanges:()=>{failNextMissionChanges=true},missionChangesInFlight:()=>missionChangesInFlight,missionChangesMaxInFlight:()=>missionChangesMaxInFlight,setCheckoutBranch:(branch:string)=>{checkoutBranch=branch},
 failMissionCleanup:(missionId:string,partial=false)=>{const m=items.find(item=>item.missionId===missionId)!;m.workspaceCleanup={state:'failed',worktreeRemoved:partial,branchRemoved:false,diagnostic:partial?'mission.branch_changed: expected branch identity changed':'mission.git_failed: worktree could not be removed'};m.workspaceResourcesPresent=true;m.cleanupAvailable=false;changed()},
 completeMissionCleanup:(missionId:string)=>{const m=items.find(item=>item.missionId===missionId)!;m.workspaceCleanup={state:'cleaned',worktreeRemoved:true,branchRemoved:true,diagnostic:null};m.workspaceResourcesPresent=false;m.cleanupAvailable=false;changed()},
 failOrphanCleanup:(partial=false)=>{const row=orphanCleanups[0];if(row){row.state='cleanup_failed';row.cleanupWorktreeRemoved=partial;row.cleanupBranchRemoved=false;row.diagnostic=partial?'mission.branch_changed: expected branch identity changed':'mission.git_failed';changed()}},
 completeOrphanCleanup:()=>{orphanCleanups.splice(0);changed()},orphanCleanups,
 sourceMessageId:(missionId:string)=>snapshot(items.find(item=>item.missionId===missionId)!).messages[1].id,
 invalidateMissionDetails:()=>changed(),
 terminalMissionRun:(threadId:string)=>events.forEach(fn=>fn({method:'agent_run.terminal',params:{threadId}})),
 refreshCamp:(threadId:string)=>events.forEach(fn=>fn({method:'thread.messages.changed',params:{threadId}}))}
window.addEventListener('error',e=>(window as any).missionQA.errors.push(String(e.error?.stack??e.message)))
window.addEventListener('unhandledrejection',e=>(window as any).missionQA.errors.push(String(e.reason)))
createRoot(document.getElementById('root')!).render(<ThreadClientProvider client={client as any}><CurrentUserProfileContext.Provider value={{profile:{displayName:'维护者',avatarDataUrl:null},update:async()=>{}} as any}><BusinessApp environment={environment}/></CurrentUserProfileContext.Provider></ThreadClientProvider>)
