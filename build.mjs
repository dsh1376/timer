import { copyFileSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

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

let html = inline(read('index.html'), '<link rel="stylesheet" href="./style.css">', `<style>\n${read('style.css')}</style>`)
for (const name of ['app.js', 'ball.js']) {
  const tag = `<script type="module" src="./${name}"></script>`
  html = inline(html, tag, `<script type="module">\n${read(name)}</script>`)
}
html = inline(html, "import { elapsed } from './elapsed.mjs'", read('elapsed.mjs'))

mkdirSync(output, { recursive: true })
writeFileSync(join(output, 'index.html'), html)
for (const name of [
  'openmono.ttf', 'clear-han-serif.ttf', 'OpenMono-OFL.txt', 'ClearHan-OFL.txt',
  'ball.svg', 'cypresses.webp', 'cypresses-800.avif', 'cypresses-1200.avif', 'cypresses-2000.avif',
]) {
  const source = join('site', name)
  if (!statSync(source).size) throw new Error(`Empty ${source}`)
  copyFileSync(source, join(output, name))
}
