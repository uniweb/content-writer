import { markdownToProseMirror } from '@uniweb/content-reader'
import { proseMirrorToMarkdown } from '../src/index.js'

/**
 * A code block's title, file name and lines to highlight: written after the
 * language as `name="value"` pairs, the one spelling the writer writes, and
 * read back as the same node.
 */

const code = (attrs, text = 'const a = 1\nrun(a)') => ({
  type: 'doc',
  content: [{ type: 'codeBlock', attrs, content: [{ type: 'text', text }] }],
})
const readBack = (doc) => markdownToProseMirror(proseMirrorToMarkdown(doc))

describe('a code block written with what follows its language', () => {
  test('a title and the lines to highlight follow the language', () => {
    const doc = code({ language: 'js', title: 'src/app.js', highlight: '2,4-6' })
    expect(proseMirrorToMarkdown(doc)).toBe('```js title="src/app.js" highlight="2,4-6"\nconst a = 1\nrun(a)\n```')
    expect(readBack(doc)).toEqual(doc)
  })

  test('a file name too, after the title', () => {
    const doc = code({ language: 'js', filename: 'app.js', title: 'The app' })
    expect(proseMirrorToMarkdown(doc)).toMatch(/^```js title="The app" filename="app.js"\n/)
    expect(readBack(doc)).toEqual(doc)
  })

  test('CONTROL — a block with none of them is written as before', () => {
    expect(proseMirrorToMarkdown(code({ language: 'js', tag: null, filename: null, title: null, highlight: null }))).toBe(
      '```js\nconst a = 1\nrun(a)\n```'
    )
  })

  test('the spellings other tools write, and an attribute block, are written in the one spelling', () => {
    for (const fence of ['```js title="src/app.js" {2,4-6}', '```js {title="src/app.js" highlight="2,4-6"}']) {
      const theirs = markdownToProseMirror(`${fence}\nconst a = 1\nrun(a)\n\`\`\``)
      expect(proseMirrorToMarkdown(theirs)).toBe('```js title="src/app.js" highlight="2,4-6"\nconst a = 1\nrun(a)\n```')
      expect(readBack(theirs)).toEqual(theirs)
    }
  })

  test('a block with no language starts with its title, and reads back', () => {
    const doc = code({ language: null, title: 'Step 1: run it' })
    expect(proseMirrorToMarkdown(doc)).toMatch(/^``` title="Step 1: run it"\n/)
    expect(readBack(doc)).toEqual(doc)
  })

  test('a title holding a double quote is written in single quotes', () => {
    const doc = code({ language: 'sh', title: 'Run "make"' })
    expect(proseMirrorToMarkdown(doc)).toMatch(/^```sh title='Run "make"'\n/)
    expect(readBack(doc)).toEqual(doc)
  })

  test('a title holding a backtick goes on a tilde fence, which can hold it', () => {
    const doc = code({ language: 'sh', title: 'Run `make`' }, 'make all')
    expect(proseMirrorToMarkdown(doc)).toBe('~~~sh title="Run `make`"\nmake all\n~~~')
    expect(readBack(doc)).toEqual(doc)
  })

  test('a title written across lines becomes one line', () => {
    const doc = code({ language: 'js', title: 'One\ntwo' })
    expect(readBack(doc).content[0].attrs.title).toBe('One two')
  })
})
