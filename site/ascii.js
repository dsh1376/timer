// Tone glyphs must stay inside the OpenMono subset. Contour marks are drawn as strokes.
const asciiRamp = '.:;!i+=ctvxozanO%8MW#@'
const asciiContours = '-/|\\'
const asciiGround = { dark: '#091210', paper: '#efe9da' }

const asciiColumn = 8
function asciiCellFor(width) {
  const size = Math.round(width * 1.25)
  return { width, height: Math.round(width * 1.75), size, font: `${size}px OpenMono, monospace` }
}

// The subset has no - / | \ *. Draw them as line segments in units of the font size.
const asciiMarks = {
  '-': [[-0.27, 0, 0.27, 0]],
  '|': [[0, -0.36, 0, 0.36]],
  '/': [[-0.27, 0.36, 0.27, -0.36]],
  '\\': [[-0.27, -0.36, 0.27, 0.36]],
  '*': [[0, -0.22, 0, 0.22], [-0.19, -0.11, 0.19, 0.11], [-0.19, 0.11, 0.19, -0.11]],
}

// Draw one glyph centred on (x, y) with the context's fill and stroke style.
function asciiGlyph(c, char, x, y, size) {
  const segments = asciiMarks[char]
  if (!segments) return c.fillText(char, x, y)
  c.save()
  c.lineWidth = size * 0.09
  c.lineCap = 'round'
  c.beginPath()
  for (const [x0, y0, x1, y1] of segments) {
    c.moveTo(x + x0 * size, y + y0 * size)
    c.lineTo(x + x1 * size, y + y1 * size)
  }
  c.stroke()
  c.restore()
}

// Rasterize every glyph once in white, then order the ramp by measured ink.
function asciiAtlas(cell) {
  const { width: w, height: h, size, font } = cell
  const chars = asciiRamp + asciiContours
  const atlas = document.createElement('canvas')
  atlas.width = w * chars.length
  atlas.height = h
  const c = atlas.getContext('2d', { willReadFrequently: true })
  c.fillStyle = c.strokeStyle = 'white'
  c.font = font
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  ;[...chars].forEach((char, i) => asciiGlyph(c, char, (i + 0.5) * w, h / 2, size))
  const { data } = c.getImageData(0, 0, w * asciiRamp.length, h)
  const ink = [...asciiRamp].map((char, i) => {
    let sum = 0
    for (let y = 0; y < h; y++) {
      for (let x = i * w; x < (i + 1) * w; x++) sum += data[(y * w * asciiRamp.length + x) * 4 + 3]
    }
    return { char, sum }
  })
  return {
    atlas,
    slot: new Map([...chars].map((char, i) => [char, i])),
    ramp: ink.sort((a, b) => a.sum - b.sum).map(glyph => glyph.char).join(''),
  }
}

async function asciiPainting(work, container) {
  const sample = new Image()
  sample.src = samples[work.id] ? 'data:image/webp;base64,' + samples[work.id] : `./art/${work.id}-sample.webp`
  await sample.decode()

  const canvas = document.createElement('canvas')
  canvas.setAttribute('role', 'img')
  canvas.setAttribute('aria-label', work.alt)
  canvas.version = 0
  const ctx = canvas.getContext('2d')
  const ratio = 1 / work.aspect
  const unit = n => Math.max(0, Math.min(1, n))
  let lastKey

  function draw() {
    const available = Math.max(container.clientWidth, container.clientHeight / ratio)
    // Match the display independently of the grid so CSS does not stretch every glyph.
    const width = Math.max(1, Math.min(3840, Math.round(available * devicePixelRatio)))
    const height = Math.max(1, Math.round(width * ratio))
    const target = Math.max(64, Math.round(available / asciiColumn))
    const columns = Math.max(1, Math.min(sample.width, Math.floor(width / 6), target))
    const cell = asciiCellFor(Math.round(width / columns))
    const fontReady = document.fonts.check(cell.font, asciiRamp)
    const key = [columns, width, fontReady].join()
    if (key === lastKey) return
    lastKey = key
    const { width: w, height: h } = cell
    const rows = Math.max(1, Math.round(height / h))
    const count = columns * rows

    const probe = document.createElement('canvas')
    probe.width = columns
    probe.height = rows
    const probeCtx = probe.getContext('2d', { willReadFrequently: true })
    probeCtx.imageSmoothingQuality = 'high'
    probeCtx.drawImage(sample, 0, 0, columns, rows)
    const colors = probeCtx.getImageData(0, 0, columns, rows).data

    // Light counts from the darkest 1% to the brightest 1%. On paper works, ink counts
    // from the median tone, the paper or silk itself, down to the darkest 1%.
    const light = new Uint8Array(count)
    const histogram = new Uint32Array(256)
    for (let i = 0; i < count; i++) {
      light[i] = colors[4 * i] * 0.213 + colors[4 * i + 1] * 0.715 + colors[4 * i + 2] * 0.072
      histogram[light[i]]++
    }
    const level = share => {
      let value = 0
      for (let seen = histogram[0]; seen < share * count && value < 255; seen += histogram[++value]);
      return value
    }
    const paper = work.ground === 'paper'
    const low = level(0.01)
    const high = paper ? level(0.5) : level(0.99)
    const flat = new Float32Array(count)
    for (let i = 0; i < count; i++) {
      const t = (light[i] - low) / Math.max(high - low, 1)
      flat[i] = unit(paper ? 1 - t : t)
    }

    // Compress the broad light and amplify brushwork, so bright skies and dark trees both keep texture.
    const base = flat.slice()
    const spread = (radius, stride, lines, length) => {
      const line = new Float32Array(length)
      for (let l = 0; l < lines; l++) {
        for (let k = 0; k < length; k++) line[k] = base[l * (stride === 1 ? length : 1) + k * stride]
        let sum = 0
        for (let k = -radius; k <= radius; k++) sum += line[Math.min(length - 1, Math.max(0, k))]
        for (let k = 0; k < length; k++) {
          base[l * (stride === 1 ? length : 1) + k * stride] = sum / (2 * radius + 1)
          sum += line[Math.min(length - 1, k + radius + 1)] - line[Math.max(0, k - radius)]
        }
      }
    }
    const radius = Math.max(3, Math.round(columns / 24))
    for (let pass = 0; pass < 2; pass++) {
      spread(radius, 1, rows, columns)
      spread(Math.max(2, Math.round(radius * w / h)), columns, columns, rows)
    }
    const tone = new Float32Array(count)
    // Dark grounds lift the shadows, so dark trees and water get denser glyphs.
    const lift = paper ? 1 : 0.78
    for (let i = 0; i < count; i++) tone[i] = unit(0.97 * base[i] + 1.2 * (flat[i] - base[i])) ** lift

    // Trace the strongest edges of a softened tone map with - / | \ marks.
    const soft = new Float32Array(count)
    const at = (col, row) => tone[Math.min(rows - 1, Math.max(0, row)) * columns + Math.min(columns - 1, Math.max(0, col))]
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < columns; col++) {
        soft[row * columns + col] = (4 * at(col, row)
          + 2 * (at(col - 1, row) + at(col + 1, row) + at(col, row - 1) + at(col, row + 1))
          + at(col - 1, row - 1) + at(col + 1, row - 1) + at(col - 1, row + 1) + at(col + 1, row + 1)) / 16
      }
    }
    const field = (col, row) => soft[Math.min(rows - 1, Math.max(0, row)) * columns + Math.min(columns - 1, Math.max(0, col))]
    const edges = new Float32Array(count)
    const angles = new Float32Array(count)
    const strengths = new Uint32Array(256)
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < columns; col++) {
        const gx = (field(col + 1, row - 1) + 2 * field(col + 1, row) + field(col + 1, row + 1)
          - field(col - 1, row - 1) - 2 * field(col - 1, row) - field(col - 1, row + 1)) / w
        const gy = (field(col - 1, row + 1) + 2 * field(col, row + 1) + field(col + 1, row + 1)
          - field(col - 1, row - 1) - 2 * field(col, row - 1) - field(col + 1, row - 1)) / h
        const i = row * columns + col
        // A full step from blank to solid across one cell scores 1.
        edges[i] = Math.hypot(gx, gy) * w / 4
        angles[i] = (Math.atan2(-gx, -gy) * 180 / Math.PI + 360) % 180
        strengths[Math.min(255, Math.round(edges[i] * 255))]++
      }
    }
    let edgeLevel = 255
    for (let seen = 0; edgeLevel > 0 && seen + strengths[edgeLevel] < count * 0.08; seen += strengths[edgeLevel--]);
    const edgeFloor = Math.max(edgeLevel / 255, 0.2)

    const { atlas, slot, ramp } = asciiAtlas(cell)
    // On dark grounds every cell keeps a glyph, so dark trees and water stay legible.
    const shadow = paper ? 0.15 : 0
    const floor = paper ? 0 : 0.22
    // The animation layer can replace the faintest glyphs with ripples or dots of light.
    const shadowGlyph = paper ? 32 : ramp.charCodeAt(Math.round(floor * (ramp.length - 1)))
    const letters = new Uint8Array(count)
    const tint = new ImageData(columns, rows)
    // Each mark names the edge direction and the two neighbours across it.
    const across = { '-': [0, 1], '/': [1, 1], '|': [1, 0], '\\': [1, -1] }
    const strength = (col, row) => col < 0 || row < 0 || col >= columns || row >= rows ? 0 : edges[row * columns + col]
    for (let i = 0; i < count; i++) {
      let glyph = ' '
      let amount = tone[i]
      const a = angles[i]
      const mark = a < 22.5 || a >= 157.5 ? '-' : a < 67.5 ? '/' : a < 112.5 ? '|' : '\\'
      const [dx, dy] = across[mark]
      const col = i % columns
      const row = (i - col) / columns
      // Keep only the ridge of each edge, so contours stay one glyph wide.
      if (edges[i] >= edgeFloor && soft[i] > shadow / 2
        && edges[i] >= strength(col + dx, row + dy) && edges[i] > strength(col - dx, row - dy)) {
        glyph = mark
        amount = Math.max(amount, soft[i], 0.45)
      } else if (amount >= shadow) {
        const t = ((amount - shadow) / (1 - shadow)) ** 1.35
        glyph = ramp[Math.round((floor + (1 - floor) * t) * (ramp.length - 1))]
      }
      letters[i] = glyph.charCodeAt(0)

      // Keep each cell's hue. Its value follows the amount of light or ink.
      const r = colors[4 * i]
      const g = colors[4 * i + 1]
      const b = colors[4 * i + 2]
      const gray = (r + g + b) / 3
      // Normalize after saturation so bright strokes retain their colour.
      const saturation = paper ? 1.35 : 1.1
      const top = Math.max(24, gray + (Math.max(r, g, b) - gray) * saturation)
      const value = 255 * (paper ? 0.6 - 0.34 * amount : 0.25 + 0.64 * amount) / top
      tint.data[4 * i] = (gray + (r - gray) * saturation) * value
      tint.data[4 * i + 1] = (gray + (g - gray) * saturation) * value
      tint.data[4 * i + 2] = (gray + (b - gray) * saturation) * value
      tint.data[4 * i + 3] = 255
    }
    const palette = document.createElement('canvas')
    palette.width = columns
    palette.height = rows
    palette.getContext('2d').putImageData(tint, 0, 0)

    canvas.width = width
    canvas.height = height
    const dx = width / columns
    const dy = height / rows
    // White glyphs on a clear canvas. The animation layer rebuilds it on demand as a mask.
    const paintInk = () => {
      const ink = document.createElement('canvas')
      ink.width = width
      ink.height = height
      const inkCtx = ink.getContext('2d')
      inkCtx.imageSmoothingEnabled = false
      for (let i = 0; i < count; i++) {
        if (letters[i] === 32) continue
        const x = Math.round((i % columns + 0.5) * dx - w / 2)
        const y = Math.round((Math.floor(i / columns) + 0.5) * dy - h / 2)
        inkCtx.drawImage(atlas, slot.get(String.fromCharCode(letters[i])) * w, 0, w, h, x, y, w, h)
      }
      return ink
    }

    // Colour the glyphs from the cell palette, then lay them on a solid ground.
    ctx.drawImage(paintInk(), 0, 0)
    ctx.globalCompositeOperation = 'source-in'
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(palette, 0, 0, canvas.width, canvas.height)
    ctx.imageSmoothingEnabled = true
    const ground = paper ? asciiGround.paper : asciiGround.dark
    ctx.globalCompositeOperation = 'destination-over'
    ctx.fillStyle = ground
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.globalCompositeOperation = 'source-over'

    Object.assign(canvas, {
      columns, rows, colors, letters, ink: paintInk, version: canvas.version + 1,
      cell: { ...cell, width: dx, height: dy, ground, paper, shadowGlyph },
    })
  }

  canvas.redraw = draw
  draw()
  const font = asciiCellFor(asciiColumn).font
  if (!document.fonts.check(font, asciiRamp)) {
    // The animation layer rebuilds its glyph overlays when it hears this event.
    document.fonts.load(font, asciiRamp).then(() => {
      draw()
      canvas.dispatchEvent(new Event('redraw'))
    }).catch(error => console.warn('使用系统等宽字体', error))
  }
  return canvas
}
