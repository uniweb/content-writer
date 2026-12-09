/**
 * Round-trip tests: markdown → content-reader → content-writer → content-reader
 *
 * Verifies that ProseMirror documents survive the round trip without
 * information loss. Output markdown may differ in formatting (whitespace,
 * attribute order) but must parse to the same ProseMirror structure.
 */

import { markdownToProseMirror } from '@uniweb/content-reader'
import { proseMirrorToMarkdown } from '../src/index.js'

/**
 * Test that markdown survives a round trip through reader → writer → reader.
 * Compares ProseMirror documents, not markdown strings.
 */
function testRoundTrip(markdown, description) {
  test(description || markdown.trim().slice(0, 60), () => {
    const parsed = markdownToProseMirror(markdown)
    const serialized = proseMirrorToMarkdown(parsed)
    const reparsed = markdownToProseMirror(serialized)
    expect(reparsed).toEqual(parsed)
  })
}

describe('Round-trip: Basic Formatting', () => {
  testRoundTrip('Hello world', 'plain text')

  testRoundTrip(
    `text with 'single', "double", & specials`,
    'special characters'
  )

  testRoundTrip(
    'Some **bold** and *italic* text',
    'bold and italic'
  )

  testRoundTrip(
    '***bold italic both***',
    'triple bold italic'
  )

  testRoundTrip(
    '# Main Title\n\n## Subtitle',
    'headings'
  )

  testRoundTrip(
    'Text\n\n---\n\nMore text',
    'dividers'
  )
})

describe('Round-trip: Links', () => {
  testRoundTrip(
    '[Link text](https://example.com "Title")',
    'link with title'
  )

  testRoundTrip(
    String.raw`[The plate](/plate.svg "The observatory's \"regulator\""){download}`,
    'link with quotes in its title, and an attribute'
  )

  testRoundTrip(
    '[Link](https://example.com)',
    'link without title'
  )

  testRoundTrip(
    '[External Link](https://example.com){target=_blank rel="noopener noreferrer"}',
    'link with attributes'
  )

  testRoundTrip(
    '[Download PDF](./document.pdf){download}',
    'download link (boolean)'
  )

  testRoundTrip(
    '[Get Report](./data.pdf){download="annual-report.pdf"}',
    'download link with filename'
  )
})

describe('Round-trip: Buttons', () => {
  testRoundTrip(
    '[Button Text](button:https://example.com)',
    'basic button'
  )

  // Note: .button class syntax round-trips to button: prefix (both are equivalent)
  test('button with variant and size', () => {
    // .button class → button: prefix is expected normalization
    const markdown = '[Get Started](https://example.com){.button variant=secondary size=lg}'
    const parsed = markdownToProseMirror(markdown)
    const serialized = proseMirrorToMarkdown(parsed)
    const reparsed = markdownToProseMirror(serialized)
    expect(reparsed).toEqual(parsed)
  })

  test('button with icon', () => {
    const markdown = '[Learn More](https://example.com){.button icon=arrow-right}'
    const parsed = markdownToProseMirror(markdown)
    const serialized = proseMirrorToMarkdown(parsed)
    const reparsed = markdownToProseMirror(serialized)
    expect(reparsed).toEqual(parsed)
  })
})

describe('Round-trip: Images', () => {
  testRoundTrip(
    '![Alt Text](path/to/image.svg)',
    'basic image'
  )

  testRoundTrip(
    '![Alt Text](https://test.com)',
    'image with URL'
  )

  testRoundTrip(
    '![Hero Image](./hero.jpg){role=hero}',
    'image with role'
  )

  testRoundTrip(
    '![Photo](./photo.jpg "A beautiful photo"){width=800 height=600 loading=lazy}',
    'image with caption and attributes'
  )

  // A caption holding either quote, or a backslash, comes back as it was: the writer escapes its
  // `"` and `\`, and the reader takes a title in any of CommonMark's spellings.
  testRoundTrip(
    `![Plate](./plate.svg "The observatory's clock"){author="Drawn for the book"}`,
    'caption with an apostrophe, and a credit'
  )

  testRoundTrip(
    `![Plate](./plate.svg 'The "regulator", 1874'){author="Drawn for the book"}`,
    'caption with double quotes'
  )

  testRoundTrip(
    String.raw`![Plate](./plate.svg "C:\plates\one \"two\"")`,
    'caption with backslashes'
  )

  testRoundTrip(
    '![Logo](./logo.svg){.featured #main-logo}',
    'image with class and id'
  )

  testRoundTrip(
    '![Gallery](./photo.jpg){.featured .rounded .shadow}',
    'image with multiple classes'
  )

  testRoundTrip(
    '![Background](./bg.jpg){fit=cover position=center}',
    'image with fit and position'
  )
})

describe('Round-trip: Video and PDF', () => {
  testRoundTrip(
    '![Intro Video](./intro.mp4){role=video poster=./poster.jpg autoplay muted loop}',
    'video with attributes'
  )

  testRoundTrip(
    '![Demo Video](./demo.mp4){role=video controls muted}',
    'video with controls'
  )

  testRoundTrip(
    '![User Guide](./guide.pdf){role=pdf preview=./guide-preview.jpg}',
    'PDF with preview'
  )
})

describe('Round-trip: Icons', () => {
  testRoundTrip(
    '![](lu-home)',
    'icon dash format'
  )

  testRoundTrip(
    '![](lu-home) [Sports](/sports)',
    'icon with adjacent link'
  )

  test('icon colon format normalizes to dash format', () => {
    // lu:home → lu-home is expected normalization
    const markdown = '![](lu:home)'
    const parsed = markdownToProseMirror(markdown)
    const serialized = proseMirrorToMarkdown(parsed)
    expect(serialized).toBe('![](lu-home)')
    const reparsed = markdownToProseMirror(serialized)
    expect(reparsed).toEqual(parsed)
  })
})

describe('Round-trip: Spans', () => {
  testRoundTrip(
    'This is [highlighted text]{.highlight} in a sentence.',
    'span with class'
  )

  testRoundTrip(
    '[important note]{.callout .bold}',
    'span with multiple classes'
  )

  testRoundTrip(
    '[key term]{.highlight #glossary-term}',
    'span with id and class'
  )

  testRoundTrip(
    '[tooltip text]{.info data-tooltip="More info"}',
    'span with custom attributes'
  )

  testRoundTrip(
    '[first]{.highlight} normal [second]{.muted}',
    'multiple spans'
  )

  testRoundTrip(
    '[Link](https://example.com) and [span]{.highlight}',
    'link and span in same paragraph'
  )
})

describe('Round-trip: Component References', () => {
  testRoundTrip(
    '![](@Hero)',
    'bare component ref'
  )

  testRoundTrip(
    '![Architecture diagram](@NetworkDiagram){variant=compact size=lg}',
    'component ref with alt and params'
  )

  testRoundTrip(
    '![](@Widget)\n\n![](@Chart)',
    'multiple component refs'
  )
})

describe('Round-trip: Inline insets, cites, and refs', () => {
  testRoundTrip(
    'Text with [@darwin1859] citation.',
    'inline cite shorthand'
  )

  testRoundTrip(
    'Multi [@a;@b]{page=42} cite.',
    'multi-cite with locator'
  )

  testRoundTrip(
    'See [#fig1] here.',
    'inline cross-reference shorthand'
  )

  testRoundTrip(
    'See [#a;#b]{class=compact} together.',
    'multi-ref with attrs'
  )

  testRoundTrip(
    'Inline [the label](@Tooltip){variant=compact} here.',
    'inline textual inset with label and params'
  )

  testRoundTrip(
    'Visual ![alt text](@Badge){size=sm} mid prose.',
    'inline visual inset mid-paragraph'
  )

  testRoundTrip(
    'Keyed visual ![@darwin](@Cite) mid prose.',
    'inline keyed visual inset'
  )

  // A keyed Cite/Ref written in the explicit link form normalizes to the
  // sigil shorthand — both parse to the same node.
  test('keyed cite in link form normalizes to shorthand', () => {
    const markdown = 'Keyed [@darwin](@Cite){page=10} ref.'
    const parsed = markdownToProseMirror(markdown)
    const serialized = proseMirrorToMarkdown(parsed)
    expect(serialized).toBe('Keyed [@darwin]{page=10} ref.')
    const reparsed = markdownToProseMirror(serialized)
    expect(reparsed).toEqual(parsed)
  })

  testRoundTrip(
    'A [@key] cite and an [#id] ref in one paragraph.',
    'cite and ref in the same paragraph'
  )
})

describe('Round-trip: Code', () => {
  testRoundTrip(
    '```javascript\nconst x = 1;\nconsole.log(\'x:\', x);\n```',
    'fenced code block'
  )

  testRoundTrip(
    '```\nline 1\n\nline 2\n```',
    'code block without language'
  )

  testRoundTrip(
    'Use the `console.log(\'test\')` function.',
    'inline code'
  )

  testRoundTrip(
    '```json:nav-links\n[{"label": "Home"}]\n```',
    'tagged data block'
  )
})

describe('Round-trip: Lists', () => {
  testRoundTrip(
    '- First item\n- Second item\n- Third item',
    'bullet list'
  )

  testRoundTrip(
    '1. First item\n2. Second item\n3. Third item',
    'ordered list'
  )

  testRoundTrip(
    '- First item\n  - Nested item 1\n  - Nested item 2\n- Second item\n  1. Nested ordered 1\n  2. Nested ordered 2',
    'nested lists'
  )

  testRoundTrip(
    '- Item with **bold** text\n- Item with *italic* text\n- Item with [link](https://example.com)',
    'list items with formatted text'
  )
})

describe('Round-trip: Tables', () => {
  testRoundTrip(
    '| Column 1 | Column 2 |\n|----------|----------|\n| Cell 1   | Cell 2   |\n| Cell 3   | Cell 4   |',
    'basic table'
  )

  testRoundTrip(
    '| Left | Center | Right |\n|:-----|:------:|------:|\n| 1    |   2    |     3 |',
    'table with alignments'
  )

  testRoundTrip(
    '| Style | Example |\n|-------|--------|\n| Bold | **text** |\n| Link | [link](https://example.com) |',
    'table with formatted content'
  )
})

describe('Round-trip: Mixed Content', () => {
  testRoundTrip(
    '# Title\n\nSome text with **bold** and *italic*.\n\n---\n\n![Image](./photo.jpg)\n\nMore text.',
    'mixed content document'
  )

  test('paragraph with extracted image', () => {
    // "Text ![img](src) more" → reader extracts image to block level
    // Writer must handle the extracted structure correctly
    const markdown = 'Some text before\n\n![Widget](./widget.png)\n\nand after'
    const parsed = markdownToProseMirror(markdown)
    const serialized = proseMirrorToMarkdown(parsed)
    const reparsed = markdownToProseMirror(serialized)
    expect(reparsed).toEqual(parsed)
  })
})

describe('Round-trip: Hard breaks', () => {
  // A hard break used to become a "\n" text node, which re-parsed as a SOFT
  // break — so the break was silently downgraded on every round trip. It is a
  // `hardBreak` node now, and both markdown spellings converge on the
  // backslash form.
  testRoundTrip('line one\\\nline two', 'backslash hard break')
  testRoundTrip('a\\\nb\\\nc', 'consecutive hard breaks')
  testRoundTrip('**bold**\\\nplain', 'hard break after a mark')

  test('two-space spelling normalizes to backslash and keeps the break', () => {
    const parsed = markdownToProseMirror('line one  \nline two')
    expect(parsed.content[0].content).toEqual([
      { type: 'text', text: 'line one' },
      { type: 'hardBreak' },
      { type: 'text', text: 'line two' }
    ])
    // One-time source normalization; the break itself survives.
    const serialized = proseMirrorToMarkdown(parsed).trim()
    expect(serialized).toBe('line one\\\nline two')
    expect(markdownToProseMirror(serialized)).toEqual(parsed)
  })

  test('a soft break stays soft — it is a space, not a break', () => {
    const parsed = markdownToProseMirror('wrapped\nparagraph')
    expect(parsed.content[0].content).toEqual([
      { type: 'text', text: 'wrapped paragraph' }
    ])
    expect(proseMirrorToMarkdown(parsed).trim()).toBe('wrapped paragraph')
  })

  test('a newline a stored document still holds is written back as one', () => {
    // A document read before 2026-10-16 kept a soft break as "\n" in its text.
    // It reads back as the same space, so writing the newline keeps the file.
    const stored = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'wrapped\nparagraph' }] }] }
    const written = proseMirrorToMarkdown(stored).trim()
    expect(written).toBe('wrapped\nparagraph')
    expect(markdownToProseMirror(written)).toEqual(markdownToProseMirror('wrapped paragraph'))
  })
})

describe('Round-trip: Concept blocks', () => {
  testRoundTrip(
    '```md:faq\n# A question\nAn answer.\n\n# Another\nAlso answered.\n```',
    'concept block with two pairs'
  )

  testRoundTrip(
    '```md:warning\nBack up your database **first**.\n\n- Not reversible\n```',
    'headingless concept block (a callout)'
  )

  testRoundTrip(
    '```md:faq\n# Q\nAn answer with **bold** and a [link](/x).\n```',
    'concept block whose body carries marks and links'
  )

  test('the BODY survives, not just the fence line', () => {
    // A missing NODE_SERIALIZERS entry omits the whole node, so a test that
    // only checks the fence and tag came back would pass on an empty block —
    // and on a serializer that mangles the prose while the first line looks
    // right. Assert the content.
    const md = '```md:faq\n# What plans do you have?\nWe have three.\n```'
    const out = proseMirrorToMarkdown(markdownToProseMirror(md))

    expect(out).toContain('md:faq')
    expect(out).toContain('# What plans do you have?')
    expect(out).toContain('We have three.')
  })

  test('serialization is a FIXED POINT, which is the bar — not byte equality', () => {
    // pass1 may differ from the author's original: the serializer normalizes
    // spacing, so `# Q` immediately followed by its answer comes back with a
    // blank line between them. Nothing is lost. Asserting byte-equality
    // against the original would fail on content that is behaving correctly,
    // and someone would "fix" the serializer to make it pass.
    const original = '```md:faq\n# Q1\nA1\n# Q2\nA2\n```'
    const pass1 = proseMirrorToMarkdown(markdownToProseMirror(original))
    const pass2 = proseMirrorToMarkdown(markdownToProseMirror(pass1))

    // Guard the guard: a fixed point on NOTHING is trivially true. Verified by
    // canary — unregister the serializer and every other test in this block
    // fails while `'' === ''` sails through. So pin the content first.
    expect(pass1).toContain('# Q1')
    expect(pass1).toContain('A2')
    expect(pass2).toBe(pass1)
  })

  test('a code sample inside a concept block widens the outer fence', () => {
    // Without fenceWidthFor the outer fence closes on the sample's own fence
    // and the remainder spills into the page as prose. An FAQ answer that
    // shows code is ordinary documentation, so this is the common case, not
    // an edge one.
    const md = '````md:faq\n# How do I start?\nRun this:\n\n```sh\nnpm i\n```\n````'
    const out = proseMirrorToMarkdown(markdownToProseMirror(md))

    expect(out.startsWith('````md:faq')).toBe(true)
    expect(out).toContain('```sh')
    expect(markdownToProseMirror(out)).toEqual(markdownToProseMirror(md))
  })

  test('an unmapped node would be dropped — so this one must stay mapped', () => {
    // The failure mode this suite exists to catch: serializeNode omits a node
    // it has no serializer for, taking the author's prose with it.
    const doc = markdownToProseMirror('```md:faq\n# Q\nA\n```')
    expect(proseMirrorToMarkdown(doc).trim()).not.toBe('')
  })
})

describe('Round-trip: GitHub alerts', () => {
  testRoundTrip('> [!WARNING]\n> Back up your database first.', 'a GitHub alert')
  testRoundTrip('> [!NOTE]\n> Something **worth** knowing, with a [link](/x).', 'marks inside one')
  testRoundTrip('> [!TIP]\n> One thing.\n>\n> And another.', 'multiple blocks inside one')
  testRoundTrip('> A plain quotation, **unchanged**.', 'an ordinary blockquote still round-trips')

  test('the spelling is PRESERVED, not normalized', () => {
    // The whole reason `syntax` exists. Normalizing would rewrite an author's
    // file on the next editor sync — the defect dataBlock.language was added
    // to stop, where a ```yaml block came back as ```json.
    const gfm = '> [!WARNING]\n> Back up first.'
    const fence = '```md:warning\nBack up first.\n```'

    expect(proseMirrorToMarkdown(markdownToProseMirror(gfm)).trim()).toBe(gfm)
    expect(proseMirrorToMarkdown(markdownToProseMirror(fence)).trim()).toBe(fence)
  })

  test('both spellings carry the same content', () => {
    const gfm = markdownToProseMirror('> [!WARNING]\n> Back up **first**.')
    const fence = markdownToProseMirror('```md:warning\nBack up **first**.\n```')
    expect(gfm.content[0].content).toEqual(fence.content[0].content)
    expect(gfm.content[0].attrs.tag).toBe(fence.content[0].attrs.tag)
  })

  test('is a FIXED POINT, asserted on the body', () => {
    const original = '> [!CAUTION]\n> Mind the gap.'
    const pass1 = proseMirrorToMarkdown(markdownToProseMirror(original))
    const pass2 = proseMirrorToMarkdown(markdownToProseMirror(pass1))
    // A dropped node is trivially a fixed point — pin the content first.
    expect(pass1).toContain('Mind the gap.')
    expect(pass1).toContain('[!CAUTION]')
    expect(pass2).toBe(pass1)
  })
})

// What an editor holds that no Markdown reads into: a bold run ending in a space (a selection often
// does), an address with a space in it (a file named as people name files), a line break that ends
// a paragraph. Each was written so that it read back as other text: `**Research Topics **` with its
// asterisks, a picture as the text of its markdown, a lone backslash (2026-12-09).
describe('Round-trip: what an editor writes', () => {
  const t = (text, marks) => ({ type: 'text', text, ...(marks && { marks }) })
  const bold = [{ type: 'bold' }]
  const read = (content) => markdownToProseMirror(proseMirrorToMarkdown({ type: 'doc', content })).content

  test('a bold run that ends in a space reads back bold, the space after it', () => {
    expect(read([{ type: 'paragraph', content: [t('Research Topics ', bold), t('and more')] }])).toEqual([
      { type: 'paragraph', content: [t('Research Topics', bold), t(' and more')] },
    ])
  })

  test('a bold run that starts with a space reads back bold, the space before it', () => {
    expect(read([{ type: 'paragraph', content: [t('Intro'), t(' The withdrawal', bold), t(' of')] }])).toEqual([
      { type: 'paragraph', content: [t('Intro '), t('The withdrawal', bold), t(' of')] },
    ])
  })

  test('an italic run inside a bold one keeps both, each edge space outside its own mark', () => {
    const both = [{ type: 'italic' }, { type: 'bold' }]
    expect(read([{ type: 'paragraph', content: [t('Hello ', both), t('world ', bold), t('end')] }])).toEqual([
      { type: 'paragraph', content: [t('Hello', both), t(' world', bold), t(' end')] },
    ])
  })

  test('a run that holds only spaces is written as the spaces', () => {
    expect(read([{ type: 'paragraph', content: [t('a'), t('  ', bold), t('b')] }])).toEqual([
      { type: 'paragraph', content: [t('a  b')] },
    ])
  })

  test('a picture whose address holds a space or a quote keeps it, with its caption and role', () => {
    expect(read([{ type: 'image', attrs: { src: '/media/education logo hat.jpg', role: 'image', caption: 'Cap' } }])).toEqual([
      { type: 'image', attrs: { src: '/media/education logo hat.jpg', caption: 'Cap', alt: null, role: 'image' } },
    ])
    expect(read([{ type: 'image', attrs: { src: "/media/O'Brien.jpg", role: 'banner' } }])).toEqual([
      { type: 'image', attrs: { src: "/media/O'Brien.jpg", caption: null, alt: null, role: 'banner' } },
    ])
  })

  test('a link or a button whose address holds a space keeps it', () => {
    const link = { type: 'link', attrs: { href: '/files/Lesson Plans.zip', title: null } }
    expect(read([{ type: 'paragraph', content: [t('Plan', [link])] }])).toEqual([{ type: 'paragraph', content: [t('Plan', [link])] }])
    const [button] = read([{ type: 'paragraph', content: [t('Go', [{ type: 'button', attrs: { href: '/a b' } }])] }])[0].content
    expect(button.marks[0]).toMatchObject({ type: 'button', attrs: { href: '/a b' } })
  })

  test('a line break that ends a paragraph is left out, and one that starts it is kept', () => {
    expect(read([{ type: 'paragraph', content: [t('Line'), { type: 'hardBreak' }, t(' ')] }])).toEqual([
      { type: 'paragraph', content: [t('Line')] },
    ])
    expect(read([{ type: 'paragraph', content: [{ type: 'hardBreak' }, t('After')] }])).toEqual([
      { type: 'paragraph', content: [{ type: 'hardBreak' }, t('After')] },
    ])
  })

  test('a paragraph holding only a line break is left out', () => {
    expect(read([{ type: 'paragraph', content: [t('Before')] }, { type: 'paragraph', content: [{ type: 'hardBreak' }] }])).toEqual([
      { type: 'paragraph', content: [t('Before')] },
    ])
  })
})
