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
  if (!title) return ''
  // The reader decodes a title's references, so a line break is written `&#10;` (one can't hold a
  // blank line, which ends the paragraph), and an `&` that would spell a reference as `&amp;`.
  // ⛔ Until 2026-12-09 a caption of several paragraphs broke the picture into text.
  const written = String(title)
    .replace(/&(?=#[0-9]+;|#[xX][0-9a-fA-F]+;|[A-Za-z][A-Za-z0-9]*;)/g, '&amp;')
    .replace(/[\\"]/g, '\\$&')
    .replace(/\r\n?|\n/g, '&#10;')
  return ` "${written}"`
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
  // A line break or a tab in an address is nothing to a browser, which drops them before reading it,
  // and `<…>` can't hold a line break.
  const text = String(address ?? '').replace(/[\r\n\t]/g, '')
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

  // Space, a tab or a line break at either end is nothing to the reader, which strips it, nor to the
  // page. Written, it was worse than nothing: a paragraph that opened with a tab read back as code.
  return writeTextAngles(serializeRuns(mergeAdjacentText(content.map(withOneBracket)), { lineBreak, literal: false })).replace(
    /^[ \t\n]+|[ \t\n]+$/g,
    '',
  )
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
 * The two characters a text escapes wherever it is: a `<` that would open a tag or an autolink, and
 * an `&` that would spell a character reference. `a < b` and `R&D` stay as they are. ⛔ Until
 * 2026-10-14 a text node held HTML and was written verbatim.
 *
 * @param {string} text
 * @returns {string}
 */
function escapeReferencesAndTags(text) {
  return String(text)
    .replace(/&(?=#[0-9]+;|#[xX][0-9a-fA-F]+;|[A-Za-z][A-Za-z0-9]*;)/g, '\\&')
    .replace(/<(?=[A-Za-z/!?])/g, '\\<')
}

/**
 * A text node's characters as markdown that reads back as them, in a paragraph, a heading, a table
 * cell or a value holding one element's words.
 *
 * A text holds the characters a reader sees, and it may hold any: what the app's editor keeps was
 * typed, never read from markdown. So each character the reader would take as markup is escaped
 * where it would: a `*`, `~` or `_` that could open or close emphasis (not one between spaces, as in
 * `2 * 3`, nor a `_` inside a word); a backtick; a `[` that would open a link, a span, a citation or
 * a reference; a `$` that would open math; a backslash before punctuation, which would escape it;
 * and, outside a link, an address or an email the reader would link (`https\://`, `www\.`,
 * `name\@host.org`). A line break inside the text stays one in a paragraph, which keeps an author's
 * wrapped lines, without the spaces around it (two before it would read as a hard break, as would a
 * backslash, which is escaped there); the paragraph escapes what the line after it begins with
 * (`escapeLineStarts`). In a heading or a table cell, one line each, it is a space, as the reader and
 * the page read it. A character at either end of the text is escaped as if its neighbour there were
 * markup, since it may be: the delimiter of a mark around the text.
 * ⛔ Until 2026-12-09 only `<` and `&` were escaped, on the reasoning that a `*` in a text came from
 * a file where it was never emphasis. Text from the app's editor broke it: `*Note…` in bold
 * italics was written `****Note…***`, and every plain email read back as a link.
 *
 * @param {string} text
 * @param {{ inLink?: boolean, oneLine?: boolean }} [context] - whether the text is a link's or a
 *   button's label, where the reader links nothing, and whether it is written on one line
 * @returns {string}
 */
function escapeMarkdownText(text, { inLink = false, oneLine = false } = {}) {
  const s = String(text)
    .replace(/\u0000/g, '\uFFFD')
    .replace(/[ \t]*(?:\r\n?|\n)[ \t]*/g, oneLine ? ' ' : '\n')
  let out = ''
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]
    const before = s[i - 1]
    const after = s[i + 1]
    const spaced = isSpace(before) && isSpace(after)
    let escape = false
    if (ch === '\\') escape = after === undefined || after === '\n' || ASCII_PUNCTUATION.test(after)
    else if (ch === '`') escape = true
    else if (ch === '*' || ch === '~') escape = !spaced
    else if (ch === '_') escape = !spaced && !(isWordCharacter(before) && isWordCharacter(after))
    else if (ch === '[') escape = opensBracket(s.slice(i))
    else if (ch === '$') escape = opensMath(s.slice(i))
    else if (!inLink && ch === ':') escape = /(?:https?|ftp)$/i.test(s.slice(0, i)) && s.startsWith('//', i + 1)
    else if (!inLink && ch === '.') escape = /www$/i.test(s.slice(0, i))
    else if (!inLink && ch === '@') escape = /[A-Za-z0-9._+-]$/.test(s.slice(0, i)) && EMAIL_DOMAIN.test(s.slice(i + 1))
    out += ch === '<' ? TEXT_LT : escape ? `\\${ch}` : ch
  }
  return out.replace(/&(?=#[0-9]+;|#[xX][0-9a-fA-F]+;|[A-Za-z][A-Za-z0-9]*;)/g, '\\&')
}

/**
 * A text's `<`, until the line it is on is written: whether it can be written as it is depends on
 * what follows it there (`writeTextAngles`). A NUL, which a text never keeps (it reads as U+FFFD).
 */
const TEXT_LT = '\u0000'

/**
 * A text's `<` as the reader reads it back. marked takes every `<…>` stretch for a tag and reads no
 * emphasis inside it, so `click the <**Select**>` kept its asterisks. Where the next angle bracket
 * after a text's `<` is a `>` and a `*` or `_` stands between, the `<` is written `&lt;`, which opens
 * no stretch. Elsewhere it is `\<` before what would open a tag or an autolink, and `<` otherwise.
 */
function writeTextAngles(markdown) {
  return markdown.replace(/\u0000/g, (_, at) => {
    const rest = markdown.slice(at + 1)
    const end = rest.search(/[<>\u0000]/)
    if (end !== -1 && rest[end] === '>' && /[*_]/.test(rest.slice(0, end))) return '&lt;'
    return /^[A-Za-z/!?]/.test(rest) ? '\\<' : '<'
  })
}

const ASCII_PUNCTUATION = /[!-/:-@[-`{-~]/
const EMAIL_DOMAIN = /^[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]*[a-zA-Z0-9])+/

/** Whitespace; an end of the text is not, since a mark's delimiter may stand there. */
const isSpace = (ch) => typeof ch === 'string' && /^\s$/.test(ch)
const isWordCharacter = (ch) => typeof ch === 'string' && /^[\p{L}\p{N}]$/u.test(ch)

/**
 * Whether a `[` opens what the reader reads from one: a citation `[@key]`, a reference `[#id]`, or a
 * bracket closed by a `]` that a `(` or a `{` follows (a link, an image's alt, a span). A bracket the
 * text doesn't close may close in the next node, so it is escaped too.
 */
function opensBracket(rest) {
  if (/^\[[@#]/.test(rest)) return true
  const closed = /^\[(?:[^\]\\]|\\.)*\]/.exec(rest)
  return !closed || /^[({]/.test(rest.slice(closed[0].length))
}

/** Whether a `$` opens math as the reader reads it: `$x$`, closed before anything but a digit, or `$$…$$`. */
function opensMath(rest) {
  if (rest.startsWith('$$')) return rest.indexOf('$$', 2) !== -1
  return /^\$(?!\s)[^$]+?(?<!\s)\$(?!\d)/.test(rest)
}

/**
 * Escape text that is plain where it is read — a table's caption — so the
 * reader's inline pass reads back these characters and no markup.
 *
 * Every character an inline lexer would take as markup is escaped, wherever it
 * is: `\` itself, emphasis and strikethrough (`*`, `~`, `_` outside a word),
 * code (`` ` ``), a link, a span or an image (`[`), and math (`$`). The reader
 * decodes each `\x` back to `x`. A text node's escaping (above) is the same
 * idea, applied only where the reader would read markup.
 *
 * @param {string} text
 * @returns {string}
 */
export function escapePlainText(text) {
  return escapeReferencesAndTags(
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
 * The algorithm is one rule applied recursively: take the mark the first node
 * opens with (its OUTERMOST, unless bold, italic or strikethrough inside it goes
 * on further: `markToOpen`), absorb every following node that shares it, strip
 * that one mark from the group, recurse, then wrap the result once.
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
  // What stands outside a run: a plain text's character; a delimiter (punctuation) for anything
  // else, or for nothing inside another mark; a line's edge (a space) for nothing at the top.
  const outside = (n, end) =>
    n === undefined
      ? context.nested ? '*' : ' '
      : n.type === 'text' && !(n.marks || []).length ? (end ? n.text.slice(-1) : n.text[0]) : '*'
  const plainEnd = (n, end) => (n?.type === 'text' && !(n.marks || []).length ? (end ? n.text.slice(-1) : n.text[0]) : null)

  const runs = runsOf(nodes)
  for (const run of runs) {
    // Bold, italic or strikethrough that covers exactly one link, with no space on a side, goes
    // inside the link's label, where its delimiters have clean edges: `[*Jane Doe*](/p).` reads
    // as written, where marked reads `**… *[Jane Doe](/p)*. …**` as no bold at all (its rule of
    // three, applied to the outer `**`), and `*[x](/p)*y` as no italic.
    run.intoLink =
      DELIMITED.has(run.mark?.type) &&
      soleLink(run.group, nodes[run.from - 1], nodes[run.to]) !== null &&
      !(isSpace(outside(nodes[run.from - 1], true)) && isSpace(outside(nodes[run.to], false)))
  }

  // Two runs written with asterisks that touch, bold beside italic, are one delimiter run to the
  // reader, which takes its edges from the text on either side of it. Between two letters it reads
  // as written (`**a***b*`), but `**Note:***see*` is no bold, since a `**` that closes after
  // punctuation must have a space or punctuation after it, and a mark nested at the seam adds
  // asterisks the run can't share out. So an italic run that touches one there is written with
  // underscores, which don't join asterisks, where no letter or digit stands outside it
  // (`**Note:**_see_`): `_` can't open or close inside a word.
  const starred = (run) => (run?.mark?.type === 'bold' || run?.mark?.type === 'italic') && !run.intoLink && !run.underscore
  const touching = (a, b) => starred(a) && starred(b) && !isSpace(lastCharacter(a.group)) && !isSpace(firstCharacter(b.group))
  const plainLetter = (node, end) =>
    node?.type === 'text' && !(node.marks || []).length && isWordCharacter(end ? node.text.slice(-1) : node.text[0])
  const clashing = (a, b) => touching(a, b) && !(plainLetter(a.group[a.group.length - 1], true) && plainLetter(b.group[0], false))
  runs.forEach((run, k) => {
    if (run.mark?.type !== 'italic' || run.intoLink) return
    const left = clashing(runs[k - 1], run)
    const right = clashing(run, runs[k + 1])
    if (!left && !right) return
    const before = left || isSpace(firstCharacter(run.group)) ? '*' : outside(nodes[run.from - 1], true)
    const after = right || isSpace(lastCharacter(run.group)) ? '*' : outside(nodes[run.to], false)
    run.underscore = !isWordCharacter(before) && !isWordCharacter(after)
  })

  const out = []
  runs.forEach((run, k) => {
    const { mark, group, from, to } = run
    if (!mark) {
      out.push(serializePlainNode(nodes[from], context))
    } else if (run.intoLink) {
      const swapped = group.map((n) => ({ ...n, marks: [...n.marks.slice(0, -1), mark, n.marks[n.marks.length - 1]] }))
      out.push(serializeRuns(swapped, context))
    } else if (DELIMITED.has(mark.type)) {
      // Where asterisks still touch, the edges the reader weighs are the other run's text, and where
      // that is a letter against punctuation, the punctuation goes outside (`edgesOf`).
      const { lead, inside, trail } = edgesOf(group, {
        before: touching(runs[k - 1], run) ? lastCharacter(runs[k - 1].group) : plainEnd(nodes[from - 1], true),
        after: touching(run, runs[k + 1]) ? firstCharacter(runs[k + 1].group) : plainEnd(nodes[to], false),
        flanking: mark.type !== 'strike',
      })
      const inner = serializeRuns(inside, { ...context, nested: true })
      out.push(lead + (!inner ? '' : run.underscore ? `_${inner}_` : applyMark(inner, mark)) + trail)
    } else {
      // A code span is literal: what it wraps is written as the characters it is. A link's label
      // links nothing more, so an address in it is written as it is.
      const inner = serializeRuns(
        group,
        mark.type === 'code'
          ? { ...context, literal: true, nested: true }
          : mark.type === 'link' || mark.type === 'button'
            ? { ...context, inLink: true, nested: true }
            : { ...context, nested: true },
      )
      out.push(applyMark(inner, mark))
    }
  })
  return out.join('')
}

/**
 * The runs nodes are written in: a node with no mark to open, alone, or the nodes one mark wraps
 * (`group`, without that mark), from `from` up to `to`.
 */
function runsOf(nodes) {
  const runs = []
  let i = 0
  while (i < nodes.length) {
    const mark = nodes[i].type === 'text' ? markToOpen(nodes, i) : null
    if (!mark) {
      runs.push({ mark: null, from: i, to: i + 1, group: [nodes[i]] })
      i++
      continue
    }
    const group = []
    let j = i
    while (j < nodes.length && nodes[j].type === 'text' && outsideAt(nodes[j], mark) !== -1) {
      group.push(withoutMarkAt(nodes[j], outsideAt(nodes[j], mark)))
      j++
    }
    runs.push({ mark, from: i, to: j, group })
    i = j
  }
  return runs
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
 *
 * For bold and italic (`flanking`), CommonMark asks more: a `**` that closes after punctuation must be
 * followed by a space or punctuation, and one that opens before punctuation must follow one. So
 * `**A. Speaker, “**Power` is no bold at all, its asterisks on the page. Where a letter or a digit
 * stands outside such an edge, the edge's punctuation and spaces are written outside the mark:
 * `**A. Speaker,** “Power`. The quote mark loses the bold, the one thing markdown can't say there.
 */
function edgesOf(group, { before = null, after = null, flanking = false } = {}) {
  const inside = [...group]
  let lead = peelStart(inside, /^\s+/)
  let trail = peelEnd(inside, /\s+$/)
  // The punctuation, then the spaces it stood after: the mark then ends on a letter, or before a space.
  if (flanking && !trail && isWordCharacter(after) && PUNCTUATION.test(lastCharacter(inside))) {
    trail = peelEnd(inside, /[\p{P}\p{S}]+$/u)
    trail = peelEnd(inside, /\s+$/) + trail
  }
  if (flanking && !lead && isWordCharacter(before) && PUNCTUATION.test(firstCharacter(inside))) {
    lead = peelStart(inside, /^[\p{P}\p{S}]+/u)
    lead += peelStart(inside, /^\s+/)
  }
  return { lead, inside, trail }
}

const PUNCTUATION = /[\p{P}\p{S}]/u

/** A text the edges can be taken from: plain to the mark, never a code span's. */
const peelable = (node) => node?.type === 'text' && !(node.marks || []).some((m) => m.type === 'code')

const firstCharacter = (nodes) => (peelable(nodes[0]) ? nodes[0].text[0] : undefined) ?? ''
const lastCharacter = (nodes) => (peelable(nodes[nodes.length - 1]) ? nodes[nodes.length - 1].text.slice(-1) : '')

/** Takes what `pattern` matches at the start of the nodes' text, across nodes, and returns it. */
function peelStart(nodes, pattern) {
  let taken = ''
  while (peelable(nodes[0])) {
    const match = pattern.exec(nodes[0].text)?.[0]
    if (!match) break
    taken += match
    const rest = nodes[0].text.slice(match.length)
    if (rest) {
      nodes[0] = { ...nodes[0], text: rest }
      break
    }
    nodes.shift()
  }
  return taken
}

/** Takes what `pattern` matches at the end of the nodes' text, across nodes, and returns it. */
function peelEnd(nodes, pattern) {
  let taken = ''
  while (peelable(nodes[nodes.length - 1])) {
    const last = nodes[nodes.length - 1]
    const match = pattern.exec(last.text)?.[0]
    if (!match) break
    taken = match + taken
    const rest = last.text.slice(0, -match.length)
    if (rest) {
      nodes[nodes.length - 1] = { ...last, text: rest }
      break
    }
    nodes.pop()
  }
  return taken
}

/**
 * The link or button a run's nodes all have outermost, when it covers exactly them: none of the nodes
 * beside the run has it.
 */
function soleLink(group, before, after) {
  const first = outermostMark(group[0])
  if (!first || (first.type !== 'link' && first.type !== 'button')) return null
  if (!group.every((n) => marksEqual(outermostMark(n) || {}, first))) return null
  const has = (n) => n?.type === 'text' && (n.marks || []).some((m) => marksEqual(m, first))
  return has(before) || has(after) ? null : first
}

/**
 * The mark a run of nodes opens with at `i`: the outermost one, as the author wrapped it, unless bold,
 * italic or strikethrough inside it goes on further, across nodes that the outermost one doesn't. Those
 * three can be opened in either order, so the one that continues is written outside, and the run stays
 * one: a bold sentence with an italic word, as an editor keeps it (`[bold]`, `[bold, italic]`,
 * `[bold]`), is `**a *b* c**`. ⛔ Until 2026-12-09 it was three runs, and where no space parted them
 * their asterisks ran together, `**a*****b*****c**`, read as none.
 */
function markToOpen(nodes, i) {
  const own = outermostMark(nodes[i])
  if (!own) return null
  let best = own
  let longest = runOf(nodes, i, own)
  for (const mark of nodes[i].marks) {
    if (mark === own || outsideAt(nodes[i], mark) === -1) continue
    const run = runOf(nodes, i, mark)
    if (run > longest) {
      best = mark
      longest = run
    }
  }
  return best
}

/** How many text nodes from `i` on can be written inside `mark`. */
function runOf(nodes, i, mark) {
  let j = i
  while (j < nodes.length && nodes[j].type === 'text' && outsideAt(nodes[j], mark) !== -1) j++
  return j - i
}

/**
 * Where `mark` is in a node's marks if it can be written outside the others: it is the outermost, or
 * every mark listed outside it nests either way with it. -1 otherwise.
 *
 * ⛔ Until 2026-12-09 a link could be written only where it was listed outermost, so a document that
 * lists a node's marks as a set, in its schema's order (the app's editor, a converter), wrote a
 * linked title with an italic word in it (`[link]`, `[link, italic]`, `[link]`) as three links:
 * `[a (](u)*[b](u)*[)](u)`.
 */
function outsideAt(node, mark) {
  const marks = node.marks || []
  const at = marks.findIndex((m) => marksEqual(m, mark))
  if (at === -1) return -1
  if (at === marks.length - 1) return at
  return marks.slice(at + 1).every((m) => nestsEitherWay(mark, m)) ? at : -1
}

/** The marks written as a bracket around their text: `[a](u)`, a button the same way. */
const BRACKETED = new Set(['link', 'button'])

/**
 * Two marks markdown writes nested either way, and reads back as the same marks: bold, italic and
 * strikethrough among themselves (`**a *b***`, `*a **b***`), and around or inside a link or a button
 * (`*[a](u)*`, `[*a*](u)`). A link inside a link is no link.
 */
function nestsEitherWay(a, b) {
  const nests = (m) => DELIMITED.has(m.type) || BRACKETED.has(m.type)
  return nests(a) && nests(b) && !(BRACKETED.has(a.type) && BRACKETED.has(b.type))
}

function withoutMarkAt(node, at) {
  return { ...node, marks: node.marks.filter((_, k) => k !== at) }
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
function serializePlainNode(node, { lineBreak = '\\\n', literal = false, inLink = false } = {}) {
  if (node.type === 'image') {
    return serializeInlineImage(node)
  }
  if (node.type === 'inset_ref') {
    return serializeInsetRef(node)
  }
  if (node.type === 'math_inline') {
    // A line break in a formula is a space to the reader, and written as one it could end a heading.
    const latex = String(node.attrs?.latex || '').replace(/\s*(?:\r\n?|\n)\s*/g, ' ')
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
  // A code span's line break is a space to the reader too, and one written as a line break would end
  // a heading or a table row.
  const text = keep
    ? String(node.text).replace(/\r\n?|\n/g, ' ')
    : escapeMarkdownText(node.text, { inLink, oneLine: lineBreak !== '\\\n' })
  return serializeTextWithMarks(text, marks)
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
