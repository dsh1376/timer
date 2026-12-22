// Font glyphs must stay inside the OpenMono subset. Digits are left out, so the
// painting never reads as numbers beside the timer. Roughly light to dark; the atlas
// sorts them by measured ink.
const asciiRamp = '.:;!iI+=ctvxozCSanAO%MW#@'
// Marks the subset lacks, drawn as strokes. * is kept for the plum petals.
const asciiStrokes = '-/|\\_\'^"'
// The glyphs are always laid out for light paper. In the dark scheme the stylesheet
// inverts the glyph frame (invert, then rotate hue back), so the paper here is the
// inverse of --page and lands on --page after the filter. asciiReadGround refreshes
// both values when the scheme changes.
let asciiGround = '#f5f5f3'
let asciiDark = false
function asciiReadGround() {
  const page = getComputedStyle(document.documentElement).getPropertyValue('--page').trim()
  asciiDark = matchMedia('(prefers-color-scheme: dark)').matches
  const rgb = /^#[0-9a-f]{6}$/i.test(page) ? page.slice(1).match(/../g).map(h => parseInt(h, 16)) : null
  if (!rgb) return
  asciiGround = '#' + rgb.map(v => (asciiDark ? 255 - v : v).toString(16).padStart(2, '0')).join('')
}
asciiReadGround()
const asciiPaperReady = 0.78

const asciiColumn = 8
function asciiCellFor(width) {
  const size = Math.round(width * 1.25)
  return { width, height: Math.round(width * 1.75), size, font: `${size}px OpenMono, monospace` }
}

// Line segments in units of the font size, centred on the cell. The cell reaches
// 0.4 across and 0.7 down from its centre.
const asciiMarks = {
  '-': [[-0.27, 0, 0.27, 0]],
  '|': [[0, -0.36, 0, 0.36]],
  '/': [[-0.27, 0.36, 0.27, -0.36]],
  '\\': [[-0.27, -0.36, 0.27, 0.36]],
  '_': [[-0.3, 0.56, 0.3, 0.56]],
  "'": [[0, -0.6, 0, -0.34]],
  '^': [[-0.22, -0.3, 0, -0.58], [0, -0.58, 0.22, -0.3]],
  '"': [[-0.13, -0.6, -0.13, -0.36], [0.13, -0.6, 0.13, -0.36]],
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

// Each cell is matched by shape, not only by ink: it is split into asciiShape regions,
// 2 across and 3 down, and every glyph is measured in the same regions.
const asciiShape = [2, 3]

// Rasterize every glyph once in white and measure its ink per region. shapes holds one
// vector per glyph, each region scaled by the most any glyph puts there, so the
// darkest possible region scores 1. ramp lists the font glyphs from least to most ink.
function asciiRasterAtlas(cell) {
  const { width: w, height: h, size, font } = cell
  const chars = ' ' + asciiRamp + asciiStrokes + '*'
  const atlas = document.createElement('canvas')
  atlas.width = w * chars.length
  atlas.height = h
  const c = atlas.getContext('2d', { willReadFrequently: true })
  c.fillStyle = c.strokeStyle = 'white'
  c.font = font
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  ;[...chars].forEach((char, i) => asciiGlyph(c, char, (i + 0.5) * w, h / 2, size))
  const { data } = c.getImageData(0, 0, atlas.width, h)
  const [across, down] = asciiShape
  const regions = across * down
  // The * mark is drawn by the plum scene only, so it is not offered to the matcher.
  const picks = chars.length - 1
  const shapes = new Float32Array(picks * regions)
  for (let k = 0; k < picks; k++) {
    for (let y = 0; y < h; y++) {
      const region = Math.min(down - 1, Math.floor(y * down / h)) * across
      for (let x = 0; x < w; x++) {
        shapes[k * regions + region + Math.min(across - 1, Math.floor(x * across / w))] += data[(y * atlas.width + k * w + x) * 4 + 3]
      }
    }
  }
  const ink = Array.from({ length: picks }, (_, k) => shapes.subarray(k * regions, (k + 1) * regions).reduce((a, b) => a + b))
  for (let r = 0; r < regions; r++) {
    let top = 1
    for (let k = 0; k < picks; k++) top = Math.max(top, shapes[k * regions + r])
    for (let k = 0; k < picks; k++) shapes[k * regions + r] /= top
  }
  const order = [...asciiRamp].sort((a, b) => ink[chars.indexOf(a)] - ink[chars.indexOf(b)])
  return {
    atlas,
    slot: new Map([...chars].map((char, i) => [char, i])),
    codes: Uint8Array.from([...chars].slice(0, picks), char => char.charCodeAt(0)),
    shapes,
    ramp: order.join(''),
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
// With invert, ink follows brightness instead, for glyphs that the dark scheme shows
// light on dark.
function asciiToneMap(colors, { columns, rows, count, w, h }, reservePaper, invert) {
  const light = new Uint8Array(count)
  const histogram = new Uint32Array(256)
  for (let i = 0; i < count; i++) {
    const value = colors[4 * i] * 0.213 + colors[4 * i + 1] * 0.715 + colors[4 * i + 2] * 0.072
    light[i] = invert ? 255 - value : value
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

// Within a cell, lighten each region relative to the cell's darkest one, so an edge
// that crosses the cell comes out as a clean / \ _ or ' instead of a mid-tone glyph.
const asciiCrisp = 1.8

// Cells whose regions differ by less than this are flat tone.
const asciiFlat = 0.45

// One char code per cell, in three passes:
// 1. The ridge of each strong edge in the cell-sized tone map takes a contour mark, so
//    outlines stay one glyph wide and line art keeps its strokes.
// 2. A flat cell takes a glyph from the ink ramp; the tall cells would otherwise
//    favour tall glyphs.
// 3. Any other cell has an edge inside it and takes the glyph whose regional ink lies
//    nearest its own, found in a table of quantized shapes so each distinct shape is
//    searched once.
// amount is the cell's ink, for its colour. delay orders the reveal: contours and dark
// strokes surface first, highlights last.
function asciiMatchGlyphs(shade, { soft, edges, angles, edgeFloor }, { columns, rows, count }, { codes, shapes, ramp }, reservePaper) {
  const tones = ' ' + ramp
  const [across, down] = asciiShape
  const regions = across * down
  const fineColumns = columns * across
  const letters = new Uint8Array(count)
  const amounts = new Float64Array(count)
  const delay = new Float32Array(count)
  const levels = 8
  const found = new Int16Array(levels ** regions).fill(-1)
  const v = new Float32Array(regions)
  const threshold = reservePaper ? 0.15 : 0
  const strength = (col, row) => col < 0 || row < 0 || col >= columns || row >= rows ? 0 : edges[row * columns + col]
  for (let i = 0; i < count; i++) {
    const col = i % columns
    const row = (i - col) / columns
    const a = angles[i]
    const mark = a < 22.5 || a >= 157.5 ? '-' : a < 67.5 ? '/' : a < 112.5 ? '|' : '\\'
    const [dx, dy] = asciiAcross[mark]
    if (edges[i] >= edgeFloor && soft[i] > threshold / 2
      && edges[i] >= strength(col + dx, row + dy) && edges[i] > strength(col - dx, row - dy)) {
      letters[i] = mark.charCodeAt(0)
      amounts[i] = Math.max(soft[i], 0.45)
      delay[i] = 0.07
      continue
    }
    let top = 0
    let sum = 0
    let low = 1
    for (let r = 0; r < regions; r++) {
      let value = shade[(row * down + Math.floor(r / across)) * fineColumns + col * across + r % across]
      // Paper-reserving prints keep their light ground blank.
      if (reservePaper) value = asciiUnit((value - 0.15) / 0.85)
      v[r] = value
      sum += value
      top = Math.max(top, value)
      low = Math.min(low, value)
    }
    const amount = sum / regions
    amounts[i] = amount
    delay[i] = Math.max(0, 0.07 + 0.38 * (1 - amount) - 0.25 * (top - low))
    if (top - low < asciiFlat) {
      letters[i] = tones.charCodeAt(Math.round(amount ** 1.2 * (tones.length - 1)))
      continue
    }
    let key = 0
    for (let r = 0; r < regions; r++) {
      if (top > 0) v[r] = top * (v[r] / top) ** asciiCrisp
      key = key * levels + Math.min(levels - 1, Math.floor(v[r] * levels))
    }
    let best = found[key]
    if (best < 0) {
      let nearest = Infinity
      for (let k = 0; k < codes.length; k++) {
        let distance = 0
        for (let r = 0; r < regions; r++) {
          const d = shapes[k * regions + r] - v[r]
          distance += d * d
        }
        if (distance < nearest) {
          nearest = distance
          best = k
        }
      }
      found[key] = best
    }
    letters[i] = codes[best]
  }
  return { letters, amounts, delay }
}

// Glyph colour per cell into an RGBA buffer: the cell's own hue with its HSV
// saturation pushed toward full (grey stays grey), and its luminance set by the cell's
// ink. Light cells stay pale so highlights read as paper; dense cells go dark, but a
// saturated colour keeps full value so deep blues and reds do not turn black. Alpha is
// left for the reveal.
function asciiTintCells(data, colors, amounts, reservePaper) {
  const boost = reservePaper ? 2.5 : 4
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
    const goal = reservePaper ? 0.5 - 0.36 * amounts[i] : 0.62 - 0.44 * amounts[i]
    const value = 235 * Math.min(1, goal / light)
    data[4 * i] = pr * value
    data[4 * i + 1] = pg * value
    data[4 * i + 2] = pb * value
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
    const key = [columns, width, fontReady, asciiGround].join()
    if (key === lastKey) return
    lastKey = key
    const { width: w, height: h } = cell
    const rows = Math.max(1, Math.round(height / h))
    const grid = { columns, rows, count: columns * rows, w, h }

    const [across, down] = asciiShape
    const fine = { columns: columns * across, rows: rows * down, count: grid.count * across * down, w: w / across, h: h / down }

    // Prints keep their paper blank in both schemes; the dark scheme shows their ink light.
    const invert = asciiDark && !work.reservePaper
    const colors = asciiSampleGrid(sample, grid)
    const field = asciiEdgeField(asciiToneMap(colors, grid, work.reservePaper, invert), grid)
    const shade = asciiToneMap(asciiSampleGrid(sample, fine), fine, work.reservePaper, invert)
    const atlas = asciiAtlas(cell)
    const { letters, amounts, delay } = asciiMatchGlyphs(shade, field, grid, atlas, work.reservePaper)
    const tint = new ImageData(columns, rows)
    asciiTintCells(tint.data, colors, amounts, work.reservePaper)
    // Keep shadow effects visible even when a small grid has few solid marks. Shape
    // matching spreads dark cells over more glyphs, so take the darkest four.
    const shadowGlyphs = new Set([...atlas.ramp.slice(-4)].map(char => char.charCodeAt(0)))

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
