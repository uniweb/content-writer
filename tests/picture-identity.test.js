/**
 * A stored picture's identity survives a round trip: content-writer prints
 * `assetId`/`assetExt` (and a poster's and a preview's pair) after the picture,
 * and content-reader reads them back.
 */

import { markdownToProseMirror } from '@uniweb/content-reader'
import { proseMirrorToMarkdown } from '../src/index.js'

const sha = 'b'.repeat(64)
const imageIn = (node) => {
  if (node?.type === 'image') return node
  for (const child of node?.content || []) {
    const found = imageIn(child)
    if (found) return found
  }
  return null
}
const docWith = (attrs) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'image', attrs }] }] })

describe("a stored picture's identity", () => {
  it('reads back as it was written', () => {
    const attrs = { src: `/static/asset/dist/${sha}/photo.jpg`, alt: 'A loaf', assetId: sha, assetExt: 'jpg' }
    const back = imageIn(markdownToProseMirror(proseMirrorToMarkdown(docWith(attrs))))
    expect(back.attrs).toMatchObject(attrs)
  })

  it("keeps a video's poster pair", () => {
    const attrs = { src: '/tour.mp4', alt: 'Tour', role: 'video', poster: '/tour.jpg', posterAssetId: sha, posterAssetExt: 'jpg' }
    const back = imageIn(markdownToProseMirror(proseMirrorToMarkdown(docWith(attrs))))
    expect(back.attrs).toMatchObject(attrs)
  })
})
