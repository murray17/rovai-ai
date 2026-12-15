import type { ThreadMessageView, ThreadMemberView, StructuredThreadMessageContent, AgentRunImageView } from '@contracts'
import DOMPurify from 'dompurify'
import { unified } from 'unified'
import remarkParse from 'remark-parse'
import type { Root, RootContent } from 'mdast'
import { uiAttribute } from './interface-language'
import { projectFileLink } from './project-file-reference'
import { projectReference } from './thread-reference'

export type MessageExportFormat = 'html' | 'png' | 'markdown'
export type MessageExportOptions = { avatars: boolean; authors: boolean; times: boolean; recipients: boolean }
export const defaultMessageExportOptions = (format: MessageExportFormat): MessageExportOptions => ({
  avatars: format !== 'markdown', authors: true, times: true, recipients: true
})
export function defaultMessageExportTitle(sourceTitle: string, scope: 'selected' | 'conversation' = 'selected'): string {
  const characters = Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(sourceTitle.trim()), part => part.segment)
  const source = characters.length > 40 ? characters.slice(0, 40).join('').trimEnd() + '…' : characters.join('')
  if (scope === 'conversation') return source || uiAttribute('未命名会话')
  return source ? source + ' · ' + uiAttribute('会话片段') : uiAttribute('会话片段')
}
export type MessageExportEntry = {
  message: ThreadMessageView; author: string; avatarRef: string | null; recipients: string[]
  markdown: string; reply: string | null; runtimeImages?: AgentRunImageView[]; avatarDataUrl?: string | null
  /** Frozen adjacency from the source timeline; never inferred from selected entries. */
  nextGroupedMessageId?: string | null
}
export function exportEntryShowsTime(entry: MessageExportEntry, next?: MessageExportEntry): boolean {
  return !next || entry.nextGroupedMessageId !== next.message.id
}
export function campMessageAuthorLabel(message: ThreadMessageView, memberById: ReadonlyMap<string, ThreadMemberView>, currentUserName: string): string {
  // Channel admission is Owner-only; this label does not change the stored author.
  if (message.authorType === 'user' || message.authorType === 'external_principal') return currentUserName
  if (message.authorType === 'system') return uiAttribute('系统')
  return memberById.get(message.authorId)?.displayName ?? message.authorDisplayName ?? uiAttribute('不可用队员')
}
export function createMessageExportEntry(message: ThreadMessageView, context: {
  memberById: ReadonlyMap<string, ThreadMemberView>; names: ReadonlyMap<string, string>
  currentUserName: string; avatarDataUrl: string | null; parent?: ThreadMessageView | null
  nextGroupedMessageId: string | null; runtimeImages: AgentRunImageView[]
}): MessageExportEntry {
  const { memberById, names, currentUserName, parent } = context
  const quoted = (message.quotes ?? []).map(q => {
    const excerpt = q.authorAtCapture ? q.authorAtCapture.displayName + '：' + q.text : q.text
    return q.userNote ? excerpt + '\n' + uiAttribute('批注') + '：' + q.userNote : excerpt
  })
  const reply = message.replyToThreadMessageId
    ? parent && !parent.withdrawn
      ? `${uiAttribute('回复')} ${campMessageAuthorLabel(parent, memberById, currentUserName)} · ${staticReferenceMarkdown(exportMessageMarkdown(parent.body, parent.content, names, currentUserName)).replace(/\\([\\`*_{}\[\]()<>#+.!|~-])/g, '$1').slice(0, 240)}`
      : uiAttribute('引用的消息当前不可用')
    : ''
  return { message: structuredClone(message), author: campMessageAuthorLabel(message, memberById, currentUserName),
    avatarRef: memberById.get(message.authorId)?.avatarRef ?? null,
    avatarDataUrl: message.authorType === 'user' ? context.avatarDataUrl : null,
    recipients: message.addressedAgentIds.map(id => names.get(id) ?? uiAttribute('不可用队员')),
    markdown: exportMessageMarkdown(message.body, message.content, names, currentUserName),
    reply: [reply, ...quoted].filter(Boolean).join('\n') || null,
    nextGroupedMessageId: context.nextGroupedMessageId, runtimeImages: context.runtimeImages }
}
export function exportableMessages(messages: readonly ThreadMessageView[]): ThreadMessageView[] {
  return messages.filter(m => !m.withdrawn && !m.id.startsWith('optimistic:') && !m.missionStart
    && ['user', 'agent', 'external_principal'].includes(m.authorType)).sort((a, b) => a.sequence - b.sequence)
}
export function toggleExportSelection(ids: ReadonlySet<string>, messages: readonly ThreadMessageView[], id: string, anchor: string | null, range: boolean): Set<string> {
  const next = new Set(ids), selecting = !ids.has(id)
  const start = messages.findIndex(m => m.id === anchor), end = messages.findIndex(m => m.id === id)
  if (end < 0) return next
  const targets = range && start >= 0 ? messages.slice(Math.min(start, end), Math.max(start, end) + 1) : [messages[end]]
  targets.forEach(m => selecting ? next.add(m.id) : next.delete(m.id))
  return next
}
export const literalMarkdown = (text: string): string => text.replace(/([\\`*_{}\[\]()<>#+.!|~-])/g, '\\$1')
const markdownParser = unified().use(remarkParse)
/** Preserve published reference projections; flatten other internal/file links without rewriting code or web links. */
function staticReferenceMarkdown(source: string, publishedReferences?: ReadonlySet<string>): string {
  const tree = markdownParser.parse(source) as Root
  const definitions = new Map(tree.children.flatMap(n => n.type === 'definition' ? [[n.identifier, n.url]] as const : []))
  const edits: { from: number; to: number; text: string }[] = []
  const label = (node: RootContent): string => 'children' in node ? node.children.map(child => label(child as RootContent)).join('') : 'value' in node ? node.value : 'alt' in node ? node.alt ?? '' : ''
  const visit = (node: RootContent): void => {
    if (node.type === 'link' && node.position?.start.offset !== undefined && node.position.end.offset !== undefined
      && publishedReferences?.has(source.slice(node.position.start.offset, node.position.end.offset))) return
    const url = node.type === 'link' || node.type === 'definition' ? node.url : node.type === 'linkReference' || node.type === 'imageReference' ? definitions.get(node.identifier) : undefined
    if (url !== undefined && !/^https?:\/\//i.test(url) && node.position?.start.offset !== undefined && node.position.end.offset !== undefined) {
      edits.push({ from: node.position.start.offset, to: node.position.end.offset, text: node.type === 'definition' ? '' : literalMarkdown(node.type === 'imageReference' ? `图片：${node.alt ?? ''}（${url}）` : label(node)) })
    } else if ('children' in node) node.children.forEach(child => visit(child as RootContent))
  }
  tree.children.forEach(visit)
  for (const edit of edits.sort((a, b) => b.from - a.from)) source = source.slice(0, edit.from) + edit.text + source.slice(edit.to)
  return source
}
export function exportMessageMarkdown(body: string, content: StructuredThreadMessageContent | null, names: ReadonlyMap<string, string>, currentUser: string): string {
  if (!content?.length) return staticReferenceMarkdown(body)
  const publishedReferences = new Set<string>()
  return staticReferenceMarkdown(content.map(s => {
    if (s.kind === 'text') return s.text
    if (s.kind === 'member_mention') return literalMarkdown('@' + (names.get(s.agentId) ?? '不可用队员'))
    if (s.kind === 'current_user_mention') return literalMarkdown('@' + currentUser)
    if (s.kind === 'all_members_mention') return '@所有队员'
    if (s.kind === 'project_file_reference' || s.kind === 'thread_reference' || s.kind === 'mission_reference') {
      const link = s.kind === 'project_file_reference' ? projectFileLink(s) : projectReference(s)
      publishedReferences.add(link)
      return link
    }
    if (s.kind === 'skill_mention') return literalMarkdown('/' + s.nameAtSend)
    return '> ' + literalMarkdown(s.senderDisplayName + '：' + s.body).replaceAll('\n', '\n> ')
      + s.attachmentSummaries.map(a => '\n> ' + literalMarkdown(a.name)).join('')
  }).join(''), publishedReferences)
}
export function messageExportMarkdown(title: string, entries: readonly MessageExportEntry[], options: MessageExportOptions): string {
  return '# ' + literalMarkdown(title) + '\n\n' + entries.map(e => {
    const heading = [options.authors ? e.author : '', options.times ? e.message.createdAt : ''].filter(Boolean).join(' · ')
    const attachments = e.message.attachments.map(a => literalMarkdown(
      `${a.previewKind === 'image' ? '图片' : '附件'}：${a.displayName}（${a.mediaType ?? a.kind}${a.byteSize !== null ? `，${a.byteSize} bytes` : ''}）`))
    return [heading ? '### ' + literalMarkdown(heading) : '', e.reply ? '> ' + literalMarkdown(e.reply).replaceAll('\n', '\n> ') : '',
      e.markdown, ...attachments, ...(e.runtimeImages ?? []).map(a => literalMarkdown(`图片：${a.displayName}（${a.mediaType}，${a.byteSize} bytes）`)),
      options.recipients && e.recipients.length ? '发送给 ' + e.recipients.map(n => literalMarkdown('@' + n)).join('、') : ''
    ].filter(Boolean).join('\n\n')
  }).join('\n\n---\n\n') + '\n'
}
export function exportFilename(title: string, format: MessageExportFormat): string {
  const name = title.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/[. ]+$/g, '').trim().slice(0, 100) || 'Rovai'
  return name + '.' + (format === 'markdown' ? 'md' : format)
}
export function downloadMessageExport(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob), link = document.createElement('a')
  link.href = url; link.download = name; document.body.append(link); link.click(); link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
const rasterDataURL = /^data:image\/(?:png|jpeg|gif|webp|avif);base64,/i
const readDataURL = (blob: Blob): Promise<string> => new Promise((resolve, reject) => {
  const reader = new FileReader()
  reader.onload = () => resolve(String(reader.result))
  reader.onerror = () => reject(reader.error)
  reader.readAsDataURL(blob)
})
class ExportResourcePendingError extends Error {
  constructor() { super(uiAttribute('图片加载超时，请重试导出。')) }
}
const layoutDimensions = /^(?:(?:min-|max-)?(?:width|height|inline-size|block-size)|grid-template-(?:columns|rows)|grid-auto-(?:columns|rows))$/
function taskMarker(input: HTMLInputElement, style: CSSStyleDeclaration): HTMLElement {
  const marker = document.createElement('span'), svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  marker.className = 'message-export-task-marker' + (input.checked ? ' is-complete' : '')
  marker.setAttribute('role', 'img'); marker.setAttribute('aria-label', input.checked ? uiAttribute('已完成') : uiAttribute('未完成'))
  Object.assign(marker.style, { display: 'inline-flex', verticalAlign: 'middle', width: style.width, height: style.height, margin: style.margin })
  svg.setAttribute('viewBox', '0 0 16 16'); svg.setAttribute('width', '100%'); svg.setAttribute('height', '100%'); svg.setAttribute('aria-hidden', 'true')
  const rect = document.createElementNS(svg.namespaceURI, 'rect')
  const accent = style.getPropertyValue('--conversation-action').trim()
  for (const [key, value] of Object.entries({ x: '1', y: '1', width: '14', height: '14', rx: '3', fill: input.checked ? accent : 'none', stroke: input.checked ? accent : style.getPropertyValue('--conversation-control-line').trim() })) rect.setAttribute(key, value)
  svg.append(rect)
  if (input.checked) {
    const check = document.createElementNS(svg.namespaceURI, 'path')
    for (const [key, value] of Object.entries({ d: 'm4 8 3 3 5-6', fill: 'none', stroke: style.getPropertyValue('--conversation-action-contrast').trim(), 'stroke-width': '1.7', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })) check.setAttribute(key, value)
    svg.append(check)
  }
  marker.append(svg); return marker
}
/** Only the export reader is captured. HTML retains fluid layout; PNG freezes the 720px reader. */
export async function snapshotExportDocument(root: HTMLElement, signal?: AbortSignal, format: 'html' | 'png' = 'html'): Promise<HTMLElement> {
  const pending = '[data-export-pending="true"], .member-avatar--loading'
  const deadline = Date.now() + 10_000
  while (root.querySelector(pending) && Date.now() < deadline) {
    signal?.throwIfAborted(); await pause(30)
  }
  signal?.throwIfAborted()
  if (root.querySelector(pending)) throw new ExportResourcePendingError()
  await Promise.race([document.fonts.ready, pause(2000)])
  const unavailableImages = new Set<HTMLImageElement>()
  // Intrinsic image sizes affect every ancestor. Decode the whole reader before
  // freezing any geometry, including attachment cards and the document height.
  await Promise.all([...root.querySelectorAll('img')].map(async img => {
    try {
      const state = await Promise.race([img.decode().then(() => 'ready'), pause(5000).then(() => 'pending')])
      signal?.throwIfAborted()
      if (state === 'pending') throw new ExportResourcePendingError()
      if (!img.complete || !img.naturalWidth) throw new Error('image_unavailable')
    } catch (error) {
      signal?.throwIfAborted()
      if (error instanceof ExportResourcePendingError) throw error
      unavailableImages.add(img)
    }
  }))
  // A hidden window may throttle animation frames; computed-style reads below
  // still flush layout once decoding has completed.
  await Promise.race([new Promise(resolve => requestAnimationFrame(resolve)), pause(50)])
  signal?.throwIfAborted()
  const clone = root.cloneNode(true) as HTMLElement
  const originals = [root, ...root.querySelectorAll<HTMLElement>('*')]
  const copies = [clone, ...clone.querySelectorAll<HTMLElement>('*')]
  for (let i = 0; i < originals.length; i++) {
    signal?.throwIfAborted()
    const from = originals[i], to = copies[i], style = getComputedStyle(from)
    const avatar = from.closest('.member-avatar,.local-message-avatar')
    const fixedSize = format === 'png' || avatar || from.closest('svg') || from.matches('.markdown-code-copy')
    if (!fixedSize) to.removeAttribute('style')
    for (const key of style) {
      const value = style.getPropertyValue(key)
      if (!fixedSize && layoutDimensions.test(key)) continue
      if (!key.startsWith('--') && !value.includes('url(') && !key.startsWith('animation') && !key.startsWith('transition')) to.style.setProperty(key, value)
    }
    if (!fixedSize) { to.style.minWidth = '0'; to.style.maxWidth = '100%' }
    if (format === 'html' && from.matches('.markdown-code-frame')) {
      const corner = from.querySelector<HTMLElement>(':scope > .markdown-code-corner')
      if (corner) to.style.gridTemplateColumns = `minmax(0, 1fr) ${corner.getBoundingClientRect().width}px`
    }
    for (const attr of [...to.attributes]) {
      if (attr.name.startsWith('on') || attr.name.startsWith('data-') || ['id', 'tabindex', 'title', 'aria-controls', 'aria-describedby', 'aria-haspopup', 'aria-expanded', 'srcset', 'srcdoc'].includes(attr.name)) to.removeAttribute(attr.name)
    }
    if (['button', 'link'].includes(to.getAttribute('role') ?? '')) to.removeAttribute('role')
    if (from instanceof HTMLInputElement && from.type === 'checkbox' && from.closest('.safe-markdown .task-list-item')) {
      to.replaceWith(taskMarker(from, style)); continue
    }
    if (from instanceof HTMLImageElement) {
      try {
        if (unavailableImages.has(from) || !from.complete || !from.naturalWidth) throw new Error('image_unavailable')
        if (rasterDataURL.test(from.src)) to.setAttribute('src', from.src)
        else {
          // Attachment/avatar blobs come through the existing read boundary. Keep
          // their original bytes; never fetch a remote URL discovered in a message.
          const blob = from.src.startsWith('blob:') ? await fetch(from.src, { signal }).then(r => r.blob()) : null
          if (blob && /^image\/(?:png|jpeg|gif|webp|avif)$/i.test(blob.type)) to.setAttribute('src', await readDataURL(blob))
          else {
            const canvas = document.createElement('canvas')
            canvas.width = from.naturalWidth; canvas.height = from.naturalHeight
            if (canvas.width * canvas.height > 32_000_000) throw new Error('image_too_large')
            canvas.getContext('2d')!.drawImage(from, 0, 0)
            to.setAttribute('src', canvas.toDataURL('image/png')); canvas.width = canvas.height = 0
          }
        }
        if (format === 'html' && !avatar) {
          to.style.width = to.style.height = 'auto'
          to.style.maxWidth = '100%'
        }
      } catch (error) {
        signal?.throwIfAborted()
        if (error instanceof ExportResourcePendingError) throw error
        to.replaceWith(document.createTextNode(from.alt || '图片不可用'))
      }
    }
  }
  clone.style.position = 'static'; clone.style.margin = '0'; clone.style.maxHeight = 'none'; clone.style.overflow = 'visible'
  clone.style.height = format === 'png' ? `${Math.ceil(root.scrollHeight)}px` : 'auto'
  clone.style.width = format === 'png' ? '720px' : 'min(720px, 100%)'
  if (format === 'html') {
    clone.querySelectorAll<HTMLElement>('.markdown-table-frame').forEach(node => { node.style.gridTemplateColumns = 'minmax(0, 1fr)' })
    // Computed grid tracks are pixel lengths. Restore the relative reference
    // tracks so its icon and title stay together as the document gets narrower.
    clone.querySelectorAll<HTMLElement>('.ref-message-link').forEach(node => { node.style.gridTemplateColumns = 'auto minmax(0, 1fr) auto' })
  }
  clone.querySelectorAll('script,iframe,object,embed,form,input,textarea,video,audio,.markdown-table-copy,.sr-only').forEach(n => n.remove())
  if (format === 'png') clone.querySelectorAll('.markdown-code-copy').forEach(n => n.remove())
  clone.querySelectorAll('button,a').forEach(node => {
    if (format === 'html' && node.matches('.markdown-code-corner > button.markdown-code-copy')) return
    if (node.tagName === 'A' && /^https?:\/\//i.test(node.getAttribute('href') ?? '')) {
      node.setAttribute('target', '_blank'); node.setAttribute('rel', 'noopener noreferrer'); return
    }
    const span = document.createElement('span'); span.className = node.className; span.setAttribute('style', node.getAttribute('style') ?? '')
    span.style.cursor = 'default'; span.append(...node.childNodes); node.replaceWith(span)
  })
  // Allow only self-contained raster images. No local paths, scriptable SVG images or future network reads.
  clone.querySelectorAll('img').forEach(img => { if (!rasterDataURL.test(img.src)) img.removeAttribute('src') })
  const safe = DOMPurify.sanitize(clone.outerHTML, { RETURN_DOM: true, ADD_TAGS: ['svg', 'path'], FORBID_TAGS: ['style', 'script', 'foreignObject'], FORBID_ATTR: ['srcset', 'srcdoc'] })
  return (safe as HTMLElement).firstElementChild as HTMLElement
}
const escapeHTML = (s: string) => s.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!))
// Trusted, fixed script; message content is never interpolated into executable code.
const exportScript = `const copyIcons=new WeakMap();document.addEventListener('click',async e=>{
  const b=e.target.closest('[data-copy-code]');
  if(b){
    const code=b.closest('.markdown-code-frame')?.querySelector('pre code');if(!code)return;
    const label='复制代码',svg=b.querySelector('svg');if(svg&&!copyIcons.has(b))copyIcons.set(b,svg.innerHTML);const icon=copyIcons.get(b);
    try{
      await navigator.clipboard.writeText(code.textContent??'');b.title='已复制代码';
      if(svg)svg.innerHTML='<path d="m5 12 4 4L19 6"></path>';
      setTimeout(()=>{if(svg)svg.innerHTML=icon;b.title=label;b.setAttribute('aria-label',label)},1800);
    }catch{
      const r=document.createRange();r.selectNodeContents(code);getSelection().removeAllRanges();getSelection().addRange(r);b.title='请复制已选代码';
    }
    b.setAttribute('aria-label',b.title);return;
  }
  const im=e.target.closest('img');if(im&&!im.closest('.member-avatar,.local-message-avatar')){const d=document.querySelector('dialog');d.querySelector('img').src=im.src;d.showModal()}
});document.querySelector('dialog').addEventListener('click',e=>e.currentTarget.close());`
export function standaloneExportHTML(title: string, root: HTMLElement): string {
  const copy = root.cloneNode(true) as HTMLElement
  copy.querySelectorAll<HTMLButtonElement>('.markdown-code-corner > button.markdown-code-copy').forEach(button => {
    button.type = 'button'; button.dataset.copyCode = ''; button.disabled = false
    button.setAttribute('aria-busy', 'false'); button.setAttribute('aria-label', '复制代码'); button.title = '复制代码'
  })
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'nonce-rovai-export'; base-uri 'none'; form-action 'none'"><title>${escapeHTML(title)}</title><style>body{margin:0;display:flex;justify-content:center;background:${root.style.backgroundColor};color:${root.style.color};font-family:system-ui}body>article{max-width:100%}dialog{max-width:95vw;max-height:95vh;padding:0;border:0}dialog img{display:block;max-width:95vw;max-height:95vh;object-fit:contain}dialog::backdrop{background:#000b}</style></head><body>${copy.outerHTML}<dialog aria-label="放大图片"><img alt="点击关闭图片"></dialog><script nonce="rovai-export">${exportScript}</script></body></html>`
}
export async function exportDocumentPNG(root: HTMLElement): Promise<Blob> {
  const width = 720, height = Math.ceil(root.getBoundingClientRect().height || parseFloat(root.style.height))
  if (!height || height > 8192 || width * height * 4 > 24_000_000) throw new Error('长图过长，请减少选中消息或改用 HTML。')
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width * 2}" height="${height * 2}" viewBox="0 0 ${width} ${height}"><foreignObject width="100%" height="100%">${new XMLSerializer().serializeToString(root)}</foreignObject></svg>`
  const image = new Image(); image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
  await image.decode()
  const canvas = document.createElement('canvas'); canvas.width = width * 2; canvas.height = height * 2
  const context = canvas.getContext('2d'); if (!context) throw new Error('图片生成失败，请重试或改用 HTML。')
  context.drawImage(image, 0, 0)
  try { return await new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('图片生成失败，请重试。')), 'image/png')) }
  finally { canvas.width = canvas.height = 0 }
}
