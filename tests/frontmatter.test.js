import { serializeFrontmatter } from '../src/frontmatter.js'
import { serializeSection } from '../src/index.js'

describe('Frontmatter Serialization', () => {
  test('returns empty string for null/undefined/empty', () => {
    expect(serializeFrontmatter(null)).toBe('')
    expect(serializeFrontmatter(undefined)).toBe('')
    expect(serializeFrontmatter({})).toBe('')
  })

  test('serializes simple params', () => {
    const result = serializeFrontmatter({ type: 'Hero' })
    expect(result).toBe('---\ntype: Hero\n---')
  })

  test('serializes multiple params', () => {
    const result = serializeFrontmatter({
      type: 'Hero',
      alignment: 'center',
    })
    expect(result).toBe('---\ntype: Hero\nalignment: center\n---')
  })

  test('skips null and undefined values', () => {
    const result = serializeFrontmatter({
      type: 'Hero',
      background: null,
      variant: undefined,
      alignment: 'center',
    })
    expect(result).toBe('---\ntype: Hero\nalignment: center\n---')
  })

  test('returns empty string when all values are null', () => {
    expect(serializeFrontmatter({ a: null, b: undefined })).toBe('')
  })

  test('serializes nested objects', () => {
    const result = serializeFrontmatter({
      type: 'Section',
      params: { width: 1200, layout: 'grid' },
    })
    expect(result).toContain('type: Section')
    expect(result).toContain('params:')
    expect(result).toContain('width: 1200')
    expect(result).toContain('layout: grid')
    expect(result).toMatch(/^---\n/)
    expect(result).toMatch(/\n---$/)
  })

  test('serializes boolean values', () => {
    const result = serializeFrontmatter({ hidden: true })
    expect(result).toBe('---\nhidden: true\n---')
  })

  test('serializes numeric values', () => {
    const result = serializeFrontmatter({ order: 3 })
    expect(result).toBe('---\norder: 3\n---')
  })

  test('serializes arrays', () => {
    const result = serializeFrontmatter({
      type: 'Page',
      tags: ['featured', 'news'],
    })
    expect(result).toContain('tags:')
    expect(result).toContain('- featured')
    expect(result).toContain('- news')
  })
})

describe('serializeSection — a body that opens with a divider', () => {
  const words = (text) => ({ type: 'paragraph', content: [{ type: 'text', text }] })
  const cards = { type: 'doc', content: [{ type: 'divider', attrs: {} }, words('One'), { type: 'divider', attrs: {} }, words('Two')] }

  // ⛔ A `---` at the top of a file opens its frontmatter, so the first card was read as settings (2026-12-19).
  test('with no settings, an empty block above it says the `---` is a divider', () => {
    expect(serializeSection({}, cards)).toBe('---\n---\n\n---\n\nOne\n\n---\n\nTwo\n')
  })

  test('with settings, they are the block', () => {
    expect(serializeSection({ type: 'Cards' }, cards)).toBe('---\ntype: Cards\n---\n\n---\n\nOne\n\n---\n\nTwo\n')
  })

  test('any other body starts the file', () => {
    expect(serializeSection({}, { type: 'doc', content: [words('One')] })).toBe('One\n')
  })
})
