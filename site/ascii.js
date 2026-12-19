// The pixel painting: the original averaged down to one solid colour per square cell,
// laid on a paper ground. The file and its globals keep the ascii prefix of the earlier
// character mode; scene.js and gallery.js read them under these names.
// The paper is the page background, read from the stylesheet's --page, so it follows
// the light or dark scheme. asciiReadGround refreshes it when the scheme changes.
let asciiGround = '#f5f5f3'
function asciiReadGround() {
  asciiGround = getComputedStyle(document.documentElement).getPropertyValue('--page').trim() || asciiGround
}
asciiReadGround()
const asciiPaperReady = 0.78

// About 5 CSS pixels per cell.
const asciiColumn = 5
function asciiCellFor(width) {
  return { width, height: width, size: width }
}

// Pixel shapes the animation layer draws inside one cell: rectangles as [x, y, width,
// height] in units of the cell side, from the cell's top left. Any other name fills
// the whole cell.
const asciiMarks = {
  '.': [[0.3, 0.3, 0.4, 0.4]],
  ':': [[0.3, 0.3, 0.4, 0.4]],
  "'": [[0.3, 0, 0.4, 0.4]],
  '-': [[0, 0.3, 1, 0.4]],
  '_': [[0, 0.6, 1, 0.4]],
  '|': [[0.3, 0, 0.4, 1]],
  '/': [[0.5, 0, 0.5, 0.5], [0, 0.5, 0.5, 0.5]],
  '\\': [[0, 0, 0.5, 0.5], [0.5, 0.5, 0.5, 0.5]],
  '*': [[0.3, 0, 0.4, 1], [0, 0.3, 1, 0.4]],
  'o': [[0, 0, 1, 0.3], [0, 0.7, 1, 0.3], [0, 0.3, 0.3, 0.4], [0.7, 0.3, 0.3, 0.4]],
}
const asciiBlock = [[0, 0, 1, 1]]

// Fill one mark centred on (x, y) with the context's fill style. size is the cell side.
function asciiGlyph(c, char, x, y, size) {
  const left = x - size / 2
  const top = y - size / 2
  for (const [mx, my, mw, mh] of asciiMarks[char] ?? asciiBlock) {
    c.fillRect(left + mx * size, top + my * size, mw * size, mh * size)
  }
}

// One decoded sample per painting. The next slide prefetches its sample while the
// current one is on screen, so a turn only pays for the pixel grid.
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

// The pipeline below turns one sample into a pixel grid. Each stage reads and writes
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

// Darkness per cell, 0 for paper and 1 for black. Levels stretch the light ground of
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
  const high = level(reservePaper ? 0.9 : 0.99)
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

// The share of cells, darkest first, that the animation layer treats as shade.
const asciiShadeShare = 0.1

// Label every cell for the animation layer, which reads the labels as letters: a contour
// mark - / | \ on the ridge of each strong edge, '@' for the darkest cells
// (cell.shadowGlyphs), and '#' for any other cell. Every cell is filled, even the
// paper of a print, so the page shows through only while the painting appears or its
// cells scatter; no cell is ' '. amount is the cell's darkness, for its colour. delay
// orders the reveal: contours and dark cells surface first, highlights last.
function asciiLabelCells(tone, { soft, edges, angles, edgeFloor }, { columns, rows, count }) {
  const letters = new Uint8Array(count).fill(35)
  const amounts = new Float64Array(count)
  const delay = new Float32Array(count)
  const histogram = new Uint32Array(256)
  const strength = (col, row) => col < 0 || row < 0 || col >= columns || row >= rows ? 0 : edges[row * columns + col]
  for (let i = 0; i < count; i++) {
    const amount = tone[i]
    amounts[i] = amount
    histogram[Math.round(amount * 255)]++
    const col = i % columns
    const row = (i - col) / columns
    const a = angles[i]
    const mark = a < 22.5 || a >= 157.5 ? '-' : a < 67.5 ? '/' : a < 112.5 ? '|' : '\\'
    const [dx, dy] = asciiAcross[mark]
    const ridge = edges[i] >= edgeFloor
      && edges[i] >= strength(col + dx, row + dy) && edges[i] > strength(col - dx, row - dy)
    if (ridge) letters[i] = mark.charCodeAt(0)
    delay[i] = ridge ? 0.07 : 0.07 + 0.38 * (1 - amount)
  }
  let shade = 255
  for (let seen = histogram[255]; shade > 0 && seen < count * asciiShadeShare; seen += histogram[--shade]);
  for (let i = 0; i < count; i++) {
    if (letters[i] === 35 && amounts[i] * 255 >= shade - 0.5) letters[i] = 64
  }
  return { letters, amounts, delay }
}

// How far a cell's luminance follows the stretched tone map rather than the original.
const asciiStretch = 0.6

// Colour per cell into an RGBA buffer: the cell's own hue with its HSV saturation pushed
// toward full (grey stays grey), and its luminance mixed from its stretched darkness and
// the original, so light and dark separate further without recolouring the painting. A
// saturated colour keeps full value, so deep blues and reds do not turn black. Alpha is
// left for the reveal.
function asciiTintCells(data, colors, amounts, reservePaper) {
  const boost = reservePaper ? 1.5 : 1.7
  for (let i = 0; i < amounts.length; i++) {
    const r = colors[4 * i]
    const g = colors[4 * i + 1]
    const b = colors[4 * i + 2]
    const top = Math.max(r, g, b, 1)
    const spread = top - Math.min(r, g, b)
    const saturation = 1 - (1 - spread / top) ** boost
    // The colour at full value, 0 to 1 per channel.
    const pure = c => 1 - (spread > 0 ? saturation * (top - c) / spread : 0)
    const pr = pure(r)
    const pg = pure(g)
    const pb = pure(b)
    const light = pr * 0.213 + pg * 0.715 + pb * 0.072
    const original = 1 - (r * 0.213 + g * 0.715 + b * 0.072) / 242
    const goal = 0.93 - 0.85 * (asciiStretch * amounts[i] + (1 - asciiStretch) * asciiUnit(original))
    const value = 255 * Math.min(1, goal / light)
    data[4 * i] = pr * value
    data[4 * i + 1] = pg * value
    data[4 * i + 2] = pb * value
  }
  return data
}

// The shared cell mask: every cell as a white square whose edges snap to device
// pixels, so neighbours meet without seams or overlaps. The animation layer reuses it.
function asciiRasterInk({ columns, rows, count }, width, height) {
  const dx = width / columns
  const dy = height / rows
  const ink = document.createElement('canvas')
  ink.width = width
  ink.height = height
  const inkCtx = ink.getContext('2d')
  inkCtx.fillStyle = 'white'
  for (let i = 0; i < count; i++) {
    const col = i % columns
    const row = (i - col) / columns
    const x = Math.round(col * dx)
    const y = Math.round(row * dy)
    inkCtx.fillRect(x, y, Math.round((col + 1) * dx) - x, Math.round((row + 1) * dy) - y)
  }
  return ink
}

// Cell opacity at a point of its own fade, 0 to 1. Ink soaks into paper like a
// critically damped spring: a soft start, a quick rise, and a slow landing that never
// passes full strength. Divide by the end value so the fade still ends at exactly 1.
const asciiSoakRate = 0.8
const asciiSoakEnd = springSettle(1, asciiSoakRate, 1)
const asciiSoak = s => s <= 0 ? 0 : s >= 1 ? 1 : springSettle(s, asciiSoakRate, 1) / asciiSoakEnd

// Draw the grid at a reveal progress from 0 (empty) to 1 (fully drawn). The cells appear
// one by one. The paper fades in as one sheet and covers the original by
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
// shadowGlyphs }.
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
    // Match the display independently of the grid so CSS does not stretch every cell.
    const width = Math.max(1, Math.min(3840, Math.round(available * devicePixelRatio)))
    const height = Math.max(1, Math.round(width * ratio))
    const target = Math.max(64, Math.round(available / asciiColumn))
    const columns = Math.max(1, Math.min(sample.width, Math.floor(width / 4), target))
    const key = [columns, width, asciiGround].join()
    if (key === lastKey) return
    lastKey = key
    const cell = asciiCellFor(Math.round(width / columns))
    const rows = Math.max(1, Math.round(height / cell.height))
    const grid = { columns, rows, count: columns * rows, w: cell.width, h: cell.height }

    const colors = asciiSampleGrid(sample, grid)
    const tone = asciiToneMap(colors, grid, work.reservePaper)
    const field = asciiEdgeField(tone, grid)
    const { letters, amounts, delay } = asciiLabelCells(tone, field, grid)
    const tint = new ImageData(columns, rows)
    asciiTintCells(tint.data, colors, amounts, work.reservePaper)

    canvas.width = width
    canvas.height = height
    const ink = asciiRasterInk(grid, width, height)
    const reveal = asciiMakeSurface(ctx, ink, tint, delay, width, height)
    // A redraw keeps the reveal where the running switch left it.
    function surface(next) {
      progress = next
      reveal(next)
    }
    surface(progress)

    Object.assign(canvas, {
      columns, rows, colors, letters, ink, tint: tint.data, surface, version: canvas.version + 1,
      cell: { width: width / columns, height: height / rows, size: width / columns, shadowGlyphs: new Set([64]) },
    })
  }

  canvas.redraw = draw
  draw()
  return canvas
}
