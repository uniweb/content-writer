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

// A text holds the characters a reader sees, and one from the app's editor may hold any: nothing about
// it came from markdown. Each case below is a shape such text took in real sites, where the writer's
// markdown read back as something else until 2026-12-09: a list, code, a link, asterisks on the page.
describe('Round-trip: a text holds any characters', () => {
  const t = (text, ...marks) => ({ type: 'text', text, ...(marks.length && { marks }) })
  const bold = { type: 'bold' }
  const italic = { type: 'italic' }
  const link = (href) => ({ type: 'link', attrs: { href, title: null } })
  const write = (content, type = 'paragraph') =>
    proseMirrorToMarkdown({ type: 'doc', content: [{ type, ...(type === 'heading' && { attrs: { level: 2 } }), content }] }).trim()
  // The reader splits a text where an escape stands, which says nothing about the text: merge them.
  const merged = (nodes) =>
    nodes.reduce((out, n) => {
      const last = out[out.length - 1]
      if (n.type === 'text' && last?.type === 'text' && JSON.stringify(last.marks || []) === JSON.stringify(n.marks || []))
        out[out.length - 1] = { ...last, text: last.text + n.text }
      else out.push(n)
      return out
    }, [])
  const read = (md) => {
    const blocks = markdownToProseMirror(md).content
    expect(blocks).toHaveLength(1)
    return merged(blocks[0].content)
  }

  test.each([
    ['3. Should the two be kept apart?'],
    ['3) a second point'],
    ['- one, two and three'],
    ['+ one more'],
    ['* starred'],
    ['# not a heading'],
    ['#> not a label'],
    ['> not a quote'],
    ['---'],
    ['______________'],
    ['* * *'],
    ['$$ not math'],
    ['[1]: not a definition'],
  ])('a paragraph that begins %j is that text', (text) => {
    const md = write([t(text)])
    expect(markdownToProseMirror(md).content[0].type).toBe('paragraph')
    expect(read(md)).toEqual([t(text)])
  })

  test('the line after a line break is text too', () => {
    const content = [t('Main Building'), { type: 'hardBreak' }, t('- Room 120'), { type: 'hardBreak' }, t('2. floor')]
    expect(read(write(content))).toEqual(content)
  })

  test('a line break inside a text stays one, and what follows it is text', () => {
    const md = write([t('Field notes\n-\tKept by hand\n===')])
    expect(md.split('\n')).toHaveLength(3)
    expect(read(md)).toEqual([t('Field notes -\tKept by hand ===')])
  })

  test('a paragraph that opens with a tab or an indented line is not code', () => {
    expect(read(write([t('\tIn the first course, I circled')]))).toEqual([t('In the first course, I circled')])
    expect(read(write([t('\n    For this unit, I have taken over')]))).toEqual([t('For this unit, I have taken over')])
  })

  test('an email or an address in plain text is not a link', () => {
    for (const text of ['office@example.org', 'See https://example.com/a and www.example.org/b'])
      expect(read(write([t(text)]))).toEqual([t(text)])
    expect(read(write([t('Write to A.Name@lab-example.org')], 'heading'))).toEqual([t('Write to A.Name@lab-example.org')])
  })

  test('an address as a link\'s label is written as it is', () => {
    const content = [t('www.example.org', link('https://www.example.org'))]
    expect(write(content)).toBe('[www.example.org](https://www.example.org)')
    expect(read(write(content))).toEqual(content)
  })

  test('a literal markup character beside a mark reads back as itself', () => {
    // `***\*Access…***`: which of the two marks is outermost is the reader's to say.
    const [node] = read(write([t('*Access is limited to members.', italic, bold)]))
    expect(node.text).toBe('*Access is limited to members.')
    expect(node.marks.map((m) => m.type).sort()).toEqual(['bold', 'italic'])
  })

  test.each([
    ['a `literal` span'],
    ['the $x$ variable'],
    ['[a](b) as typed'],
    ['C:\\_drafts\\*'],
    ['note~ and ~5 years'],
    ['_underscored_ words'],
  ])('%j reads back as the text', (text) => {
    expect(read(write([t(text)]))).toEqual([t(text)])
  })

  test('prose keeps its characters unescaped where the reader reads no markup', () => {
    expect(write([t('2 * 3 = 6, snake_case, [sic], $5 and $10, a < b > c')])).toBe(
      '2 * 3 = 6, snake_case, [sic], $5 and $10, a < b > c',
    )
  })

  test('a heading keeps its text on one line and its closing `#`', () => {
    expect(read(write([t('\n'), t('Jane Doe', link('/b'), bold)], 'heading'))).toEqual([t('Jane Doe', link('/b'), bold)])
    expect(read(write([t('Item #')], 'heading'))).toEqual([t('Item #')])
  })

  test('a `<` before a bold word and a `>` after it leave the bold', () => {
    const content = [t('click the <'), t('Save', bold), t('> button')]
    expect(read(write(content))).toEqual(content)
  })

  test('a bold sentence with an italic word is one bold run', () => {
    const content = [t('un', bold), t('believ', bold, italic), t('able', bold)]
    expect(write(content)).toBe('**un*believ*able**')
    expect(read(write(content))).toEqual([t('un', bold), t('believ', italic, bold), t('able', bold)])
  })

  test('punctuation that would keep bold from closing is written outside it', () => {
    // `**A. Speaker, “**Power` is no bold at all: a closing `**` after punctuation needs a space or
    // punctuation after it. The quote mark loses the bold, the one thing markdown can't say there.
    const md = write([t('Talk | '), t('A. Speaker, “', bold), t('Power Devices Today”')])
    expect(md).toBe('Talk | **A. Speaker,** “Power Devices Today”')
    expect(read(md)).toEqual([t('Talk | '), t('A. Speaker,', bold), t(' “Power Devices Today”')])
  })

  test('emphasis on exactly a link goes inside its label when a side has no space', () => {
    const content = [t('contact ', bold), t('Jane Doe', link('/p'), bold, italic), t('. Others', bold)]
    expect(write(content)).toBe('**contact [*Jane Doe*](/p). Others**')
    expect(read(write(content))).toEqual([t('contact ', bold), t('Jane Doe', italic, link('/p'), bold), t('. Others', bold)])
    // With a space on both sides it is written as the author wrote it.
    expect(write([t('See '), t('the docs', link('/d'), italic), t(' now')])).toBe('See *[the docs](/d)* now')
  })

  test('a caption of several paragraphs stays one picture', () => {
    const caption = 'A river at dawn\n\nOil on canvas, 1850\n\nGift of the artist & R&amp;D'
    const back = markdownToProseMirror(proseMirrorToMarkdown({ type: 'doc', content: [{ type: 'image', attrs: { src: '/k.jpg', caption, role: 'image' } }] }))
    expect(back.content).toEqual([{ type: 'image', attrs: { src: '/k.jpg', caption, alt: null, role: 'image' } }])
  })

  test('a line break in an address is dropped, as a browser drops it', () => {
    expect(read(write([t('Tel', link('tel:555-0100\n'))]))).toEqual([t('Tel', link('tel:555-0100'))])
  })
})

// An editor keeps bold and italic as marks on each piece of text, never as delimiters, so the pieces
// it holds side by side can touch where no file would have written them that way.
describe('Round-trip: marks side by side, as an editor keeps them', () => {
  const t = (text, ...marks) => ({ type: 'text', text, ...(marks.length && { marks: marks.map((type) => ({ type })) }) })
  const write = (content) => proseMirrorToMarkdown({ type: 'doc', content: [{ type: 'paragraph', content }] }).trim()
  // What each character reads back as: its text and its marks, in any order.
  const characters = (nodes) =>
    nodes.flatMap((n) => [...(n.text || '')].map((ch) => `${ch}:${(n.marks || []).map((m) => m.type).sort().join('+')}`))
  const read = (md) => characters(markdownToProseMirror(md).content[0].content)

  test.each([
    ['bold, then italic after punctuation', [t('Note:', 'bold'), t('see', 'italic')], '**Note:**_see_'],
    ['italic after punctuation, then bold', [t('a.', 'italic'), t('b', 'bold')], '_a._**b**'],
    ['bold ending in a quote mark, then italic', [t('A. Speaker, “', 'bold'), t('Power', 'italic')], '**A. Speaker, “**_Power_'],
    ['italic between two bolds, after punctuation', [t('a.', 'bold'), t('b', 'italic'), t('c', 'bold')], '**a.**_b_**c**'],
    ['bold over a and b, italic over b and c', [t('a', 'bold'), t('b', 'bold', 'italic'), t('c', 'italic')], '**a*b***_c_'],
  ])('%s reads back as written', (_, content, md) => {
    expect(write(content)).toBe(md)
    expect(read(md)).toEqual(characters(content))
  })

  test('between two letters the asterisks are left as they are', () => {
    expect(write([t('a', 'bold'), t('b', 'italic')])).toBe('**a***b*')
    expect(write([t('un', 'bold'), t('believ', 'italic'), t('able')])).toBe('**un***believ*able')
    expect(write([t('a', 'bold'), t('b', 'italic'), t('c', 'bold')])).toBe('**a***b***c**')
    expect(read('**a***b***c**')).toEqual(characters([t('a', 'bold'), t('b', 'italic'), t('c', 'bold')]))
  })

  test('where a letter stands outside the italic, its punctuation goes outside it', () => {
    // `_` can't open after a letter, so the italic keeps its asterisks and the period leaves it.
    const md = write([t('x'), t('a.', 'italic'), t('b', 'bold')])
    expect(md).toBe('x*a*.**b**')
    expect(read(md)).toEqual(characters([t('x'), t('a', 'italic'), t('.'), t('b', 'bold')]))
  })
})

// A node's marks are a set: ProseMirror lists them in its schema's order, which needn't be how the
// marks nest. ⛔ Until 2026-12-09 a link was written outside an italic only where the node listed it
// last, so a linked title with a word in italics came out as three links side by side.
describe('Round-trip: a link and the marks inside or around it, listed in any order', () => {
  const link = { type: 'link', attrs: { href: 'https://example.org/paper.pdf' } }
  const t = (text, ...marks) => ({ type: 'text', text, ...(marks.length && { marks: marks.map((m) => (typeof m === 'string' ? { type: m } : m)) }) })
  const write = (content) => proseMirrorToMarkdown({ type: 'doc', content: [{ type: 'paragraph', content }] }).trim()
  const characters = (nodes) =>
    nodes.flatMap((n) => [...(n.text || '')].map((ch) => `${ch}:${(n.marks || []).map((m) => m.type).sort().join('+')}`))
  const read = (md) => characters(markdownToProseMirror(md).content[0].content)

  test.each([
    ['an italic word in a linked title, the link listed first', [t('A study of snakes (', link), t('Thamnophis', link, 'italic'), t(')', link)], '[A study of snakes (*Thamnophis*)](https://example.org/paper.pdf)'],
    ['an italic word in a linked title, the link listed last', [t('A study of snakes (', link), t('Thamnophis', 'italic', link), t(')', link)], '[A study of snakes (*Thamnophis*)](https://example.org/paper.pdf)'],
    ['a link in an italic sentence, the italic listed first', [t('see ', 'italic'), t('the paper', 'italic', link), t(' today', 'italic')], '*see [the paper](https://example.org/paper.pdf) today*'],
    ['a link in an italic sentence, the italic listed last', [t('see ', 'italic'), t('the paper', link, 'italic'), t(' today', 'italic')], '*see [the paper](https://example.org/paper.pdf) today*'],
    ['a link in a bold sentence', [t('Read ', 'bold'), t('this', 'bold', link), t('.', 'bold')], '**Read [this](https://example.org/paper.pdf).**'],
  ])('%s is one link', (_, content, md) => {
    expect(write(content)).toBe(md)
    expect(read(md)).toEqual(characters(content))
  })
})
