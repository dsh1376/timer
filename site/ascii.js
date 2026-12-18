const glyphs = '.:;!i+=ctvxozanO%8MW#@'
const asciiFont = 'bold 23px OpenMono, monospace'

async function asciiPainting(work, container) {
  const sample = new Image()
  sample.src = samples[work.id] ? 'data:image/webp;base64,' + samples[work.id] : `./art/${work.id}-sample.webp`
  await sample.decode()

  const canvas = document.createElement('canvas')
  canvas.setAttribute('role', 'img')
  canvas.setAttribute('aria-label', work.alt)
  const ctx = canvas.getContext('2d')
  const ratio = 1 / work.aspect
  let lastColumns

  function draw() {
    const available = Math.max(container.clientWidth, container.clientHeight / ratio)
    const columns = Math.max(64, Math.min(sample.width, Math.round(available / 5.1)))
    if (columns === lastColumns) return
    lastColumns = columns
    const rows = Math.round(columns * ratio / 1.5)
    canvas.columns = columns
    canvas.rows = rows
    canvas.width = columns
    canvas.height = rows
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(sample, 0, 0, columns, rows)
    const { data } = ctx.getImageData(0, 0, columns, rows)

    // Use the middle 98% of each painting's brightness range for the glyph scale.
    const light = new Uint8Array(columns * rows)
    for (let i = 0; i < light.length; i++) {
      const offset = i * 4
      light[i] = data[offset] * 0.213 + data[offset + 1] * 0.715 + data[offset + 2] * 0.072
    }
    const sorted = light.slice().sort()
    const low = sorted[Math.floor(light.length * 0.01)]
    const high = sorted[Math.floor(light.length * 0.99)]
    const range = Math.max(high - low, 1)

    const width = 16
    canvas.width = columns * width
    canvas.height = Math.round(canvas.width * ratio)
    const height = canvas.height / rows
    ctx.fillStyle = '#091210'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.font = asciiFont
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (let i = 0; i < light.length; i++) {
      const tone = Math.max(0, Math.min(1, (light[i] - low) / range))
      const glyph = glyphs[Math.round(Math.sqrt(tone) * (glyphs.length - 1))]
      const gain = 1 + 0.75 * (1 - light[i] / 255) + Math.max(0, (170 - high) / 100)
      const offset = i * 4
      const color = `rgb(${data[offset] * gain + 8} ${data[offset + 1] * gain + 8} ${data[offset + 2] * gain + 8})`
      const x = (i % columns) * width
      const y = Math.floor(i / columns) * height
      ctx.fillStyle = color
      ctx.globalAlpha = 0.2 * tone
      ctx.fillRect(x, y, width, Math.ceil(height))
      ctx.globalAlpha = 1
      ctx.fillText(glyph, x + width / 2, y + height / 2)
    }
  }

  canvas.redraw = draw
  draw()
  if (!document.fonts.check(asciiFont, glyphs)) {
    document.fonts.load(asciiFont, glyphs).then(() => {
      lastColumns = undefined
      draw()
    }).catch(error => console.warn('使用系统等宽字体', error))
  }
  return canvas
}
