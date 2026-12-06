import { serializeAttributes } from '../src/attributes.js'

describe('Attribute Serialization', () => {
  test('returns empty string for null/undefined/empty', () => {
    expect(serializeAttributes(null)).toBe('')
    expect(serializeAttributes(undefined)).toBe('')
    expect(serializeAttributes({})).toBe('')
  })

  test('skips null and undefined values', () => {
    expect(serializeAttributes({ role: null, src: undefined })).toBe('')
  })

  test('serializes key=value pairs', () => {
    expect(serializeAttributes({ role: 'hero' })).toBe('{role=hero}')
  })

  test('serializes multiple key=value pairs', () => {
    expect(serializeAttributes({ width: 800, height: 600 })).toBe('{width=800 height=600}')
  })

  test('quotes values with spaces', () => {
    expect(serializeAttributes({ rel: 'noopener noreferrer' })).toBe('{rel="noopener noreferrer"}')
  })

  test('serializes boolean attributes', () => {
    expect(serializeAttributes({ autoplay: true, muted: true })).toBe('{autoplay muted}')
  })

  test('serializes a dotted NAME through the plain boolean branch', () => {
    expect(serializeAttributes({ '.featured': true })).toBe('{.featured}')
  })

  test('serializes several dotted names', () => {
    expect(serializeAttributes({ '.featured': true, '.rounded': true, '.shadow': true })).toBe('{.featured .rounded .shadow}')
  })

  test('serializes id as hash notation', () => {
    expect(serializeAttributes({ id: 'main-logo' })).toBe('{#main-logo}')
  })

  test('serializes mixed attributes', () => {
    const result = serializeAttributes({
      '.featured': true,
      id: 'main-logo',
      width: 800,
      loading: 'lazy',
    })
    expect(result).toBe('{.featured #main-logo width=800 loading=lazy}')
  })

  test('skips specified keys', () => {
    const result = serializeAttributes(
      { src: './image.jpg', alt: 'Photo', role: 'hero' },
      ['src', 'alt']
    )
    expect(result).toBe('{role=hero}')
  })

  test('skips all keys if all are in skipKeys', () => {
    const result = serializeAttributes(
      { src: './image.jpg', alt: 'Photo' },
      ['src', 'alt']
    )
    expect(result).toBe('')
  })

  test('serializes video attributes', () => {
    const result = serializeAttributes({
      role: 'video',
      poster: './poster.jpg',
      autoplay: true,
      muted: true,
      loop: true,
    })
    expect(result).toBe('{role=video poster=./poster.jpg autoplay muted loop}')
  })

  test('serializes boolean with other attributes', () => {
    const result = serializeAttributes({
      role: 'video',
      controls: true,
      muted: true,
    })
    expect(result).toBe('{role=video controls muted}')
  })

  test('serializes download with string value', () => {
    expect(serializeAttributes({ download: 'annual-report.pdf' })).toBe('{download=annual-report.pdf}')
  })

  test('serializes download as boolean', () => {
    expect(serializeAttributes({ download: true })).toBe('{download}')
  })

  test('serializes data attributes', () => {
    const result = serializeAttributes({
      '.info': true,
      'data-tooltip': 'More info',
    })
    expect(result).toBe('{.info data-tooltip="More info"}')
  })
})

describe('a value is written as the reader reads it back', () => {
  // content-reader's unquoted value ends at a space, a comma or a `}`, and one
  // that opens with a quote is read as quoted, so each of those is quoted here.
  it('quotes a value holding a comma, which the reader would cut there', () => {
    expect(serializeAttributes({ series: 'a,b,c' })).toBe('{series="a,b,c"}')
  })

  it('quotes a value holding a brace, or opening with a quote', () => {
    expect(serializeAttributes({ note: 'a}b' })).toBe('{note="a}b"}')
    expect(serializeAttributes({ note: '"a' })).toBe(`{note='"a'}`)
  })

  it('writes a value holding a double quote in single quotes', () => {
    expect(serializeAttributes({ caption: 'the "best" one' })).toBe(`{caption='the "best" one'}`)
  })

  it('writes an empty value as an empty pair, which reads back empty', () => {
    expect(serializeAttributes({ alt: '' })).toBe('{alt=""}')
  })

  it('CONTROL — a value the reader reads whole stays bare, quotes inside it included', () => {
    expect(serializeAttributes({ role: 'hero', width: 1200, note: "it's" })).toBe("{role=hero width=1200 note=it's}")
  })

  it('an inset’s list comes back as written', async () => {
    const { markdownToProseMirror } = await import('@uniweb/content-reader')
    const { proseMirrorToMarkdown } = await import('../src/index.js')
    const doc = markdownToProseMirror('![x](@Chart){series="a,b,c"}')
    expect(markdownToProseMirror(proseMirrorToMarkdown(doc))).toEqual(doc)
  })
})
