import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import * as Menu from '@radix-ui/react-dropdown-menu'
import * as Dialog from '@radix-ui/react-dialog'
import type { AdapterKind, AgentProfile, NativeSkillDiagnostic, NativeSkillScan, NativeSkillView, RuntimeStatus, SkillContentView, StoredCommandResult, ToolboxSkillView } from '@contracts'
import { newCommandId } from '../../shared/command-id'
import { useThreadClient } from './camp-client'
import { useCapabilitySplitter } from './useCapabilitySplitter'
import { MemberAvatar } from './MemberAvatar'
import { RuntimeGlyph } from './MemberRuntimePicker'
import { SkillIdentityMark } from './SkillIdentityMark'
import { DocumentMarkdown } from './DocumentMarkdown'
import { skillReadingContent } from './skill-reading-content'
import { isNativeSkillMetadataFallback, nativeSkillDiagnosticLabel, nativeSkillDiagnosticText } from './native-skill-diagnostics'
import { SkillFileNavigation } from './SkillFileNavigation'
import { adapterLabel, visibleProductRuntimes } from './runtime-products'
import { readErrorMessage } from './error-message'
import './rebuilt-skills-settings.css'
import { UiText, uiAttribute } from './interface-language'

export function NativeSkillsSettings({ health = null }: { health?: RuntimeStatus | null } = {}): React.JSX.Element {
  const id = useId()
  const { root, compact, separator } = useCapabilitySplitter('rovai.native-skills-list-width.v1', `${id}-list ${id}-detail`)
  const client = useThreadClient()
  const [runtime, setRuntime] = useState<AdapterKind>('codex-cli')
  const [scan, setScan] = useState<NativeSkillScan | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [content, setContent] = useState<SkillContentView | null>(null)
  const [files, setFiles] = useState<SkillContentView['files']>([])
  const [filePath, setFilePath] = useState('SKILL.md')
  const [raw, setRaw] = useState(false)
  const [contentError, setContentError] = useState<string | null>(null)
  const [contentRevision, setContentRevision] = useState(0)
  const [pathCopyFailed, setPathCopyFailed] = useState(false)
  const [query, setQuery] = useState('')
  const [detailVisible, setDetailVisible] = useState(false)
  const listRequest = useRef(0)
  const load = useCallback(async (refresh: boolean): Promise<void> => {
    const request = ++listRequest.current
    setLoading(true)
    setError(null)
    try {
      const next = await client.request<NativeSkillScan>('nativeSkills.list', { adapterKind: runtime, refresh })
      if (request !== listRequest.current) return
      setScan(next)
      setSelectedId((current) => next.skills.some((skill) => skill.id === current) ? current : next.skills[0]?.id ?? null)
      setFilePath('SKILL.md')
      setFiles([])
      setContentRevision((revision) => revision + 1)
    } catch (reason) {
      if (request === listRequest.current) setError(readErrorMessage(reason))
    } finally {
      if (request === listRequest.current) setLoading(false)
    }
  }, [client, runtime])
  useEffect(() => {
    setScan(null)
    setSelectedId(null)
    void load(false)
    return () => { listRequest.current += 1 }
  }, [load])
  const selected = scan?.skills.find((skill) => skill.id === selectedId) ?? null
  useEffect(() => setPathCopyFailed(false), [selected?.id])
  useEffect(() => {
    if (!selected) { setContent(null); setContentError(null); return }
    let cancelled = false
    setContent(null)
    setContentError(null)
    void client.request<SkillContentView>('nativeSkills.read', { skillId: selected.id, path: filePath })
      .then((value) => { if (!cancelled) { setContent(value); setFiles(value.files) } })
      .catch((reason) => { if (!cancelled) setContentError(readErrorMessage(reason)) })
    return () => { cancelled = true }
  }, [client, runtime, selected?.id, filePath, contentRevision])
  const visible = useMemo(() => (scan?.skills ?? []).filter((skill) =>
    `${skill.name} ${skill.description} ${skill.entryPath}`.toLocaleLowerCase().includes(query.toLocaleLowerCase())
  ), [scan, query])
  const copyPath = async (skill: NativeSkillView): Promise<void> => {
    setPathCopyFailed(false)
    // A clipboard failure affects only this action, never the loaded content.
    try { await navigator.clipboard.writeText(skill.entryPath) }
    catch { setPathCopyFailed(true) }
  }
  return <div className="rebuilt-skills-page">
    <header className="rebuilt-skills-header">
      <div><h1>Skills</h1><p><UiText zh={runtime === 'hermes-cli' ? '此处展示约定目录中发现的技能文件，不代表 Hermes 当前已启用或加载。' : '查看各智能体的 Skills。'} /></p></div>
    </header>
    <div className="rebuilt-runtime-bar"><span><UiText zh={"智能体"} /></span>
      <Menu.Root>
        <Menu.Trigger asChild><button className="member-runtime-picker rebuilt-runtime-trigger" type="button" aria-label={uiAttribute("选择智能体，当前为 {0}", String(adapterLabel(runtime)))}><RuntimeGlyph kind={runtime} /><span>{adapterLabel(runtime)}</span><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 6 4 4 4-4" /></svg></button></Menu.Trigger>
        <Menu.Portal><Menu.Content className="runtime-model-picker-menu member-runtime-menu" align="end" sideOffset={5} loop>
          <Menu.RadioGroup className="runtime-picker-options" value={runtime} onValueChange={(value) => setRuntime(value as AdapterKind)}>
            <div className="runtime-picker-scroll">{visibleProductRuntimes(health?.hostPlatform ?? null, health?.runtimePlatformAdmission ?? []).map((kind) => <Menu.RadioItem key={kind} value={kind} textValue={adapterLabel(kind)} className="runtime-model-picker-item member-runtime-menu-item"><RuntimeGlyph kind={kind} /><span className="runtime-model-picker-copy"><strong>{adapterLabel(kind)}</strong></span><Menu.ItemIndicator className="runtime-model-picker-check">✓</Menu.ItemIndicator></Menu.RadioItem>)}</div>
          </Menu.RadioGroup>
        </Menu.Content></Menu.Portal>
      </Menu.Root>
      <button type="button" className="rebuilt-skill-action" onClick={() => void load(true)} disabled={loading}><SkillActionIcon name="refresh" /><UiText zh={"刷新"} /></button>
    </div>
    <div ref={root} className="rebuilt-skills-columns" data-compact={compact}>
      <aside id={`${id}-list`} className={`rebuilt-skills-list ${detailVisible ? 'is-detail-visible' : ''}`}>
        <div className="rebuilt-skills-toolbar"><strong>Skills</strong><span>{scan?.skills.length ?? '—'}<UiText zh={" 项"} /></span></div>
        <label className="rebuilt-skills-search"><span className="sr-only"><UiText zh={"搜索 Skills"} /></span><input type="search" placeholder={uiAttribute("搜索 Skill")} value={query} onChange={(event) => setQuery(event.target.value)} /></label>
        {error && <div className="rebuilt-skills-error read-failure" role="alert"><UiText zh={"执行端暂不可读："} />{error}<button type="button" onClick={() => void load(true)}><UiText zh={"重试"} /></button></div>}
        <NativeSkillDiagnostics diagnostics={scan?.diagnostics.filter((diagnostic) => !isNativeSkillMetadataFallback(diagnostic)) ?? []} />
        {loading && !scan && <p className="rebuilt-skills-empty"><UiText zh={"正在读取 Skills…"} /></p>}
        {!loading && scan && scan.skills.length === 0 && <p className="rebuilt-skills-empty"><UiText zh={"这个智能体尚未发现 Skills。"} /></p>}
        {scan && visible.length === 0 && scan.skills.length > 0 && <p className="rebuilt-skills-empty"><UiText zh={"没有匹配的 Skill。"} /></p>}
        <div className="rebuilt-skills-list-scroll">{visible.map((skill) => <button type="button" key={skill.id} className={`rebuilt-skill-row ${selectedId === skill.id ? 'is-selected' : ''}`} onClick={() => { if (selectedId !== skill.id) { setSelectedId(skill.id); setFilePath('SKILL.md'); setFiles([]) } setRaw(false); setDetailVisible(true) }}><SkillIdentityMark skillId={skill.id} name={skill.name} /><span><strong>{skill.name}</strong><small>{skill.description}</small></span></button>)}</div>
      </aside>
      {separator}
      <section id={`${id}-detail`} className={`rebuilt-skills-detail ${detailVisible ? 'is-detail-visible' : ''}`} aria-label={uiAttribute("Skill 预览")}>
        <button type="button" className="rebuilt-skills-back" onClick={() => setDetailVisible(false)}><UiText zh={"返回列表"} /></button>
        {selected ? <><header><h2>{selected.name}</h2><p>{selected.description}</p><div className="rebuilt-skill-source"><span title={selected.entryPath}>{selected.entryPath}</span><button type="button" onClick={() => void copyPath(selected)} aria-label={uiAttribute("复制 Skill 路径")}><UiText zh={"复制路径"} /></button>{pathCopyFailed && <em role="alert"><UiText zh="未能复制路径，请重试。" /></em>}</div><NativeSkillDiagnostics diagnostics={scan?.diagnostics.filter((diagnostic) => diagnostic.skillId === selected.id) ?? []} /></header><div className="rebuilt-skills-content"><SkillFileNavigation files={files} path={filePath} onSelect={(path) => { setFilePath(path); setRaw(false) }}>
          {/\.(?:md|markdown)$/iu.test(filePath) && content?.status !== 'too_large' && <div className="capability-view-modes" role="group" aria-label={uiAttribute("Skill 预览方式")}><button type="button" aria-pressed={!raw} onClick={() => setRaw(false)}><UiText zh={"阅读"} /></button><button type="button" aria-pressed={raw} onClick={() => setRaw(true)}><UiText zh={"源码"} /></button></div>}
        </SkillFileNavigation>{contentError ? <div className="rebuilt-skills-error read-failure" role="alert"><UiText zh={"正文暂不可读："} />{contentError}<button type="button" onClick={() => setContentRevision((revision) => revision + 1)}><UiText zh={"重试"} /></button></div>
          : content === null ? <p className="rebuilt-skills-empty"><UiText zh={"正在读取正文…"} /></p>
          : content.status === 'too_large' ? content.content === null
            ? <p className="rebuilt-skills-empty"><UiText zh={"该文件较大，暂不支持正文预览。"} /></p>
            : <><p className="rebuilt-skills-empty" role="status"><UiText zh="该文件较大，仅显示开头的纯文本（最多 256 KiB）。完整内容请查看原文件。" /></p><pre className="capability-source-code">{content.content}</pre></>
          : content.status === 'binary' ? <p className="rebuilt-skills-empty"><UiText zh={"该文件不是文本文件。"} /></p>
          : raw || !/\.(?:md|markdown)$/iu.test(filePath) ? <pre className="capability-source-code">{content.content}</pre>
          : <DocumentMarkdown className="capability-reading">{skillReadingContent(content.content ?? '')}</DocumentMarkdown>}</div></> : <p className="rebuilt-skills-empty"><UiText zh={"选择一项 Skill 查看正文。"} /></p>}
      </section>
    </div>
  </div>
}

function NativeSkillDiagnostics({ diagnostics }: { diagnostics: NativeSkillDiagnostic[] }): React.JSX.Element | null {
  const [copyError, setCopyError] = useState<string | null>(null)
  if (!diagnostics.length) return null
  const summary = [...new Set(diagnostics.map(nativeSkillDiagnosticLabel))].join(' · ')
  return <details className="native-skill-diagnostics">
    <summary>{summary} ({diagnostics.length})</summary>
    <ul>{diagnostics.map((diagnostic, index) => <li key={index}>
      <strong>{nativeSkillDiagnosticLabel(diagnostic)}</strong>
      <code>{diagnostic.path}</code><p>{diagnostic.message}</p>
    </li>)}</ul>
    {diagnostics.some(isNativeSkillMetadataFallback) && <p><UiText zh="部分信息使用了回退值，Skill 仍可使用。修改文件后刷新可更新。" /></p>}
    {diagnostics.some((diagnostic) => diagnostic.kind === 'metadata' && !diagnostic.skillId) && <p><UiText zh="当前列表可能未应用部分禁用设置。修复配置后刷新可更新。" /></p>}
    <button type="button" className="rebuilt-skill-action" onClick={() => {
      setCopyError(null)
      void navigator.clipboard.writeText(diagnostics.map(nativeSkillDiagnosticText).join('\n\n'))
        .catch((reason) => setCopyError(readErrorMessage(reason)))
    }}><UiText zh="复制诊断" /></button>
    {copyError && <p role="alert">{copyError}</p>}
  </details>
}

export function ToolboxSettings({ agents }: { agents: AgentProfile[] }): React.JSX.Element {
  const id = useId()
  const { root, compact, separator } = useCapabilitySplitter('rovai.toolbox-list-width.v1', `${id}-list ${id}-detail`)
  const client = useThreadClient()
  const [skills, setSkills] = useState<ToolboxSkillView[] | null>(null)
  const [selectedName, setSelectedName] = useState<string | null>(null)
  const [memberQuery, setMemberQuery] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [failedSave, setFailedSave] = useState<{ skillName: string; memberIds: string[]; expectedVersion: string; commandId: string } | null>(null)
  const [loadingError, setLoadingError] = useState<string | null>(null)
  const [descriptionOpen, setDescriptionOpen] = useState(false)
  const [descriptionContent, setDescriptionContent] = useState<string | null>(null)
  const [descriptionError, setDescriptionError] = useState<string | null>(null)
  const [detailVisible, setDetailVisible] = useState(false)
  const load = useCallback(async (): Promise<void> => {
    try {
      const next = await client.request<ToolboxSkillView[]>('toolbox.list')
      setSkills(next)
      setSelectedName((name) => next.some((skill) => skill.name === name) ? name : next[0]?.name ?? null)
      setLoadingError(null)
    } catch (reason) { setLoadingError(readErrorMessage(reason)) }
  }, [client])
  useEffect(() => { void load() }, [load])
  const selected = skills?.find((skill) => skill.name === selectedName) ?? null
  useEffect(() => {
    if (!descriptionOpen || !selectedName) return
    let cancelled = false
    setDescriptionContent(null)
    setDescriptionError(null)
    void client.request<{ content: string }>('toolbox.read', { skillName: selectedName })
      .then((value) => { if (!cancelled) setDescriptionContent(value.content) })
      .catch((reason) => { if (!cancelled) setDescriptionError(readErrorMessage(reason)) })
    return () => { cancelled = true }
  }, [client, descriptionOpen, selectedName])
  const members = agents.filter((agent) => agent.presence !== 'removed')
  const visibleMembers = members.filter((agent) => `${agent.displayName} ${agent.teamRole}`.toLocaleLowerCase().includes(memberQuery.toLocaleLowerCase()))
  const visibleSkills = skills ?? []
  const save = async (memberIds: string[], skillName = selected?.name, retry?: typeof failedSave): Promise<void> => {
    if (!skillName || busy) return
    const name = skillName
    const before = skills
    const expectedVersion = retry?.expectedVersion ?? before?.find((skill) => skill.name === name)?.version
    if (!expectedVersion) return
    const commandId = retry?.commandId ?? newCommandId()
    setError(null)
    setFailedSave(null)
    setBusy(true)
    setSkills((current) => current?.map((skill) => skill.name === name ? { ...skill, memberIds } : skill) ?? null)
    try {
      const result = await client.request<StoredCommandResult>('toolbox.setMembers', {
        commandId,
        command: { skillName: name, memberIds, expectedVersion }
      })
      if (result.status !== 'applied') {
        setSkills(before)
        setError(result.code === 'toolbox.members.conflict'
          ? uiAttribute('配置已在其他位置更新，请按新状态重试。')
          : uiAttribute('队员配置已变化，请重新选择。'))
        await load()
      } else {
        const version = result.payload.version
        if (typeof version === 'string') {
          setSkills((current) => current?.map((skill) => skill.name === name ? { ...skill, memberIds, version } : skill) ?? null)
        }
      }
    } catch (reason) {
      setSkills(before)
      setError(readErrorMessage(reason))
      setFailedSave({ skillName: name, memberIds, expectedVersion, commandId })
    }
    finally { setBusy(false) }
  }
  const selectedMembers = new Set(selected?.memberIds ?? [])
  const bulk = (enabled: boolean): void => {
    const next = new Set(selectedMembers)
    for (const member of visibleMembers) enabled ? next.add(member.agentId) : next.delete(member.agentId)
    void save([...next])
  }
  return <div className="rebuilt-skills-page">
    <header className="rebuilt-skills-header"><div><h1><UiText zh={"工具箱"} /></h1><p><UiText zh={"为队员勾选协作时可用的 Skills。"} /></p></div></header>
    <div ref={root} className="rebuilt-skills-columns" data-compact={compact}>
      <aside id={`${id}-list`} className={`rebuilt-skills-list ${detailVisible ? 'is-detail-visible' : ''}`}><div className="rebuilt-skills-toolbar"><strong><UiText zh={"协作 Skills"} /></strong><span className="rebuilt-toolbox-help"><button type="button" aria-label={uiAttribute("协作 Skills 说明")} aria-describedby={`${id}-toolbox-help`}>?</button><span id={`${id}-toolbox-help`} className="rebuilt-toolbox-help-popover" role="tooltip"><UiText zh={"为队员勾选后，其新一轮执行可按需读取该 Skill；会话中也可输入 / 单次选用。"} /></span></span><span>{skills?.length ?? '—'}<UiText zh={" 项"} /></span></div>
        {loadingError && <div className="rebuilt-skills-error read-failure" role="alert"><UiText zh={"工具箱暂不可读："} />{loadingError}<button type="button" onClick={() => void load()}><UiText zh={"重试"} /></button></div>}
        {!skills && !loadingError && <p className="rebuilt-skills-empty" role="status"><UiText zh={"正在读取工具箱…"} /></p>}
        {skills && visibleSkills.length === 0 && <p className="rebuilt-skills-empty"><UiText zh={"暂无 Skill。"} /></p>}
        <div className="rebuilt-skills-list-scroll">{visibleSkills.map((skill) => <button type="button" key={skill.name} className={`rebuilt-skill-row ${selectedName === skill.name ? 'is-selected' : ''}`} onClick={() => { setSelectedName(skill.name); setError(null); setFailedSave(null); setDetailVisible(true) }}><SkillIdentityMark skillId={skill.name} name={skill.name} /><span><strong>{skill.name}</strong><small>{skill.description ?? uiAttribute('说明暂不可读')}</small></span><em>{skill.memberIds.length ? uiAttribute("已选 {0} 人", String(skill.memberIds.length)) : uiAttribute("未分配")}</em></button>)}</div>
      </aside>
      {separator}
      <section id={`${id}-detail`} className={`rebuilt-skills-detail rebuilt-toolbox-detail ${detailVisible ? 'is-detail-visible' : ''}`} aria-label={uiAttribute("工具箱队员配置")}><button type="button" className="rebuilt-skills-back" onClick={() => setDetailVisible(false)}><UiText zh={"返回列表"} /></button>{selected ? <><header className="rebuilt-toolbox-heading"><div><h2>{selected.name}</h2><p>{selected.description ?? uiAttribute("说明暂不可读")}</p></div><button type="button" className="rebuilt-skill-action" onClick={() => setDescriptionOpen(true)}><SkillActionIcon name="file" /><UiText zh={"查看说明"} /></button></header><div className="rebuilt-skills-toolbar"><strong><UiText zh={"提供给队员"} /></strong><span><UiText zh={"已选 "} />{selected.memberIds.length}<UiText zh={" 人"} /></span><button type="button" disabled={busy || !visibleMembers.length} onClick={() => bulk(true)}><UiText zh={"全选"} />{memberQuery ? uiAttribute("当前结果") : ''}</button><button type="button" disabled={busy || !visibleMembers.length} onClick={() => bulk(false)}><UiText zh={"取消全选"} />{memberQuery ? uiAttribute("当前结果") : ''}</button></div><label className="rebuilt-skills-search"><span className="sr-only"><UiText zh={"搜索队员"} /></span><input type="search" placeholder={uiAttribute("搜索队员姓名或角色")} value={memberQuery} onChange={(event) => setMemberQuery(event.target.value)} /></label>{busy && <p role="status" className="rebuilt-skills-status"><UiText zh={"正在保存…"} /></p>}{error && <div className="rebuilt-skills-error" role="alert"><UiText zh={"保存失败："} />{error}{failedSave && <button type="button" disabled={busy} onClick={() => void save(failedSave.memberIds, failedSave.skillName, failedSave)}><UiText zh={"重试"} /></button>}</div>}{!members.length && <p className="rebuilt-skills-empty"><UiText zh={"暂无队员。"} /></p>}{members.length > 0 && visibleMembers.length === 0 && <p className="rebuilt-skills-empty"><UiText zh={"没有匹配的队员。"} /></p>}<div className="rebuilt-toolbox-members">{visibleMembers.map((agent) => <label key={agent.agentId} className="rebuilt-toolbox-member"><MemberAvatar agentId={agent.agentId} displayName={agent.displayName} avatarRef={agent.avatarRef} /><span><strong>{agent.displayName}</strong><small>{agent.teamRole}</small></span><input type="checkbox" checked={selectedMembers.has(agent.agentId)} disabled={busy} onChange={(event) => { const next = new Set(selectedMembers); event.target.checked ? next.add(agent.agentId) : next.delete(agent.agentId); void save([...next]) }} /></label>)}</div><Dialog.Root open={descriptionOpen} onOpenChange={setDescriptionOpen}><Dialog.Portal><Dialog.Overlay className="dialog-overlay app-dialog-overlay" /><Dialog.Content className="dialog-content app-dialog app-dialog-wide rebuilt-description-dialog"><div className="rebuilt-description-header"><div><small><UiText zh={"只读说明"} /></small><Dialog.Title>{selected.name}</Dialog.Title></div><Dialog.Close asChild><button type="button" className="icon-button" aria-label={uiAttribute("关闭说明")}>×</button></Dialog.Close></div><Dialog.Description className="sr-only">{selected.description ?? uiAttribute("只读 Skill 说明")}</Dialog.Description><div className="rebuilt-description-body">{descriptionError ? <p role="alert"><UiText zh={"说明暂不可读："} />{descriptionError}</p> : descriptionContent === null ? <p role="status"><UiText zh={"正在读取说明…"} /></p> : <DocumentMarkdown>{skillReadingContent(descriptionContent)}</DocumentMarkdown>}</div></Dialog.Content></Dialog.Portal></Dialog.Root></> : loadingError ? null : <p className="rebuilt-skills-empty">{skills ? uiAttribute("选择一项 Skill 配置队员。") : uiAttribute("正在读取工具箱…")}</p>}</section>
    </div>
  </div>
}

function SkillActionIcon({ name }: { name: 'refresh' | 'file' }): React.JSX.Element {
  return <svg viewBox="0 0 24 24" aria-hidden="true">{name === 'refresh'
    ? <path d="M20 11a8 8 0 1 0-2.5 6M20 4v7h-7" />
    : <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" /><path d="M14 2v6h6" /></>}
  </svg>
}
