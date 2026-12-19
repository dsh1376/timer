// Tone glyphs must stay inside the OpenMono subset. Contour marks are drawn as strokes.
const asciiRamp = '.:;!i+=ctvxozanO%8MW#@'
const asciiContours = '-/|\\'
const asciiGround = '#f6f4eb'
const asciiPaperReady = 0.78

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

// Atlases by cell size and font state. Paintings on the same screen share one.
const asciiAtlases = new Map()
function asciiAtlas(cell) {
  const key = [cell.width, cell.height, cell.font, document.fonts.check(cell.font, asciiRamp)].join()
  let atlas = asciiAtlases.get(key)
  if (!atlas) {
    // Keep only the newest few, so resizing a window does not pile them up.
    if (asciiAtlases.size >= 4) asciiAtlases.delete(asciiAtlases.keys().next().value)
    asciiAtlases.set(key, atlas = asciiRasterAtlas(cell))
  }
  return atlas
}

// Rasterize every glyph once in white, then order the ramp by measured ink.
function asciiRasterAtlas(cell) {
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

// One decoded sample per painting. The next slide prefetches its sample while the
// current one is on screen, so a turn only pays for the glyph grid.
const asciiSamples = new Map()
function asciiSample(work) {
  let pending = asciiSamples.get(work.id)
  if (!pending) {
    pending = (async () => {
      const image = new Image()
      image.src = samples[work.id] ? 'data:image/webp;base64,' + samples[work.id] : `./art/${work.id}-sample.webp`
      await image.decode()
      return image
    })()
    asciiSamples.set(work.id, pending)
    pending.catch(() => {
      if (asciiSamples.get(work.id) === pending) asciiSamples.delete(work.id)
    })
  }
  return pending
}

// The pipeline below turns one sample into a glyph grid. Each stage reads and writes
// flat per-cell arrays in row order; grid holds { columns, rows, count, w, h }, with w × h
// the cell size in device pixels.
const asciiUnit = n => Math.max(0, Math.min(1, n))

// Average the sample down to one RGBA colour per cell.
function asciiSampleGrid(sample, { columns, rows }) {
  const probe = document.createElement('canvas')
  probe.width = columns
  probe.height = rows
  const probeCtx = probe.getContext('2d', { willReadFrequently: true })
  probeCtx.imageSmoothingQuality = 'high'
  probeCtx.drawImage(sample, 0, 0, columns, rows)
  return probeCtx.getImageData(0, 0, columns, rows).data
}

// Ink amount per cell, 0 for paper and 1 for solid. Levels stretch the light ground of
// the original down to its darkest 1%, then local contrast compresses the broad light
// and amplifies brushwork, so bright skies and dark trees both keep texture.
function asciiToneMap(colors, { columns, rows, count, w, h }, reservePaper) {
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
  const low = level(0.01)
  const high = level(reservePaper ? 0.5 : 0.99)
  const flat = new Float32Array(count)
  for (let i = 0; i < count; i++) {
    const t = (light[i] - low) / Math.max(high - low, 1)
    flat[i] = asciiUnit(1 - t)
  }

  // Two box blurs per axis approximate a Gaussian of the broad tone.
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
  // Keep fine strokes in the highlights of full-colour paintings.
  const lift = reservePaper ? 1 : 0.85
  for (let i = 0; i < count; i++) tone[i] = asciiUnit(0.97 * base[i] + 1.2 * (flat[i] - base[i])) ** lift
  return tone
}

// Edge strength and direction on a softened tone map. edgeFloor admits about the
// strongest 8% of cells as contour candidates, and never edges below 0.2.
function asciiEdgeField(tone, { columns, rows, count, w, h }) {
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
  return { soft, edges, angles, edgeFloor: Math.max(edgeLevel / 255, 0.2) }
}

// Each mark names the edge direction and the two neighbours across it.
const asciiAcross = { '-': [0, 1], '/': [1, 1], '|': [1, 0], '\\': [1, -1] }

// One char code per cell: a contour mark on the ridge of each edge, else a tone glyph
// chosen by measured ink. amount is the ink the cell's colour stands for, and delay
// orders the reveal.
function asciiPickGlyphs(tone, { soft, edges, angles, edgeFloor }, { columns, rows, count }, ramp, reservePaper) {
  const threshold = reservePaper ? 0.15 : 0
  const floor = reservePaper ? 0 : 0.18
  const letters = new Uint8Array(count)
  const amounts = new Float64Array(count)
  const delay = new Float32Array(count)
  const strength = (col, row) => col < 0 || row < 0 || col >= columns || row >= rows ? 0 : edges[row * columns + col]
  for (let i = 0; i < count; i++) {
    let glyph = ' '
    let amount = tone[i]
    const a = angles[i]
    const mark = a < 22.5 || a >= 157.5 ? '-' : a < 67.5 ? '/' : a < 112.5 ? '|' : '\\'
    const [dx, dy] = asciiAcross[mark]
    const col = i % columns
    const row = (i - col) / columns
    // Keep only the ridge of each edge, so contours stay one glyph wide.
    if (edges[i] >= edgeFloor && soft[i] > threshold / 2
      && edges[i] >= strength(col + dx, row + dy) && edges[i] > strength(col - dx, row - dy)) {
      glyph = mark
      amount = Math.max(amount, soft[i], 0.45)
    } else if (amount >= threshold) {
      const t = ((amount - threshold) / (1 - threshold)) ** 1.35
      glyph = ramp[Math.round((floor + (1 - floor) * t) * (ramp.length - 1))]
      // Contours surface first, then dark strokes, then highlights.
      delay[i] = 0.07 + 0.38 * (1 - amount)
    }
    letters[i] = glyph.charCodeAt(0)
    amounts[i] = amount
  }
  return { letters, amounts, delay }
}

// Glyph colour per cell into an RGBA buffer. Keep the hue and darken the ink where the
// original is darker. Alpha is left for the reveal.
function asciiTintCells(data, colors, amounts, reservePaper) {
  // Normalize after saturation so bright strokes retain their colour.
  const saturation = reservePaper ? 1.35 : 1.5
  for (let i = 0; i < amounts.length; i++) {
    const r = colors[4 * i]
    const g = colors[4 * i + 1]
    const b = colors[4 * i + 2]
    const gray = (r + g + b) / 3
    const top = Math.max(24, gray + (Math.max(r, g, b) - gray) * saturation)
    const value = 255 * (reservePaper ? 0.6 - 0.34 * amounts[i] : 0.68 - 0.46 * amounts[i]) / top
    data[4 * i] = (gray + (r - gray) * saturation) * value
    data[4 * i + 1] = (gray + (g - gray) * saturation) * value
    data[4 * i + 2] = (gray + (b - gray) * saturation) * value
  }
  return data
}

// The shared glyph mask: every glyph copied once from the atlas in white, snapped to
// device pixels. The animation layer reuses it.
function asciiRasterInk(letters, { atlas, slot }, { columns, rows, count, w, h }, width, height) {
  const dx = width / columns
  const dy = height / rows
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

// Glyph opacity at a point of its own fade, 0 to 1. Ink soaks into paper like a
// critically damped spring: a soft start, a quick rise, and a slow landing that never
// passes full strength. Divide by the end value so the fade still ends at exactly 1.
const asciiSoakRate = 0.8
const asciiSoakEnd = springSettle(1, asciiSoakRate, 1)
const asciiSoak = s => s <= 0 ? 0 : s >= 1 ? 1 : springSettle(s, asciiSoakRate, 1) / asciiSoakEnd

// Draw the grid at a reveal progress from 0 (empty) to 1 (fully drawn). The ink appears
// stroke by stroke. The paper fades in as one sheet and covers the original by
// asciiPaperReady. A pure function of progress, so a reversed switch retraces it.
function asciiMakeSurface(ctx, ink, tint, delay, width, height) {
  const palette = document.createElement('canvas')
  palette.width = tint.width
  palette.height = tint.height
  const paletteCtx = palette.getContext('2d')
  const smooth = t => t * t * (3 - 2 * t)
  let drawn
  return progress => {
    if (progress === drawn) return
    drawn = progress
    if (progress === 0) {
      ctx.clearRect(0, 0, width, height)
      return
    }
    for (let i = 0; i < delay.length; i++) {
      tint.data[4 * i + 3] = 255 * asciiSoak((progress - delay[i]) / 0.38)
    }
    paletteCtx.putImageData(tint, 0, 0)
    ctx.globalCompositeOperation = 'copy'
    ctx.drawImage(ink, 0, 0)
    ctx.globalCompositeOperation = 'source-in'
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(palette, 0, 0, width, height)
    ctx.globalCompositeOperation = 'destination-over'
    ctx.globalAlpha = smooth(asciiUnit((progress - 0.26) / (asciiPaperReady - 0.26)))
    ctx.fillStyle = asciiGround
    ctx.fillRect(0, 0, width, height)
    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = 'source-over'
  }
}

// The canvas carries the grid that scene.js and gallery.js read: columns, rows, colors,
// letters, ink, tint, surface(progress), version, redraw, and cell { width, height, size,
// font, shadowGlyphs }. It fires 'redraw' after the web font arrives.
async function asciiPainting(work, container) {
  const sample = await asciiSample(work)

  const canvas = document.createElement('canvas')
  canvas.setAttribute('role', 'img')
  canvas.setAttribute('aria-label', work.alt)
  canvas.version = 0
  const ctx = canvas.getContext('2d')
  const ratio = 1 / work.aspect
  let lastKey
  let progress = 1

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
    const grid = { columns, rows, count: columns * rows, w, h }

    const colors = asciiSampleGrid(sample, grid)
    const tone = asciiToneMap(colors, grid, work.reservePaper)
    const field = asciiEdgeField(tone, grid)
    const atlas = asciiAtlas(cell)
    const { letters, amounts, delay } = asciiPickGlyphs(tone, field, grid, atlas.ramp, work.reservePaper)
    const tint = new ImageData(columns, rows)
    asciiTintCells(tint.data, colors, amounts, work.reservePaper)
    // Keep shadow effects visible even when a small grid has few solid marks.
    const shadowGlyphs = new Set([...atlas.ramp.slice(-3)].map(char => char.charCodeAt(0)))

    canvas.width = width
    canvas.height = height
    const ink = asciiRasterInk(letters, atlas, grid, width, height)
    const reveal = asciiMakeSurface(ctx, ink, tint, delay, width, height)
    // A redraw keeps the reveal where the running switch left it.
    function surface(next) {
      progress = next
      reveal(next)
    }
    surface(progress)

    Object.assign(canvas, {
      columns, rows, colors, letters, ink, tint: tint.data, surface, version: canvas.version + 1,
      cell: { ...cell, width: width / columns, height: height / rows, shadowGlyphs },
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
