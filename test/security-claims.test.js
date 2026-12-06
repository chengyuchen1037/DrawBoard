// The `html` frame is NOT network-isolated: its CSP blocks fetch, images, CSS links, forms and
// subframes, but a CSP cannot restrict script navigation, WebRTC or dns-prefetch (see SECURITY.md).
// Keep the documentation, the examples and the frame sources from claiming otherwise.
import { readFileSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const root = new URL('../', import.meta.url)
const list = (dir, extension) =>
  readdirSync(new URL(dir, root))
    .filter((name) => name.endsWith(extension))
    .map((name) => `${dir}${name}`)

const files = [
  'README.md',
  'README.en.md',
  'AGENT.md',
  'SECURITY.md',
  'cordis.patch.yml',
  'skill/SKILL.md',
  'src/client/board/frame.js',
  'src/client/board/blocks/html.jsx',
  ...list('docs/', '.md'),
  ...list('docs/assets/', '.svg'),
  ...list('examples/', '.json'),
]

/** Wording that says (or implies) the frame cannot reach the network. */
const CLAIMS = [
  /network-?less/i,
  /\bno network\b/i,
  /cannot access the network/i,
  /(?:denies|denying|forbids) (?:every )?network/i,
  /无网络|没有网络/,
]

/** Phrases that mention the claim only to reject it. */
const REJECTIONS = [/does not make the frame network-less/gi]

describe('the html frame is not described as network-isolated', () => {
  it('checks the files that matter', () => {
    expect(files).toEqual(
      expect.arrayContaining([
        'README.md',
        'README.en.md',
        'docs/DETAIL.md',
        'docs/DETAIL.zh.md',
        'SECURITY.md',
        'skill/SKILL.md',
        'docs/SPEC.md',
        'docs/ARCHITECTURE.md',
        'docs/GUIDE.md',
        'examples/html-canvas.json',
        'examples/kitchen-sink.json',
        'examples/comparison-table.json',
      ]),
    )
  })

  it.each(files)('%s makes no network-less claim', (file) => {
    let text = readFileSync(new URL(file, root), 'utf8')
    for (const rejection of REJECTIONS) text = text.replace(rejection, '')
    for (const claim of CLAIMS) {
      const hit = claim.exec(text)
      expect(
        hit && text.slice(Math.max(0, hit.index - 40), hit.index + 60),
        String(claim),
      ).toBeNull()
    }
  })

  it('SECURITY.md says what the CSP does not stop', () => {
    const security = readFileSync(new URL('SECURITY.md', root), 'utf8')
    for (const channel of ['navigat', 'WebRTC', 'dns-prefetch']) {
      expect(security).toContain(channel)
    }
    expect(security).toContain('off by default')
  })
})
