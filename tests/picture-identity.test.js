/**
 * A stored picture's identity (`assetId`/`assetExt`, and a poster's and a preview's pair) is not
 * printed: it belongs to the address it stood beside, which an author may change, so
 * content-reader never reads it from text. Everything else about the picture is printed as before.
 */

import { proseMirrorToMarkdown } from '../src/index.js'

const sha = 'b'.repeat(64)
const docWith = (attrs) => ({ type: 'doc', content: [{ type: 'image', attrs }] })

describe("a stored picture's identity", () => {
  it('is not printed', () => {
    const md = proseMirrorToMarkdown(docWith({ src: `/static/asset/dist/${sha}/photo.jpg`, alt: 'A loaf', assetId: sha, assetExt: 'jpg' }))
    expect(md.trim()).toBe(`![A loaf](/static/asset/dist/${sha}/photo.jpg)`)
  })

  it("is not printed for a video's poster either, while the poster is", () => {
    const md = proseMirrorToMarkdown(docWith({ src: '/tour.mp4', alt: 'Tour', role: 'video', poster: '/tour.jpg', posterAssetId: sha, posterAssetExt: 'jpg' }))
    expect(md).toMatch(/poster=\/tour\.jpg/)
    expect(md).not.toMatch(/AssetId|AssetExt|assetId/)
  })

  it("is not printed for a picture inside a line of text", () => {
    const doc = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Fresh ' }, { type: 'image', attrs: { src: '/loaf.jpg', alt: 'A loaf', assetId: sha, assetExt: 'jpg' } }] }] }
    expect(proseMirrorToMarkdown(doc)).not.toMatch(/assetId|assetExt/)
  })
})
