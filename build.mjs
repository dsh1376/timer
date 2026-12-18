import { copyFileSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { works } from './site/works.js'

const output = process.argv[2]
if (!output) throw new Error('Usage: node build.mjs <output-directory>')

const read = name => {
  const text = readFileSync(join('site', name), 'utf8')
  if (!text.trim()) throw new Error(`Empty site/${name}`)
  return text
}

// Keep the first render independent of all other requests, including the painting.
function inline(source, marker, content) {
  if (!source.includes(marker)) throw new Error(`Missing entry point: ${marker}`)
  return source.replace(marker, () => content)
}

const styles = `<link rel="preload" href="./openmono.ttf" as="font" type="font/ttf" crossorigin>
  <link rel="preload" href="./clear-han-serif.ttf" as="font" type="font/ttf" crossorigin>
  <style>\n${read('style.css')}</style>`
let html = inline(read('index.html'), '<link rel="stylesheet" href="./style.css">', styles)
const scripts = [...html.matchAll(/<script defer src="\.\/([\w-]+\.js)"><\/script>/g)]
if (!scripts.length) throw new Error('Missing scripts in site/index.html')
const code = scripts.map(([, name]) => read(name)).join('\n')
for (const [tag] of scripts) html = inline(html, tag, '')
html = inline(html, '</body>', `<script>\n${code}</script>\n</body>`)

mkdirSync(join(output, 'art'), { recursive: true })
writeFileSync(join(output, 'index.html'), html)
for (const name of [
  'openmono.ttf', 'clear-han-serif.ttf', 'OpenMono-OFL.txt', 'ClearHan-OFL.txt',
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
