/**
 * @fileoverview ProseMirror document to Markdown converter
 *
 * The inverse of @uniweb/content-reader. Serializes ProseMirror JSON
 * documents back to Markdown text.
 */

export { serializeDoc as proseMirrorToMarkdown, unwritableNodes } from './serializer.js'
export { serializeInlineContent } from './marks.js'
export { serializeFrontmatter } from './frontmatter.js'
export { docToPlainText, docSummaryText } from './plain-text.js'
export { setDiagnosticsReporter, resetDiagnostics } from './diagnostics.js'

import { serializeDoc } from './serializer.js'
import { serializeFrontmatter } from './frontmatter.js'

/**
 * Serialize a complete section file (frontmatter + body).
 *
 * A `---` at the top of a file opens its frontmatter, so a body that begins with a divider and has no
 * frontmatter above it gets an empty block, which says the divider is one.
 *
 * @param {Object} params - Frontmatter parameters (type, alignment, etc.)
 * @param {Object} doc - ProseMirror document JSON
 * @returns {string} Complete markdown file content
 */
export function serializeSection(params, doc) {
  const frontmatter = serializeFrontmatter(params)
  const body = serializeDoc(doc)

  if (frontmatter && body) {
    return `${frontmatter}\n\n${body}\n`
  }
  if (frontmatter) {
    return `${frontmatter}\n`
  }
  if (body) {
    return /^---[ \t]*\n/.test(body) ? `---\n---\n\n${body}\n` : `${body}\n`
  }
  return ''
}
