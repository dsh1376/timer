import { copyFileSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import worksModule from './site/works.js'
import samplesModule from './site/samples.js'

const { works, artSizes } = worksModule
const { samples, previews } = samplesModule

const output = process.argv[2]
if (!output) throw new Error('Usage: node build.mjs <output-directory>')

const read = name => {
  const text = readFileSync(join('site', name), 'utf8')
  if (!text.trim()) throw new Error(`Empty site/${name}`)
  return text
}

function inline(source, marker, content) {
  if (!source.includes(marker)) throw new Error(`Missing entry point: ${marker}`)
  return source.replace(marker, () => content)
}

// Fetch the opening painting while the page is still parsing. The size expression is
// shared with gallery.js, so the slideshow reuses this file instead of fetching again.
const cover = works[0]
const coverBase = cover.id === 'cypresses' ? `./${cover.id}` : `./art/${cover.id}`
const coverImage = `<link rel="preload" as="image" type="image/avif" fetchpriority="high"
    imagesrcset="${cover.widths.map(w => `${coverBase}-${w}.avif ${w}w`).join(', ')}"
    imagesizes="${artSizes(cover.aspect)}">`
const styles = `${coverImage}
  <link rel="preload" href="./openmono.ttf" as="font" type="font/ttf" crossorigin>
  <link rel="preload" href="./clear-han-cover.ttf" as="font" type="font/ttf" crossorigin>
  <style>\n${read('style.css')}</style>`
let html = inline(read('index.html'), '<link rel="stylesheet" href="./style.css">', styles)
const scripts = [...html.matchAll(/<script defer src="\.\/([\w-]+\.js)"><\/script>/g)]
if (!scripts.length) throw new Error('Missing scripts in site/index.html')
// The cover preview is tiny and inline. Character samples (including the cover's)
// stay as separate files and load only when the pixel mode needs them.
const code = scripts.map(([, name]) => name === 'samples.js'
  ? `const previews = ${JSON.stringify({ [cover.id]: previews[cover.id] })}\nconst samples = {}`
  : read(name)).join('\n</script>\n<script>\n')
for (const [tag] of scripts) html = inline(html, tag, '')
html = inline(html, '</body>', `<script>\n${code}</script>\n</body>`)

mkdirSync(join(output, 'art'), { recursive: true })
for (const { id } of works) {
  writeFileSync(join(output, 'art', `${id}-sample.webp`), Buffer.from(samples[id], 'base64'))
}
writeFileSync(join(output, 'index.html'), html)
for (const name of [
  'openmono.ttf', 'clear-han-cover.ttf', 'clear-han-serif.ttf', 'OpenMono-OFL.txt', 'ClearHan-OFL.txt',
  'ball.svg',
  ...works.flatMap(({ id, widths }) => {
    const base = id === 'cypresses' ? id : `art/${id}`
    return [`${base}.webp`, ...widths.map(w => `${base}-${w}.avif`)]
  }),
]) {
  const source = join('site', name)
  if (!statSync(source).size) throw new Error(`Empty ${source}`)
  copyFileSync(source, join(output, name))
}
