import {
  $addUpdateTag, $applyNodeReplacement, $createTextNode, $getNodeByKey, $getRoot, $getSelection,
  $isElementNode, $isLineBreakNode, $isRangeSelection, $isTextNode,
  COMPOSITION_END_TAG, HISTORIC_TAG, mergeRegister, SKIP_DOM_SELECTION_TAG, TextNode,
  type EditorConfig, type ElementNode, type LexicalEditor, type LexicalNode,
  type NodeKey, type PointType, type RangeSelection, type SerializedTextNode
} from 'lexical'
import { projectWebLinkRanges } from './safe-markdown-model'
import { bareWebLinks, padPastedWebLink, type WebLinkRange } from './web-link-ranges'
import { ROVAI_ATOM_PRESENTATION_TAG, ROVAI_LINK_PRESENTATION_TAG } from './composer-draft-sync'

type SerializedWebLinkText = SerializedTextNode & { markdown?: true }

export class ComposerWebLinkNode extends TextNode {
  private readonly markdown: boolean

  constructor(text = '', markdown = false, key?: NodeKey) {
    super(text, key)
    this.markdown = markdown
  }

  static getType(): string { return 'composer-web-link' }

  static clone(node: ComposerWebLinkNode): ComposerWebLinkNode {
    return new ComposerWebLinkNode(node.__text, node.markdown, node.__key)
  }

  static importJSON(json: SerializedWebLinkText): ComposerWebLinkNode {
    return $applyNodeReplacement(new ComposerWebLinkNode(json.text, json.markdown)).updateFromJSON(json)
  }

  exportJSON(): SerializedWebLinkText {
    return { ...super.exportJSON(), markdown: this.markdown ? true : undefined }
  }

  createDOM(config: EditorConfig): HTMLElement {
    const element = super.createDOM(config)
    element.classList.add('composer-web-link')
    return element
  }

  canInsertTextBefore(): boolean { return false }

  isMarkdownLink(): boolean { return this.markdown }
}

function $replaceLinkText(node: TextNode, link?: WebLinkRange): TextNode {
  const key = node.getKey()
  const selection = $getSelection()
  const anchor = $isRangeSelection(selection) && selection.anchor.key === key ? selection.anchor.offset : null
  const focus = $isRangeSelection(selection) && selection.focus.key === key ? selection.focus.offset : null
  const text = node.getTextContent()
  const replacement = link
    ? $applyNodeReplacement(new ComposerWebLinkNode(text, link.markdown))
    : $createTextNode(text)
  replacement.setFormat(node.getFormat()).setStyle(node.getStyle())
  node.replace(replacement)
  const updated = $getSelection()
  if ($isRangeSelection(updated)) {
    if (anchor !== null) updated.anchor.set(replacement.getKey(), anchor, 'text')
    if (focus !== null) updated.focus.set(replacement.getKey(), focus, 'text')
  }
  return replacement
}

/** Extend an already recognized bare URL during the same edit that adds its
 * suffix. Lexical can put the insertion in either text node at the boundary. */
export function registerComposerWebLinkEdits(editor: LexicalEditor): () => void {
  return mergeRegister(
    editor.registerNodeTransform(ComposerWebLinkNode, node => {
      if (editor.isComposing() || node.isMarkdownLink()) return
      const text = node.getTextContent()
      const range = bareWebLinks(text)[0]
      if (range?.start !== 0) $replaceLinkText(node)
      else if (range.end < text.length) node.splitText(range.end)
    }),
    editor.registerNodeTransform(TextNode, node => {
      if (editor.isComposing() || !node.isSimpleText()) return
      const previous = node.getPreviousSibling()
      if (!(previous instanceof ComposerWebLinkNode) || previous.isMarkdownLink()) return
      const suffix = /^\S+/u.exec(node.getTextContent())?.[0]
      if (!suffix) return
      const prefix = previous.getTextContent()
      const range = bareWebLinks(prefix + suffix)[0]
      if (range?.start !== 0 || range.end <= prefix.length) return
      const [extension] = node.splitText(range.end - prefix.length)
      previous.mergeWithSibling(extension)
    })
  )
}

function $besideText(point: PointType, before: boolean): { text: string; node?: TextNode; offset?: number } {
  const node = point.getNode()
  if ($isTextNode(node)) {
    const offset = before ? point.offset - 1 : point.offset
    const character = node.getTextContent()[offset]
    if (character) return { text: character, node, offset }
  }
  const adjacent = $isElementNode(node)
    ? node.getChildAtIndex(before ? point.offset - 1 : point.offset)
    : before ? node.getPreviousSibling() : node.getNextSibling()
  if ($isTextNode(adjacent)) {
    const text = adjacent.getTextContent()
    const offset = before ? text.length - 1 : 0
    return { text: text[offset] ?? '', node: adjacent, offset }
  }
  if ($isLineBreakNode(adjacent)) return { text: '\n' }
  return { text: adjacent ? '\ufffc' : '' }
}

export function $insertPastedWebLink(selection: RangeSelection, text: string): boolean {
  const [start, end] = selection.isBackward()
    ? [selection.focus, selection.anchor] : [selection.anchor, selection.focus]
  const padded = padPastedWebLink(text, $besideText(start, true).text, $besideText(end, false).text)
  if (!padded) return false
  selection.insertRawText(padded.text)
  const updated = $getSelection()
  if (padded.advance && $isRangeSelection(updated)) {
    const next = $besideText(updated.focus, false)
    if (next.node && next.offset !== undefined) next.node.select(next.offset + 1, next.offset + 1)
  }
  return true
}

export type ComposerWebLink = WebLinkRange & { range: Range; literal: string }
type SourceText = { node: TextNode; start: number; end: number }
const SETTLE_MS = 150

function $linkSource(): { source: string; textNodes: SourceText[] } {
  let source = ''
  const textNodes: SourceText[] = []
  const visit = (node: ElementNode): void => {
    for (const child of node.getChildren()) {
      if ($isElementNode(child)) {
        visit(child)
        source += '\n'
      } else if ($isTextNode(child)) {
        const start = source.length
        source += child.getTextContent()
        if (source.length > start) textNodes.push({ node: child, start, end: source.length })
      } else {
        source += $isLineBreakNode(child) ? '\n' : '\ufffc'
      }
    }
  }
  visit($getRoot())
  return { source, textNodes }
}

function $applyLinkProjection(textNodes: SourceText[], links: WebLinkRange[]): void {
  let index = 0
  let lastLink: WebLinkRange | undefined
  let lastNode: TextNode | undefined
  for (const { node, start, end } of textNodes) {
    while (index < links.length && links[index].end <= start) index++
    if ((!links[index] || links[index].start >= end) && !(node instanceof ComposerWebLinkNode)) continue

    const pieces: Array<{ end: number; link?: WebLinkRange }> = []
    let offset = start
    for (let i = index; i < links.length && links[i].start < end; i++) {
      const link = links[i]
      if (offset < link.start) pieces.push({ end: link.start - start })
      offset = Math.min(end, link.end)
      pieces.push({ end: offset - start, link })
    }
    if (offset < end) pieces.push({ end: end - start })
    const parts = pieces.length > 1 ? node.splitText(...pieces.slice(0, -1).map(piece => piece.end)) : [node]
    parts.forEach((part, i) => {
      const { link } = pieces[i]
      if (link && lastNode && link === lastLink && part.getPreviousSibling()?.is(lastNode)) {
        lastNode = lastNode.mergeWithSibling(part)
        return
      }
      const alreadyLinked = part instanceof ComposerWebLinkNode
      lastNode = alreadyLinked === Boolean(link) && (!alreadyLinked || part.isMarkdownLink() === Boolean(link?.markdown))
        ? part : $replaceLinkText(part, link)
      lastLink = link
    })
  }
}

function domPoint(editor: LexicalEditor, entry: SourceText, sourceOffset: number, end: boolean): { text: Text; offset: number } | null {
  const element = editor.getElementByKey(entry.node.getKey())
  if (!element || sourceOffset < entry.start || sourceOffset > entry.end) return null
  const walker = element.ownerDocument.createTreeWalker(element, NodeFilter.SHOW_TEXT)
  let offset = sourceOffset - entry.start
  for (let text = walker.nextNode() as Text | null; text; text = walker.nextNode() as Text | null) {
    if (offset < text.length || end && offset === text.length) return { text, offset }
    offset -= text.length
  }
  return null
}

/** Update existing spans as the user types, and coalesce full Markdown
 * recognition separately so a long draft is not parsed on every keystroke. */
export function registerComposerWebLinks(editor: LexicalEditor, changed: () => void): {
  current(): ComposerWebLink[]
  destroy(): void
} {
  let timer: ReturnType<typeof setTimeout> | undefined
  let parsedSource: string | undefined
  let links: WebLinkRange[] = []
  const parse = (source: string): WebLinkRange[] => {
    if (source !== parsedSource) {
      links = projectWebLinkRanges(source)
      parsedSource = source
    }
    return links
  }
  const refresh = (): void => {
    clearTimeout(timer)
    const root = editor.getRootElement()
    if (!root) return
    if (editor.isComposing()) { schedule(); return }
    editor.update(() => {
      if (root.ownerDocument.activeElement !== root) $addUpdateTag(SKIP_DOM_SELECTION_TAG)
      const { source, textNodes } = $linkSource()
      $applyLinkProjection(textNodes, parse(source))
    }, { tag: [ROVAI_LINK_PRESENTATION_TAG, HISTORIC_TAG], discrete: true })
  }
  const schedule = (): void => {
    clearTimeout(timer)
    timer = setTimeout(refresh, SETTLE_MS)
  }
  const unregister = editor.registerUpdateListener(({ dirtyLeaves, dirtyElements, prevEditorState, tags }) => {
    if (tags.has(ROVAI_LINK_PRESENTATION_TAG) || tags.has(ROVAI_ATOM_PRESENTATION_TAG)
      || !dirtyLeaves.size && !dirtyElements.size) return
    changed()
    // Lexical can convert a composed text subclass to a plain TextNode.
    // Reproject touched links before paint, as with restored history snapshots.
    const compositionTouchedLink = tags.has(COMPOSITION_END_TAG) && prevEditorState.read(() =>
      [...dirtyLeaves].some(key => $getNodeByKey(key) instanceof ComposerWebLinkNode))
    if (tags.has(HISTORIC_TAG) || compositionTouchedLink) refresh()
    else schedule()
  })
  const unregisterRoot = editor.registerRootListener(root => {
    clearTimeout(timer)
    if (root) schedule()
  })
  return {
    current: () => {
      if (!editor.getRootElement() || editor.isComposing()) return []
      return editor.getEditorState().read(() => {
        const { source, textNodes } = $linkSource()
        const result: ComposerWebLink[] = []
        let index = 0
        for (const link of parse(source)) {
          while (index < textNodes.length && textNodes[index].end <= link.start) index++
          const first = textNodes[index]
          while (index < textNodes.length && textNodes[index].end < link.end) index++
          const last = textNodes[index]
          if (!first || !last) break
          const start = domPoint(editor, first, link.start, false)
          const end = domPoint(editor, last, link.end, true)
          if (!start || !end) continue
          const range = start.text.ownerDocument.createRange()
          range.setStart(start.text, start.offset)
          range.setEnd(end.text, end.offset)
          result.push({ ...link, range, literal: source.slice(link.start, link.end) })
        }
        return result
      })
    },
    destroy: () => {
      unregister()
      unregisterRoot()
      clearTimeout(timer)
    }
  }
}
