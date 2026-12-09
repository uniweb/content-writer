/**
 * @fileoverview Serialize inline ProseMirror content (text nodes with marks) to markdown
 *
 * Handles mark interleaving, link/button/span wrapping, and bold/italic nesting.
 */

import { serializeAttributes } from './attributes.js'
import { warnUnmappedMark, warnUnmappedNode } from './diagnostics.js'

/**
 * Marks the markdown serializer can represent. Any other mark on an
 * inline node has its styling dropped (the text is still emitted) and is
 * reported by the no-silent-drop guard — e.g. an editor's `highlight`,
 * `textStyle` (colour) or `uniqueID`, none of which a stored text holds.
 */
const KNOWN_MARKS = new Set(['bold', 'italic', 'code', 'strike', 'underline', 'superscript', 'subscript', 'link', 'button', 'span'])

/**
 * The marks written inside a bracketed span, with the name each is written as:
 * `[x]{underline}`, `[2]{sup}`, `[2]{sub}` — content-reader's `MARK_NAMES`, read
 * back as the same marks (2026-11-17). A text's span and these share one bracket
 * (`withOneBracket`).
 */
const BRACKET_NAMES = { underline: 'underline', superscript: 'sup', subscript: 'sub' }

/**
 * A text node's marks as markdown can hold them: its span and the marks a span's
 * bracket writes (`BRACKET_NAMES`) merged into one span, where the outermost of
 * them was, and never around a link or a button.
 *
 * The reader reads formatting inside a bracket (`[**x** y]{accent}`) and a bracket
 * inside a link (`[[2]{sup}](url)`), but no bracket inside another and no link
 * inside a bracket. So a text's brackets become one — `[x]{underline accent}`,
 * never `[[x]{underline}]{accent}` — and a link goes around it. Anything else
 * keeps the order the reader gave, so an author's file is written back as it was.
 */
function withOneBracket(node) {
  const marks = node?.type === 'text' ? node.marks : null
  if (!marks?.some(isBracketMark)) return node
  const attrs = {}
  for (const type of Object.keys(BRACKET_NAMES)) {
    if (marks.some((m) => m.type === type)) attrs[BRACKET_NAMES[type]] = true
  }
  for (const m of marks) if (m.type === 'span') Object.assign(attrs, m.attrs || {})
  const last = marks.findLastIndex(isBracketMark)
  const rest = marks.filter((m) => !isBracketMark(m))
  const inside = marks.slice(0, last).filter((m) => !isBracketMark(m)).length
  const link = rest.findIndex((m) => m.type === 'link' || m.type === 'button')
  const at = link === -1 ? inside : Math.min(inside, link)
  return { ...node, marks: [...rest.slice(0, at), { type: 'span', attrs }, ...rest.slice(at)] }
}

const isBracketMark = (m) => m.type === 'span' || !!BRACKET_NAMES[m.type]

/** Report any inline mark we have no markdown form for (deduped per type). */
function reportUnknownMarks(content) {
  for (const node of content) {
    if (!node?.marks) continue
    for (const mark of node.marks) {
      if (!KNOWN_MARKS.has(mark.type)) warnUnmappedMark(mark.type)
    }
  }
}

/**
 * Check if two marks are the same (same type and same attrs for link/button/span).
 */
function marksEqual(a, b) {
  if (a.type !== b.type) return false
  if (a.type === 'link' || a.type === 'button' || a.type === 'span') {
    return JSON.stringify(a.attrs) === JSON.stringify(b.attrs)
  }
  return true
}

/**
 * Would `inner` on its own re-parse to exactly this link?
 *
 * An author who writes a bare `https://example.com` gets a link mark whose
 * href equals its text. Writing that back as `[https://example.com](https://example.com)`
 * is content-identical but rewrites the author's file — and content-writer is
 * what the editor uses to sync back to a developer's repository, so every save
 * would churn every bare URL in it.
 *
 * Kept deliberately narrow. The bare form is only emitted when the mark
 * carries nothing but an href, the text IS that href (or its address, for
 * mailto), and the URL is one GFM autolinking will recapture with the same
 * bounds: no whitespace or brackets, and no trailing punctuation, which
 * autolink detection excludes from the match. Anything else keeps the
 * explicit form, which is always correct if more verbose.
 */
const AUTOLINK_SAFE = /^[^\s<>()[\]]*[^\s<>()[\].,;:!?'"]$/

function isBareAutolink(mark, inner) {
  const { href, title, ...rest } = mark.attrs || {}
  if (!href || title || Object.keys(rest).length > 0) return false
  if (href === inner) return /^https?:\/\//.test(href) && AUTOLINK_SAFE.test(href)
  if (href === `mailto:${inner}`) return AUTOLINK_SAFE.test(inner) && inner.includes('@')
  return false
}

/**
 * A link's title or a picture's caption, written in double quotes after its address, with a space
 * before it. Its `"` and `\` are escaped, as CommonMark reads a title, so it comes back as it was
 * whatever it holds: a caption with an apostrophe or a quotation, a path with a backslash.
 */
function titlePartOf(title) {
  return title ? ` "${String(title).replace(/[\\"]/g, '\\$&')}"` : ''
}

/**
 * An address (a link's href, a picture's src, with its `button:` or `icon:` prefix) as content-reader
 * reads it back: as it is, where the reader's bare form takes it, else in CommonMark's angle brackets,
 * with `<`, `>` and `\` escaped. The bare form takes no space, quote or `<`, and parentheses only one
 * balanced level deep, so a file named as people name files, `education logo hat.jpg`, is written
 * `<…>`. ⛔ Until 2026-12-09 every address was written bare: one holding a space read back as the
 * text of its markdown, the picture or link gone, and one holding a quote lost its `{…}` attributes.
 */
const BARE_DESTINATION = /^(?!<)(?:[^()"'\s]|\([^()\s]*\))+$/

function destinationOf(address) {
  const text = String(address ?? '')
  if (text === '' || BARE_DESTINATION.test(text)) return text
  return `<${text.replace(/[\\<>]/g, '\\$&')}>`
}

/**
 * Serialize a link mark's suffix: (href "title"){attrs}
 */
function serializeLinkSuffix(mark) {
  const { href, title, ...rest } = mark.attrs || {}
  const titlePart = titlePartOf(title)
  const attrStr = serializeAttributes(rest, ['href', 'title'])
  return `(${destinationOf(href)}${titlePart})${attrStr}`
}

/**
 * Serialize a button mark's suffix: (button:href "title"){attrs}
 */
function serializeButtonSuffix(mark) {
  const { href, title, variant, ...rest } = mark.attrs || {}
  const titlePart = titlePartOf(title)
  // Build attrs with variant first for consistent ordering
  const extraAttrs = {}
  if (variant && variant !== 'primary') {
    extraAttrs.variant = variant
  }
  Object.assign(extraAttrs, rest)
  const attrStr = serializeAttributes(extraAttrs, ['href', 'title'])
  return `(${destinationOf(`button:${href}`)}${titlePart})${attrStr}`
}

/**
 * Serialize a span mark's suffix: {.class #id attrs}
 */
function serializeSpanSuffix(mark) {
  return serializeAttributes(mark.attrs || {})
}

/**
 * Serialize an inset_ref node (a foundation-component reference) back to
 * markdown. Shared by both the block path (the document-level node
 * serializer) and the inline path (mid-prose insets, cites, refs) so a
 * single definition stays the inverse of the content-reader parser.
 *
 *   visual  (the `!` form, default)  → ![label](@Component){attrs}
 *   text    (embedKind: 'text')      → [label](@Component){attrs}
 *   Cite/Ref text-inset with a key   → [@key] / [#id] {attrs}  (sigil shorthand)
 *
 * `label` is the reference key (keyed form) when present, else the alt
 * text. `component`/`embedKind`/`alt`/`key` are structural and consumed
 * here; everything else in attrs becomes curly-brace attributes.
 *
 * Visual is the parser's default (block.js treats `embedKind !== 'text'`
 * as visual, and the inset extractor omits the default), so the `!` is
 * emitted unless `embedKind` is explicitly `'text'`.
 */
export function serializeInsetRef(node) {
  const { component, embedKind, alt, key, ...rest } = node.attrs || {}
  const attrStr = serializeAttributes(rest)
  const isText = embedKind === 'text'

  // A keyed Cite/Ref text-inset round-trips to its sigil shorthand —
  // [@key] / [#id] — the cleanest canonical form and exactly what the
  // cite/ref tokenizers produce. (key already carries its @/# sigil.)
  if (isText && key && (component === 'Cite' || component === 'Ref')) {
    return `[${key}]${attrStr}`
  }

  const label = key ?? alt ?? ''
  const bang = isText ? '' : '!'
  return `${bang}[${label}](@${component})${attrStr}`
}

/**
 * Icon library short codes, mirroring content-reader's `ICON_FAMILIES_SHORT`.
 *
 * The two spellings are not interchangeable on the way back in: the reader
 * accepts `family:name` for ANY family but `family-name` only for a short
 * code, deliberately, so a dash form stays unambiguous against an ordinary
 * relative path. Emitting the dash form for a full family name produced
 * `![](lucide-star)`, which reads back as a plain image with
 * `src: "lucide-star"` — the icon destroyed, and stable in that state.
 */
const ICON_SHORT_CODES = new Set([
  'lu', 'hi', 'hi2', 'pi', 'tb', 'fi', 'bs', 'md', 'ai',
  'ri', 'si', 'io5', 'bi', 'vsc', 'wi', 'gi', 'fa', 'fa6',
])

/**
 * Spell an icon reference so the reader parses it back as an icon.
 * @param {string} library
 * @param {string} name
 * @returns {string}
 */
function iconRef(library, name) {
  return ICON_SHORT_CODES.has(library) ? `${library}-${name}` : `${library}:${name}`
}

// ⛔ A stored picture's identity (`assetId`/`assetExt`, and a poster's and a preview's pair) is not
// printed. It belongs to the address it stood beside, which an author may change, so content-reader
// never reads it from text, and whoever turns stored content into text keeps it beside the text: a
// project's asset map (@uniweb/build's `uwx/asset-map.js`), or @uniweb/agent's `/section`, by the
// address.
const IDENTITY = ['assetId', 'assetExt', 'posterAssetId', 'posterAssetExt', 'previewAssetId', 'previewAssetExt']

/** An image node's attributes, as they are printed: its identity left out. */
function printable(attrs) {
  const out = { ...(attrs || {}) }
  for (const key of IDENTITY) delete out[key]
  return out
}

/**
 * Serialize an inline image node (icon within a paragraph).
 */
function serializeInlineImage(node) {
  const attrs = printable(node.attrs)
  const { src, alt, caption, role, library, name, ...rest } = attrs

  // Icon with library+name → dash for a short code, colon otherwise
  if (library && name) {
    const iconSrc = iconRef(library, name)
    const extraAttrs = { ...rest }
    // Remove icon-derived attrs from extra attrs
    delete extraAttrs.size
    delete extraAttrs.color
    // Add back size and color if they exist
    if (attrs.size) extraAttrs.size = attrs.size
    if (attrs.color) extraAttrs.color = attrs.color
    const attrStr = serializeAttributes(extraAttrs)
    const altPart = alt || ''
    return `![${altPart}](${iconSrc})${attrStr}`
  }

  // Icon with src and role=icon → icon:src prefix
  if (role === 'icon' && src) {
    const attrStr = serializeAttributes(rest, ['role'])
    const altPart = alt || ''
    const captionPart = titlePartOf(caption)
    return `![${altPart}](${destinationOf(`icon:${src}`)}${captionPart})${attrStr}`
  }

  // Regular image (shouldn't normally appear inline, but handle it)
  return serializeBlockImage(node)
}

/**
 * Serialize a block-level image node.
 */
export function serializeBlockImage(node) {
  const { src, alt, caption, role, library, name, ...rest } = printable(node.attrs)

  // Icon with library+name → dash for a short code, colon otherwise
  if (library && name) {
    const iconSrc = iconRef(library, name)
    const extraAttrs = { ...rest }
    const attrStr = serializeAttributes(extraAttrs)
    const altPart = alt || ''
    return `![${altPart}](${iconSrc})${attrStr}`
  }

  // Build the src part
  let srcPart = src || ''

  // For non-default roles, use role:src prefix format (except for video/pdf which use attrs)
  // Build attrs with role first for consistent ordering
  const attrsToSerialize = {}
  if (role && role !== 'image') {
    if (role === 'icon' && src) {
      srcPart = `icon:${src}`
    } else {
      attrsToSerialize.role = role
    }
  }
  Object.assign(attrsToSerialize, rest)

  const altPart = alt || ''
  const captionPart = titlePartOf(caption)
  const attrStr = serializeAttributes(attrsToSerialize)
  return `![${altPart}](${destinationOf(srcPart)}${captionPart})${attrStr}`
}

/**
 * Serialize an array of inline ProseMirror nodes to a markdown string.
 *
 * @param {Array} content - Array of text/image nodes with optional marks
 * @returns {string} Markdown string
 */
export function serializeInlineContent(content, { lineBreak = '\\\n' } = {}) {
  if (!content || content.length === 0) return ''

  // A line break with nothing after it in its block has no spelling here: `\` at the end of a
  // paragraph reads back as a backslash, and trailing spaces are stripped. It draws nothing there
  // either, so it is left out, with the spaces after it. (`<br/>`, a heading's or a table cell's
  // spelling, reads back wherever it is.)
  if (lineBreak === '\\\n') content = withoutTrailingBreaks(content)
  if (content.length === 0) return ''

  // No silent drops: flag any mark we can't represent before serializing.
  reportUnknownMarks(content)

  return serializeRuns(mergeAdjacentText(content.map(withOneBracket)), { lineBreak, literal: false })
}

/**
 * Join neighbouring text nodes that carry the same marks, as ProseMirror itself
 * would. The reader splits a run wherever markdown had an escape — `\<name>`
 * arrives as `<` and `name>` — and the escaping below has to see the run whole,
 * or a `<` that ends one node would go out bare before the tag-like text of the
 * next.
 *
 * @param {Array} content
 * @returns {Array}
 */
function mergeAdjacentText(content) {
  const out = []
  for (const node of content) {
    const last = out[out.length - 1]
    if (
      node?.type === 'text' &&
      last?.type === 'text' &&
      JSON.stringify(last.marks || []) === JSON.stringify(node.marks || [])
    ) {
      out[out.length - 1] = { ...last, text: (last.text || '') + (node.text || '') }
    } else {
      out.push(node)
    }
  }
  return out
}

/**
 * Escape text so the reader decodes it back to the same characters.
 *
 * A text node holds the characters a reader sees, and content-reader decodes
 * what markdown escapes — so the two characters it would otherwise read as
 * something else are escaped here: a `<` that would open a tag or an autolink,
 * and an `&` that would spell a character reference. `a < b` and `R&D` stay as
 * they are. ⛔ Until 2026-10-14 a text node held HTML and was written verbatim.
 *
 * @param {string} text
 * @returns {string}
 */
function escapeMarkdownText(text) {
  return String(text)
    .replace(/&(?=#[0-9]+;|#[xX][0-9a-fA-F]+;|[A-Za-z][A-Za-z0-9]*;)/g, '\\&')
    .replace(/<(?=[A-Za-z/!?])/g, '\\<')
}

/**
 * Escape text that is plain where it is read — a table's caption — so the
 * reader's inline pass reads back these characters and no markup.
 *
 * A text node's own escaping (above) is enough in a paragraph, where `*` that
 * the author typed was emphasis to begin with. A plain-text value never held
 * any, so every character an inline lexer would take as markup is escaped: `\`
 * itself, emphasis and strikethrough (`*`, `~`, `_` outside a word), code
 * (`` ` ``), a link, a span or an image (`[`), and math (`$`). The reader decodes
 * each `\x` back to `x`.
 *
 * @param {string} text
 * @returns {string}
 */
export function escapePlainText(text) {
  return escapeMarkdownText(
    String(text)
      .replace(/\\/g, '\\\\')
      .replace(/[*`[~$]/g, (c) => `\\${c}`)
      .replace(/(?<![A-Za-z0-9])_|_(?![A-Za-z0-9])/g, '\\_'),
  )
}

/**
 * Serialize a run of inline nodes, honoring mark nesting.
 *
 * `node.marks` is **ordered, innermost first** — the reader records which mark
 * the author wrapped around which. `**\`x\`**` gives `[code, bold]`;
 * `[**x**](url)` gives `[bold, link]`; `**[x](url)**` gives `[link, bold]`.
 * The semantic parser already reads that order (it renders
 * `<strong><code>x</code></strong>`), and this serializer now does too.
 *
 * The algorithm is one rule applied recursively: take the OUTERMOST mark of
 * the first node, absorb every following node that shares it, strip that one
 * mark from the group, recurse, then wrap the result once.
 *
 * Absorbing the neighbours is what keeps a mark that spans several nodes from
 * being re-emitted around each of them. `**Preview with \`pnpm dev\`.**` is
 * three text nodes — `[bold]`, `[code, bold]`, `[bold]` — and wrapping each
 * separately produced the invalid `**Preview with **\`pnpm dev\`**.**`.
 *
 * @param {Array} nodes - Inline nodes
 * @returns {string} Markdown string
 */
function serializeRuns(nodes, context) {
  const out = []
  let i = 0

  while (i < nodes.length) {
    const node = nodes[i]
    const outer = node.type === 'text' ? outermostMark(node) : null

    if (!outer) {
      out.push(serializePlainNode(node, context))
      i++
      continue
    }

    // Absorb the consecutive text nodes wrapped by this same mark.
    const group = []
    let j = i
    while (j < nodes.length && nodes[j].type === 'text') {
      const candidate = outermostMark(nodes[j])
      if (!candidate || !marksEqual(candidate, outer)) break
      group.push(withoutOutermostMark(nodes[j]))
      j++
    }

    if (DELIMITED.has(outer.type)) {
      const { lead, inside, trail } = edgesOf(group)
      const inner = serializeRuns(inside, context)
      out.push(lead + (inner ? applyMark(inner, outer) : '') + trail)
    } else {
      // A code span is literal: what it wraps is written as the characters it is.
      const inner = serializeRuns(group, outer.type === 'code' ? { ...context, literal: true } : context)
      out.push(applyMark(inner, outer))
    }
    i = j
  }

  return out.join('')
}

/**
 * The marks written with delimiters. CommonMark reads `**` (or `*`, `~~`) as opening only before a
 * character that isn't a space, and as closing only after one, so a bold run that ends in a space,
 * as an editor's selection often does, came back as `**Research Topics **`, the asterisks themselves
 * on the page. Its edge spaces are written outside it: `**Research Topics** `.
 */
const DELIMITED = new Set(['bold', 'italic', 'strike'])

/**
 * A run's spaces at either edge, as plain text, and the run between them. A code span keeps its own
 * spaces: they are its text, and the delimiter beside its backtick reads either way.
 */
function edgesOf(group) {
  const inside = [...group]
  let lead = ''
  let trail = ''
  const spaced = (node) => node?.type === 'text' && !(node.marks || []).some((m) => m.type === 'code')
  while (spaced(inside[0])) {
    const space = /^\s+/.exec(inside[0].text)?.[0]
    if (!space) break
    lead += space
    const rest = inside[0].text.slice(space.length)
    if (rest) inside[0] = { ...inside[0], text: rest }
    else inside.shift()
  }
  while (spaced(inside[inside.length - 1])) {
    const last = inside[inside.length - 1]
    const space = /\s+$/.exec(last.text)?.[0]
    if (!space) break
    trail = space + trail
    const rest = last.text.slice(0, -space.length)
    if (rest) inside[inside.length - 1] = { ...last, text: rest }
    else inside.pop()
  }
  return { lead, inside, trail }
}

/**
 * The mark an author wrapped outermost — the last entry, since marks are
 * ordered innermost first.
 *
 * @param {Object} node
 * @returns {Object|null}
 */
function outermostMark(node) {
  const marks = node.marks || []
  return marks.length ? marks[marks.length - 1] : null
}

/**
 * The same node with its outermost mark peeled off.
 * @param {Object} node
 * @returns {Object}
 */
function withoutOutermostMark(node) {
  return { ...node, marks: (node.marks || []).slice(0, -1) }
}

/**
 * Wrap already-serialized inner markdown in one mark.
 *
 * A mark with no markdown form leaves the text alone — the no-silent-drop
 * guard has already reported it.
 *
 * @param {string} inner - Serialized inner content
 * @param {Object} mark
 * @returns {string}
 */
function applyMark(inner, mark) {
  switch (mark.type) {
    case 'code':
      return serializeCodeSpan(inner)
    case 'bold':
      return `**${inner}**`
    case 'italic':
      return `*${inner}*`
    case 'strike':
      // GFM. The editor's strike mark is author-reachable (input rule, paste
      // rule, Mod-Shift-s) and had no markdown form, so it was dropped.
      return `~~${inner}~~`
    case 'link':
      return isBareAutolink(mark, inner) ? inner : `[${inner}]${serializeLinkSuffix(mark)}`
    case 'button':
      return `[${inner}]${serializeButtonSuffix(mark)}`
    case 'span':
      return `[${inner}]${serializeSpanSuffix(mark)}`
    default:
      return inner
  }
}

/**
 * Serialize a plain node (no wrapping mark).
 */
function serializePlainNode(node, { lineBreak = '\\\n', literal = false } = {}) {
  if (node.type === 'image') {
    return serializeInlineImage(node)
  }
  if (node.type === 'inset_ref') {
    return serializeInsetRef(node)
  }
  if (node.type === 'math_inline') {
    const latex = node.attrs?.latex || ''
    return node.attrs?.display ? '$$' + latex + '$$' : '$' + latex + '$'
  }
  if (node.type === 'hardBreak') {
    // Backslash rather than the two-trailing-spaces spelling: it survives
    // editors, formatters and pre-commit hooks that strip trailing whitespace,
    // and it is visible in a diff. Both spellings read back as a hard break.
    // A heading or a table cell is one line, so there it is `<br/>` — the one
    // tag the reader keeps, as the same hard break.
    return lineBreak
  }
  if (node.type !== 'text') {
    // No silent drops: an inline node we have no markdown form for is
    // still omitted (we can't invent one) but reported loudly, the same
    // contract the block path follows.
    warnUnmappedNode(node)
    return ''
  }
  const marks = node.marks || []
  const keep = literal || marks.some((mark) => mark.type === 'code')
  return serializeTextWithMarks(keep ? node.text : escapeMarkdownText(node.text), marks)
}

/**
 * Wrap text in code-span backticks, picking a delimiter it can survive.
 *
 * A code span holding backticks needs a longer run to delimit it, and one
 * that begins or ends with a backtick needs a padding space (the parser
 * strips exactly one from each end). A single backtick emitted regardless
 * mangles anything documenting markdown itself — `` ` ```math ` `` came back
 * as ` ````math` `, which is a different, broken span.
 *
 * @param {string} text - Code span content
 * @returns {string} The delimited span
 */
function serializeCodeSpan(text) {
  const content = String(text)
  const runs = (content.match(/`+/g) || []).map(run => run.length)

  // The shortest run length not already present, so the delimiter is
  // unambiguous — CommonMark matches on equal-length runs.
  let width = 1
  while (runs.includes(width)) width++
  const fence = '`'.repeat(width)

  // A leading or trailing backtick would fuse with the delimiter.
  const pad = content.startsWith('`') || content.endsWith('`') ? ' ' : ''

  return `${fence}${pad}${content}${pad}${fence}`
}

/**
 * Serialize one text node's own marks, innermost first.
 *
 * Only reached for a lone node — `serializeRuns` handles anything that shares
 * a mark with its neighbours.
 */
function serializeTextWithMarks(text, marks) {
  if (!marks || marks.length === 0) return text
  return marks.reduce((inner, mark) => applyMark(inner, mark), text)
}

/** Inline content without the line breaks, and the spaces after them, that end it. */
function withoutTrailingBreaks(content) {
  let end = content.length
  let cut = end
  while (end > 0) {
    const node = content[end - 1]
    if (node.type === 'text' && !(node.marks || []).length && !node.text.trim()) end--
    else if (node.type === 'hardBreak') cut = --end
    else break
  }
  return content.slice(0, cut)
}
