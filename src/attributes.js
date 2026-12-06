/**
 * @fileoverview Serialize attributes to curly brace syntax
 *
 * Inverse of content-reader's attributes.js.
 * Produces syntax like: {role=hero width=1200 #id autoplay}
 *
 * There is no CSS-class form. A `class` attribute serializes as an ordinary
 * `class=value` pair, and a name that starts with a dot (`{".featured": true}`)
 * serializes through the plain boolean branch as `{.featured}` — the dot is
 * part of the name. Both directions need no special case, which is why this
 * file no longer has one.
 */

/**
 * Serialize an attributes object to curly brace syntax.
 *
 * @param {Object} attrs - Attributes object
 * @param {string[]} [skipKeys=[]] - Keys to skip (already encoded elsewhere)
 * @returns {string} Serialized attributes string (e.g., "{role=hero width=1200}") or empty string
 */
export function serializeAttributes(attrs, skipKeys = []) {
  if (!attrs || typeof attrs !== 'object') return ''

  const parts = []
  const skipSet = new Set(skipKeys)

  for (const [key, value] of Object.entries(attrs)) {
    if (skipSet.has(key)) continue
    if (value === null || value === undefined) continue

    if (key === 'id') {
      parts.push(`#${value}`)
    } else if (value === true) {
      // Boolean attribute
      parts.push(key)
    } else {
      const text = String(value)
      parts.push(`${key}=${BARE.test(text) ? text : quoted(text)}`)
    }
  }

  if (parts.length === 0) return ''
  return `{${parts.join(' ')}}`
}

/**
 * A value the reader reads back whole without quotes: its unquoted value ends at
 * a space, a comma or a `}`, and one that opens with a quote is read as quoted.
 * ⛔ Until 2026-12-06 only a space made a value quoted, so `{series="a,b,c"}`
 * was written `{series=a,b,c}` and read back as `series=a` and two flags.
 */
const BARE = /^(?!["'])[^\s,}]+$/

/**
 * A value in the quotes the reader reads it back from: double quotes, or single
 * where it holds a double quote and no single one. The reader has no escape, so
 * a value holding both kinds can't be written whole.
 *
 * @param {string} text
 * @returns {string}
 */
export function quoted(text) {
  const quote = text.includes('"') && !text.includes("'") ? "'" : '"'
  return `${quote}${text}${quote}`
}
