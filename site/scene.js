// Veil noise depends only on the veil's index, so every moon scene shares the tables.
const moonVeilTables = []

// Coordinates follow the uncropped painting on a 1000 × 1000 grid.
function createScene(layer, media, id) {
  const ctx = layer.getContext('2d')
  const img = media.querySelector('img')
  // Draw from the bitmap gallery.js decoded off the main thread while it matches the
  // file on screen. A first canvas draw of the <img> itself decodes it again (30–40 ms).
  let art = img
  let sample = media.sample ?? img
  const { sin, cos, PI } = Math
  const tau = 2 * PI
  const unit = n => Math.max(0, Math.min(1, n))
  const fract = n => n - Math.floor(n)
  // Stable seeds keep both sides of a mode switch in phase.
  const seed = i => fract(sin(i * 127.1 + 311.7) * 43758.5453)
  // A context to read mask pixels from source. A software canvas decodes the full-size
  // painting again (about 70 ms), so the painting is read through a GPU canvas with
  // high-quality smoothing: a few ms, within a level or two of the software result.
  // Small sources such as the glyph grid stay on the exact, cheaper software path.
  function readContext(canvas, source) {
    if (!img || source !== art) return canvas.getContext('2d', { willReadFrequently: true })
    const c = canvas.getContext('2d')
    c.imageSmoothingQuality = 'high'
    return c
  }
  const count = { plum: 6 }[id] || 0
  const particles = Array.from({ length: count }, (_, i) => ({
    delay: seed(i), depth: seed(i + 200), speed: seed(i + 600),
  }))

  // Each scattered glyph is a mass on a spring anchored at its home cell, in device pixels.
  const scattered = new Map()
  let pointer, aim, lastMotion
  let patches, lastSource
  function resize() {
    // A srcset swap clears naturalWidth for a moment. Wait for the load event rather
    // than laying out a zero-size layer.
    if (img && (!img.naturalWidth || !img.naturalHeight)) return false
    const ratio = img ? img.naturalHeight / img.naturalWidth : media.height / media.width
    const width = Math.max(layer.parentElement.clientWidth, layer.parentElement.clientHeight / ratio)
    // Match the screen, up to the width of the chosen image file (named <id>-<width>.avif)
    // and at most 3840 pixels. Past the source width, upscaling adds no detail.
    const file = Number(img?.currentSrc.match(/-(\d+)\.avif$/)?.[1])
    const pixels = img ? Math.max(1, Math.min(3840, file || 3840, Math.ceil(width * devicePixelRatio))) : media.width
    const source = img ? img.currentSrc : media.version
    // The visible crop can change even when the canvas resolution stays the same.
    if (pointer) pointer = { x: pointer.x, y: pointer.y, time: pointer.time }
    if (patches && layer.width === pixels && lastSource === source) return false
    lastSource = source
    art = img && media.bitmap && media.bitmapSource === img.currentSrc ? media.bitmap : img
    sample = media.sample ?? art
    scattered.clear()
    aim = null
    layer.width = pixels
    layer.height = Math.round(pixels * ratio)
    ctx.setTransform(layer.width / 1000, 0, 0, layer.height / 1000, 0, 0)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    patches = []
    return true
  }

  // Sample the most recent mouse position once per frame, even on high-rate mice.
  function hover(event) {
    if (pointer && pointer.x === event.clientX && pointer.y === event.clientY) return
    pointer = { x: event.clientX, y: event.clientY, time: event.timeStamp }
  }

  function leave() {
    pointer = null
    aim = null
  }

  // Underdamped, so a released glyph overshoots its cell and wobbles a little.
  const scatterOmega = 2 * PI * 2.6
  const scatterStiffness = scatterOmega ** 2
  const scatterDamping = 2 * 0.5 * scatterOmega
  // How strongly a glyph is dragged along the pointer's motion, per second.
  const scatterDrag = 10

  // Map the latest pointer sample to layer pixels, start springs for the glyphs under it,
  // and kick them along a swipe. The kick grows with the square of the speed, as air
  // drag does, so a fast swipe flings glyphs further than a slow pass over the same path.
  function scatter() {
    // Undo object-fit: cover and the painting's focus offset before picking cells.
    const rect = media.getBoundingClientRect()
    const scale = Math.max(rect.width / media.width, rect.height / media.height)
    const [fx, fy] = getComputedStyle(media).objectPosition.split(' ').map(parseFloat)
    const { columns, rows, letters, cell, tint } = media
    const x = (pointer.x - rect.left + (media.width * scale - rect.width) * fx / 100) / scale
    const y = (pointer.y - rect.top + (media.height * scale - rect.height) * fy / 100) / scale
    let vx = 0
    let vy = 0
    let span = 0
    let boost = 0
    if (aim && pointer.time > aim.time) {
      const gap = (pointer.time - aim.time) / 1000
      // A move after a long rest is a slow move. Cap the speed of a jump between samples.
      span = Math.min(gap, 1 / 30)
      const speed = Math.hypot(x - aim.x, y - aim.y) / gap
      const limit = Math.min(1, 400 * cell.width / Math.max(speed, 1e-9)) / gap
      vx = (x - aim.x) * limit
      vy = (y - aim.y) * limit
      boost = Math.min(Math.hypot(vx, vy) / (80 * cell.width), 2.5)
    }
    aim = { x, y, time: pointer.time }
    const radius = 7 * cell.width
    const left = Math.max(0, Math.floor((x - radius) / cell.width))
    const top = Math.max(0, Math.floor((y - radius) / cell.height))
    const right = Math.min(columns, Math.ceil((x + radius) / cell.width))
    const bottom = Math.min(rows, Math.ceil((y + radius) / cell.height))
    for (let row = top; row < bottom; row++) {
      for (let col = left; col < right; col++) {
        const i = row * columns + col
        if (letters[i] === 32) continue
        let p = scattered.get(i)
        const dx = (col + 0.5) * cell.width + (p ? p.x.x : 0) - x
        const dy = (row + 0.5) * cell.height + (p ? p.y.x : 0) - y
        const distance = Math.hypot(dx, dy)
        if (distance >= radius) continue
        if (!p) {
          const rgb = tint.subarray(4 * i, 4 * i + 3)
          p = { col, row, char: String.fromCharCode(letters[i]), color: 'rgb(' + rgb.join(',') + ')', x: { x: 0, v: 0 }, y: { x: 0, v: 0 } }
          scattered.set(i, p)
        }
        const kick = scatterDrag * span * boost * (1 - distance / radius) ** 2
        p.x.v += vx * kick
        p.y.v += vy * kick
      }
    }
  }

  function drawScatter() {
    const now = performance.now()
    // A hidden tab or a long frame must not fling glyphs.
    const dt = Math.min(scattered.size ? now - lastMotion : 16, 50) / 1000
    lastMotion = now
    if (pointer && !pointer.done) {
      pointer.done = true
      scatter()
    }
    const { width: w, height: h, font, size } = media.cell
    const radius = 7 * w
    const reach = 4 * w
    ctx.save()
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.font = font
    ctx.fillStyle = asciiGround
    // Clear the old positions together so one cell cannot erase a neighbour in flight.
    for (const [i, p] of scattered) {
      // The pointer repels while it stays, falling off with distance, so a resting
      // pointer holds the glyphs open. The force enters as a shift of the anchor.
      let px = 0
      let py = 0
      if (pointer && aim) {
        const dx = (p.col + 0.5) * w + p.x.x - aim.x
        const dy = (p.row + 0.5) * h + p.y.x - aim.y
        const distance = Math.hypot(dx, dy)
        if (distance < radius) {
          const push = 4 * w * (1 - distance / radius) ** 2
          px = distance ? push * dx / distance : push
          py = distance ? push * dy / distance : 0
        }
      }
      springStep(p.x, px, dt, scatterStiffness, scatterDamping)
      springStep(p.y, py, dt, scatterStiffness, scatterDamping)
      // Stop at the cap and drop the outward speed, as if on a tether.
      const offset = Math.hypot(p.x.x, p.y.x)
      if (offset > reach) {
        const ux = p.x.x / offset
        const uy = p.y.x / offset
        p.x.x = ux * reach
        p.y.x = uy * reach
        const out = p.x.v * ux + p.y.v * uy
        if (out > 0) {
          p.x.v -= out * ux
          p.y.v -= out * uy
        }
      }
      p.moving = Math.max(Math.abs(p.x.x), Math.abs(p.y.x)) >= 0.5
      const still = Math.hypot(p.x.v, p.y.v) < 0.5 * scatterOmega
      if (!p.moving) {
        if (still && Math.hypot(px, py) < 0.5) scattered.delete(i)
        continue
      }
      const x = Math.round(p.col * w)
      const y = Math.round(p.row * h)
      ctx.fillRect(x, y, Math.round((p.col + 1) * w) - x, Math.round((p.row + 1) * h) - y)
    }
    // Centre odd-width strokes on pixels.
    const half = Math.round(size * 0.09) % 2 / 2
    for (const p of scattered.values()) {
      if (!p.moving) continue
      ctx.fillStyle = ctx.strokeStyle = p.color
      const x = Math.round((p.col + 0.5) * w + p.x.x)
      const y = Math.round((p.row + 0.5) * h + p.y.x)
      asciiGlyph(ctx, p.char, p.char === '|' ? x + half : x, p.char === '-' ? y + half : y, size)
    }
    ctx.restore()
  }

  // The palette is transparent outside the moving cells. Apply it directly to
  // the shared glyph mask on the empty scene layer before adding other marks.
  function tintGlyphs(image) {
    const palette = patches.palette ??= Object.assign(document.createElement('canvas'), {
      width: media.columns, height: media.rows,
    })
    palette.getContext('2d').putImageData(image, 0, 0)
    ctx.save()
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.drawImage(media.ink, 0, 0)
    ctx.globalCompositeOperation = 'source-in'
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(palette, 0, 0, layer.width, layer.height)
    ctx.restore()
  }

  // ==== cypresses ====
  // The brightest tone of a cell's own hue, with some white, as paint in full light.
  function cypressesLift(r, g, b, white) {
    const gray = (r + g + b) / 3
    const rgb = [r, g, b].map(v => Math.max(0, gray + (v - gray) * 1.45))
    const top = Math.max(...rgb, 1)
    return rgb.map(v => Math.round(255 * (v / top * (1 - white) + white)))
  }

  // The existing glyphs, recoloured cell by cell. Light drawn through this canvas
  // changes only glyphs that are already there, so the grid never moves. Sunday uses it too.
  function cypressesLitInk(tint) {
    const { columns, rows, colors, letters } = media
    const cells = new ImageData(columns, rows)
    for (let i = 0; i < columns * rows; i++) {
      if (letters[i] === 32) continue
      const col = i % columns
      const x = (col + 0.5) * 1000 / columns
      const y = ((i - col) / columns + 0.5) * 1000 / rows
      const rgba = tint(colors[4 * i], colors[4 * i + 1], colors[4 * i + 2], x, y)
      if (!rgba) continue
      cells.data.set(rgba.slice(0, 3), 4 * i)
      cells.data[4 * i + 3] = rgba[3] ?? 255
    }
    const grid = document.createElement('canvas')
    grid.width = columns
    grid.height = rows
    grid.getContext('2d').putImageData(cells, 0, 0)
    const lit = document.createElement('canvas')
    lit.width = layer.width
    lit.height = layer.height
    const c = lit.getContext('2d')
    c.drawImage(media.ink, 0, 0, lit.width, lit.height)
    c.globalCompositeOperation = 'source-in'
    c.imageSmoothingEnabled = false
    c.drawImage(grid, 0, 0, lit.width, lit.height)
    return lit
  }

  // Cells that pass `test`, with their place in grid units and in layer pixels.
  function cypressesCells(test) {
    const { columns, rows, colors, letters, cell } = media
    const list = []
    for (let i = 0; i < columns * rows; i++) {
      const col = i % columns
      const row = (i - col) / columns
      const x = (col + 0.5) * 1000 / columns
      const y = (row + 0.5) * 1000 / rows
      const extra = test(colors[4 * i], colors[4 * i + 1], colors[4 * i + 2], x, y, letters[i], i)
      if (!extra) continue
      list.push({ ...extra, i, x, y, left: col * cell.width, top: row * cell.height })
    }
    return list
  }

  // Cover the old glyph with paper before drawing its replacement.
  function cypressesMarks(list, char, color, amount) {
    const { width: w, height: h, size } = media.cell
    ctx.save()
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.font = size + 'px OpenMono, monospace'
    for (const cell of list) {
      const a = amount(cell)
      if (a < 0.02) continue
      ctx.globalAlpha = Math.min(1, a)
      ctx.fillStyle = asciiGround
      ctx.fillRect(cell.left, cell.top, w, h)
      ctx.fillStyle = ctx.strokeStyle = color
      asciiGlyph(ctx, char, cell.left + w / 2, cell.top + h / 2, size)
    }
    ctx.restore()
  }

  // A damped spring pushed by a gust that lasts `width` seconds, as a function of the
  // time since the gust began, scaled so its first swing peaks at 1. A push that takes
  // time starts the motion smoothly, where a kick would jerk it.
  function cypressesPush(frequency, damping, width) {
    const response = age => springSettle(age, frequency, damping) - springSettle(age - width, frequency, damping)
    let peak = 0
    for (let k = 1; k <= 400; k++) peak = Math.max(peak, response(k / 400 / frequency))
    return age => response(age) / peak
  }

  // Two trains of gusts cross the field from right to left, each at its own speed.
  // A front still rings behind it when the next one starts, so the three before it
  // come too, which the slow tree needs; anything older has died away, and the loop
  // has no seam.
  function cypressesFronts(t) {
    const list = []
    for (const [period, offset, salt] of [[8.3, 0, 0], [13.1, 0.55, 50]]) {
      const q = t / period + offset
      const k = Math.floor(q)
      for (let back = 0; back < 4; back++) {
        list.push([1350 - 1800 * (q - k + back), 0.5 + 0.5 * seed(k - back + salt), 1800 / period])
      }
    }
    return list
  }

  // A stalk struck by a front: it bends, springs back past upright a little and settles.
  // `age` is the time since the front reached it.
  const cypressesStalk = cypressesPush(0.55, 0.6, 0.2)
  function cypressesBend(age) {
    return age > 0 && age < 4 ? cypressesStalk(age) : 0
  }

  // Fronts lie across the field in perspective: nearer wheat is reached a little later.
  // Pass `fronts` when calling per cell, so they are computed once per frame.
  function cypressesGust(x, y, t, fronts = cypressesFronts(t)) {
    const s = x + 0.45 * (y - 850)
    let sum = 0
    for (const [front, strength, speed] of fronts) sum += strength * cypressesBend((s - front) / speed)
    return Math.min(1, sum)
  }

  // The tree is heavier than the wheat. It takes each gust late, leans left from the
  // tip and swings back slowly; a faint sway never stops.
  const cypressesTrunk = cypressesPush(0.2, 0.3, 0.6)
  function cypressesLean(t) {
    let sum = 0
    for (const [front, strength, speed] of cypressesFronts(t)) sum += strength * cypressesTrunk((858 - front) / speed - 0.3)
    return -4.5 * sum + 0.8 * sin(t * 0.57)
  }

  // How far the curls have wound, about -1 to 1. Every 4.75 s they are let go toward the
  // other side and swing there like a spring, a little past it and back. The cycle
  // before still settles at the start of this one, so its tail is summed too.
  function cypressesWind(t) {
    const q = t / 9.5
    const k = Math.floor(q)
    let w = 0
    for (let c = k - 1; c <= k; c++) {
      const age = (q - c) * 9.5
      w += springSettle(age, 0.24, 0.65) - springSettle(age - 4.75, 0.24, 0.65)
    }
    return 2 * w - 1
  }

  // Swirls of sky: centre and radius in grid units, and the sense of each curl.
  const cypressesCurls = [[420, 250, 85, 1], [720, 85, 95, -1], [625, 395, 68, 1], [712, 420, 50, -1], [50, 185, 65, 1]]

  // Nested discs of one curl. Inner discs turn further and a little earlier, so the curl
  // winds and unwinds about its own eye. Discs stay round on screen.
  function cypressesCurl(x, y, r) {
    const sx = layer.width / 1000
    const sy = layer.height / 1000
    return [1, 0.72, 0.46, 0.24].map(f => {
      const R = Math.ceil(r * f * sx)
      const tile = document.createElement('canvas')
      tile.width = tile.height = 2 * R
      const c = tile.getContext('2d')
      c.drawImage(art, R - x * sx, R - y * sy, layer.width, layer.height)
      const mask = c.createRadialGradient(R, R, 0, R, R, R)
      mask.addColorStop(0.6, 'black')
      mask.addColorStop(1, 'transparent')
      c.globalCompositeOperation = 'destination-in'
      c.fillStyle = mask
      c.fillRect(0, 0, 2 * R, 2 * R)
      return { tile, R }
    })
  }

  // The wheat in one piece, sheared so that each column runs along a gust front.
  // A warmer copy shows the stalks turning their light side to the wind.
  function cypressesWheat() {
    const sx = layer.width / 1000
    const sy = layer.height / 1000
    const y0 = Math.round(690 * sy)
    const height = layer.height - y0
    const lean = 0.45 * sx / sy
    const tiles = [0, 1].map(warm => {
      const tile = document.createElement('canvas')
      tile.width = Math.ceil(layer.width + lean * height)
      tile.height = height
      const c = tile.getContext('2d')
      c.setTransform(1, 0, lean, 1, 0, 0)
      c.drawImage(art, 0, -y0, layer.width, layer.height)
      c.setTransform(1, 0, 0, 1, 0, 0)
      if (warm) {
        c.globalCompositeOperation = 'screen'
        c.fillStyle = 'rgb(70,52,16)'
        c.fillRect(0, 0, tile.width, height)
      }
      // Fade into the olive trees above the field and leave the path below it still.
      const fade = c.createLinearGradient(0, 0, 0, height)
      fade.addColorStop(0, 'transparent')
      fade.addColorStop(50 / 310, 'black')
      fade.addColorStop(255 / 310, 'black')
      fade.addColorStop(295 / 310, 'transparent')
      c.globalCompositeOperation = 'destination-in'
      c.fillStyle = fade
      c.fillRect(0, 0, tile.width, height)
      return tile
    })
    const paints = tiles.map(tile => ctx.createPattern(tile, 'no-repeat'))
    return { paints, width: tiles[0].width, y0, height, lean, step: Math.max(2, Math.round(layer.width / 300)) }
  }

  // The cypresses with a narrow margin of sky. Where the tree leans away from its
  // painted edge, the margin covers that edge.
  function cypressesTree() {
    const sx = layer.width / 1000
    const sy = layer.height / 1000
    // Width and height are multiples of the 4-unit sample, so the mask maps exactly onto the tile.
    const [x0, width, height] = [735, 232, 720]
    const cols = width / 4
    const rows = height / 4
    const small = document.createElement('canvas')
    small.width = cols
    small.height = rows
    const s = readContext(small, sample)
    s.drawImage(sample, -x0 / 4, 0, 250, rows * 1000 / height)
    const { data } = s.getImageData(0, 0, cols, rows)
    const shape = new ImageData(cols, rows)
    for (let i = 0; i < cols * rows; i++) {
      const r = data[4 * i]
      const g = data[4 * i + 1]
      const b = data[4 * i + 2]
      if (g > r * 1.05 && g > b * 0.9 && r * 0.213 + g * 0.715 + b * 0.072 < 85) shape.data[4 * i + 3] = 255
    }
    const tree = document.createElement('canvas')
    tree.width = cols
    tree.height = rows
    tree.getContext('2d').putImageData(shape, 0, 0)
    // Widen the shape by 12 units so the margin outlasts the strongest lean.
    const halo = document.createElement('canvas')
    halo.width = cols
    halo.height = rows
    const h = halo.getContext('2d')
    for (let dy = -3; dy <= 3; dy++) {
      for (let dx = -3; dx <= 3; dx++) if (dx * dx + dy * dy <= 10) h.drawImage(tree, dx, dy)
    }
    const tile = document.createElement('canvas')
    tile.width = Math.round(width * sx)
    tile.height = Math.round(height * sy)
    const c = tile.getContext('2d')
    c.drawImage(art, -Math.round(x0 * sx), 0, layer.width, layer.height)
    c.globalCompositeOperation = 'destination-in'
    c.imageSmoothingQuality = 'high'
    c.drawImage(halo, 0, 0, tile.width, tile.height)
    const sides = c.createLinearGradient(0, 0, tile.width, 0)
    sides.addColorStop(0, 'transparent')
    sides.addColorStop(0.08, 'black')
    sides.addColorStop(0.92, 'black')
    sides.addColorStop(1, 'transparent')
    c.fillStyle = sides
    c.fillRect(0, 0, tile.width, tile.height)
    return { paint: ctx.createPattern(tile, 'no-repeat'), width: tile.width, height: tile.height, left: Math.round(x0 * sx) }
  }

  // A soft spiral of light with two arms, to turn slowly through the glyphs of a curl.
  function cypressesSpiral(sense) {
    const n = 96
    const data = new ImageData(n, n)
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const u = (i + 0.5) / n * 2 - 1
        const v = (j + 0.5) / n * 2 - 1
        const r = Math.hypot(u, v)
        if (r >= 1) continue
        const arm = (0.5 + 0.5 * cos(2 * (Math.atan2(v, u) - 2.6 * sense * r))) ** 3
        data.data[4 * (j * n + i) + 3] = 255 * arm * sin(PI * r) ** 1.5
      }
    }
    const tile = document.createElement('canvas')
    tile.width = tile.height = n
    tile.getContext('2d').putImageData(data, 0, 0)
    return tile
  }

  // The first forward swing of a stalk over time, for light in the wheat glyphs. A front
  // stretches it along the field by its own speed. The recoil bends the stalk away
  // from the wind and turns its dark side up, so it adds no light.
  let cypressesSwing = 0.05
  while (cypressesBend(cypressesSwing) > 0) cypressesSwing += 0.01
  function cypressesProfile() {
    const tile = document.createElement('canvas')
    tile.width = 256
    tile.height = 1
    const data = new ImageData(256, 1)
    for (let i = 0; i < 256; i++) data.data[4 * i + 3] = 255 * cypressesBend((i + 0.5) / 256 * cypressesSwing)
    tile.getContext('2d').putImageData(data, 0, 0)
    return tile
  }

  function cypressesOriginal(t) {
    const sx = layer.width / 1000
    const sy = layer.height / 1000
    patches[0] ??= cypressesCurls.map(([x, y, r]) => cypressesCurl(x, y, r))
    cypressesCurls.forEach(([x, y, , sense], n) => {
      patches[0][n].forEach(({ tile, R }, k) => {
        ctx.save()
        ctx.setTransform(1, 0, 0, 1, x * sx, y * sy)
        ctx.rotate(sense * (0.03 + 0.015 * k) * cypressesWind(t + (2.1 * n - 0.5 * k) * 9.5 / tau))
        ctx.drawImage(tile, -R, -R)
        ctx.restore()
      })
    })

    // Each sheared column carries one value of the gust. The near wheat is pushed further.
    const { paints, width, y0, height, lean, step } = patches[1] ??= cypressesWheat()
    const fronts = cypressesFronts(t)
    ctx.save()
    // Draw all stalks before their highlights to bind each texture only once.
    for (let warm = 0; warm < paints.length; warm++) {
      ctx.fillStyle = paints[warm]
      for (let u = 0; u < width; u += step) {
        const f = cypressesGust((u + step / 2) / sx, 690, t, fronts)
        // Recoiling stalks lean back with the wind behind them, but show no light side.
        if (warm ? f < 0.04 : Math.abs(f) < 0.004) continue
        const gust = f * (1 + 0.18 * sin(t * 3.4 - u / sx * 0.05))
        const top = 0.9 * sx * gust
        const depth = 4.4 / 266 * sx / sy * gust
        ctx.setTransform(1, 0, -lean - depth, 1 + 0.3 * depth, -top, y0 + 0.3 * top)
        if (warm) ctx.globalAlpha = 0.6 * f
        ctx.fillRect(u, 0, Math.min(step, width - u), height)
      }
    }
    ctx.restore()

    const tree = patches[2] ??= cypressesTree()
    const tip = cypressesLean(t)
    ctx.save()
    ctx.fillStyle = tree.paint
    for (let y = 0; y < tree.height; y += 3) {
      const d = tip * sx * (1 - (y + 1.5) / tree.height) ** 1.8
      if (Math.abs(d) < 0.05) break
      ctx.setTransform(1, 0, 0, 1, tree.left + d, 0)
      ctx.fillRect(0, y, tree.width, 3)
    }
    ctx.restore()
  }

  function cypressesAscii(t) {
    patches[0] ??= cypressesLitInk((r, g, b) => [...cypressesLift(r, g, b, 0.3), 255])
    patches[1] ??= [cypressesSpiral(-1), cypressesSpiral(1)]
    patches[2] ??= cypressesProfile()
    const lean = cypressesLean(t)
    const stir = unit(-lean / 7)
    // This is the first pass, so the scene layer itself can hold the light mask.
    ctx.save()
    // Light winds slowly round each curl of sky.
    const round = layer.width / layer.height
    cypressesCurls.forEach(([x, y, r, sense], n) => {
      ctx.save()
      ctx.translate(x, y)
      ctx.scale(1, round)
      ctx.rotate(sense * (t * tau / 36 + 0.15 * cypressesWind(t + 2.1 * n * 9.5 / tau)) + n)
      ctx.globalAlpha = 0.5
      ctx.drawImage(patches[1][sense > 0 ? 1 : 0], -r, -r, 2 * r, 2 * r)
      ctx.restore()
    })
    // The gust front lights the wheat as it crosses.
    const fronts = cypressesFronts(t)
    for (const [front, strength, speed] of fronts) {
      const length = speed * cypressesSwing
      if (front + length < -150) continue
      ctx.save()
      ctx.transform(length / 256, 0, -0.45, 1, front + 0.45 * 850, 0)
      ctx.globalAlpha = 0.8 * strength
      ctx.drawImage(patches[2], 0, 690, 256, 310)
      ctx.restore()
    }
    // The tree stirs from the top down when the gust reaches it.
    if (stir > 0.01) {
      ctx.globalAlpha = 0.55 * stir
      ctx.drawImage(patches[2], 0, 0, 256, 1, 760, 0, 190, 700)
    }
    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = 'source-in'
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.drawImage(patches[0], 0, 0)
    ctx.restore()

    // Stalks bend into \ marks at the crest of each gust; the cypress tip leans the same way.
    patches[3] ??= cypressesCells((r, g, b, x, y, letter, i) => y > 705 && r > b * 1.35 && r > g * 0.8 && letter !== 32 && seed(i) < 0.3 && {})
    // Only the outline of the tree tilts: its | and / marks, beside dark green cells.
    const { colors } = media
    const foliage = j => colors[4 * j + 1] > colors[4 * j] * 1.05 && colors[4 * j + 1] > colors[4 * j + 2] * 0.9
      && 0.213 * colors[4 * j] + 0.715 * colors[4 * j + 1] + 0.072 * colors[4 * j + 2] < 85
    patches[4] ??= cypressesCells((r, g, b, x, y, letter, i) => x > 740 && x < 960 && y < 600 && (letter === 124 || letter === 47)
      && [-2, -1, 0, 1, 2].some(d => foliage(i + d)) && { height: (1 - y / 600) ** 1.5 })
    // Each cell flips at its own threshold and the flip is short, so few cells are caught halfway.
    cypressesMarks(patches[3], '\\', '#b18132', cell => 6 * (cypressesGust(cell.x, cell.y, t, fronts) - 0.5 - 0.3 * seed(cell.i + 5)))
    cypressesMarks(patches[4], '\\', '#4e804f', cell => 6 * (1.3 * stir * cell.height - 0.15 - 0.2 * seed(cell.i + 6)))
  }

  function cypresses(t) {
    if (img) cypressesOriginal(t)
    else cypressesAscii(t)
  }

  // ==== sunday ====
  // Gusts in the canopy, felt a moment later further right. Each branch is a damped
  // spring of its own stiffness: a gust pushes it, and it swings and rings down. Older
  // gusts have died away, so leaving them out leaves no seam.
  const sundayBoughs = [0, 1, 2, 3].map(n => cypressesPush(0.24 + 0.033 * n, 0.22, 0.9))
  function sundayBreeze(x, t, i) {
    const local = t - x / 140
    const k = Math.floor(local / 5.5)
    const bough = sundayBoughs[Math.floor(4 * seed(i + 40))]
    let sway = 0
    for (let g = k - 3; g <= k; g++) sway += (0.45 + 0.55 * seed(g + 700)) * bough(local - (g + 0.6 * seed(g + 730)) * 5.5)
    // Leaves still flutter a little between gusts.
    return 0.75 * sway + 0.25 * sin(t * 1.97 - x * 0.015 + 2 * i)
  }

  // Light through the leaves: [x, y, rx, ry] in grid units. Sun lands in the shade and
  // leaf shadow crosses the sunny lawn. A mask of the lawn keeps both off the figures.
  const sundaySun = [[470, 705, 42, 12], [560, 765, 34, 10], [430, 935, 48, 13], [610, 955, 40, 11], [160, 955, 52, 13],
    [745, 700, 30, 9], [950, 650, 36, 10], [880, 965, 44, 12], [300, 990, 40, 9]]
  const sundayShade = [[390, 560, 40, 10], [700, 565, 32, 9], [320, 330, 30, 7], [450, 640, 44, 11], [660, 420, 30, 8]]
  const sundaySunBox = [70, 625, 1000, 1000]
  const sundayShadeBox = [260, 315, 760, 665]

  // Class masks of shaded lawn, sunny lawn and open water, from a small copy of the source.
  function sundayMasks(source, width, height) {
    const small = document.createElement('canvas')
    small.width = 320
    small.height = Math.round(320 * height / width)
    const c = readContext(small, source)
    c.drawImage(source, 0, 0, small.width, small.height)
    const { data } = c.getImageData(0, 0, small.width, small.height)
    const { width: w, height: h } = small
    const hits = [0, 1, 2].map(() => new Uint8Array(w * h))
    for (let i = 0; i < w * h; i++) {
      const x = ((i % w) + 0.5) * 1000 / w
      const y = (Math.floor(i / w) + 0.5) * 1000 / h
      const r = data[4 * i] / 255
      const g = data[4 * i + 1] / 255
      const b = data[4 * i + 2] / 255
      const light = 0.213 * r + 0.715 * g + 0.072 * b
      const river = (x < 600 && y > 185 && y < 300) || (x < 115 && y > 250 && y < 620)
      // Leave out the sails, which do not ripple.
      const sail = (x > 62 && x < 118 && y < 262) || (x > 282 && x < 308 && y < 240)
      const kind = y > 300 && g > r * 1.02 && g > b * 1.02 && light < 0.42 ? 0
        : y > 250 && g > b * 1.15 && r > b * 1.2 && light >= 0.5 ? 1
          : river && !sail && b > r * 0.98 && b > g * 0.95 && light > 0.45 ? 2 : -1
      if (kind >= 0) hits[kind][i] = 1
    }
    // Seurat's dots of other colours leave holes in each class. Count each class over a
    // small window instead: holes fill in, and the mask fades out before it reaches a figure.
    const masks = hits.map(() => new ImageData(w, h))
    const kinds = new Int8Array(w * h).fill(-1)
    // The window count is separable: sum along each row, then down each column. A later
    // class overwrites an earlier one in kinds, as before.
    const across = new Uint8Array(w * h)
    hits.forEach((hit, kind) => {
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          let sum = 0
          for (let u = Math.max(0, x - 2); u <= Math.min(w - 1, x + 2); u++) sum += hit[y * w + u]
          across[y * w + x] = sum
        }
      }
      const alpha = masks[kind].data
      for (let y = 0; y < h; y++) {
        const top = Math.max(0, y - 2)
        const bottom = Math.min(h - 1, y + 2)
        for (let x = 0; x < w; x++) {
          let sum = 0
          for (let v = top; v <= bottom; v++) sum += across[v * w + x]
          const n = (bottom - top + 1) * (Math.min(w - 1, x + 2) - Math.max(0, x - 2) + 1)
          const share = unit((sum / n - 0.5) / 0.3)
          alpha[4 * (y * w + x) + 3] = 255 * share * share * (3 - 2 * share)
          if (share > 0.5) kinds[y * w + x] = kind
        }
      }
    })
    const canvases = masks.map(mask => {
      const canvas = document.createElement('canvas')
      canvas.width = small.width
      canvas.height = small.height
      canvas.getContext('2d').putImageData(mask, 0, 0)
      return canvas
    })
    // The class of any point in grid units.
    canvases.kind = (x, y) => kinds[Math.floor(y / 1000 * small.height) * small.width + Math.floor(x / 1000 * small.width)]
    return canvases
  }

  // A cluster of Seurat's dots, densest at the centre, round on screen.
  function sundayDots(rx, ry, palette, salt) {
    const sx = layer.width / 1000
    const sy = layer.height / 1000
    const tile = document.createElement('canvas')
    tile.width = Math.ceil(2 * rx * sx)
    tile.height = Math.ceil(2 * ry * sy)
    const c = tile.getContext('2d')
    const dot = layer.width / 1300
    const n = Math.round(tile.width * tile.height / (dot * dot * 3))
    for (let k = 0; k < n; k++) {
      const a = seed(salt + 3 * k) * tau
      const d = Math.sqrt(seed(salt + 3 * k + 1))
      if (seed(salt + 3 * k + 2) > (1 - d * d) ** 1.6) continue
      c.fillStyle = palette[k % palette.length]
      c.beginPath()
      c.arc(tile.width / 2 * (1 + d * cos(a)), tile.height / 2 * (1 + d * sin(a)), dot, 0, tau)
      c.fill()
    }
    return tile
  }

  // A soft ellipse, used only as light passing through glyphs.
  function sundaySoft() {
    const tile = document.createElement('canvas')
    tile.width = tile.height = 64
    const c = tile.getContext('2d')
    const g = c.createRadialGradient(32, 32, 0, 32, 32, 32)
    g.addColorStop(0, 'black')
    g.addColorStop(0.5, 'rgba(0,0,0,.7)')
    g.addColorStop(1, 'transparent')
    c.fillStyle = g
    c.fillRect(0, 0, 64, 64)
    return tile
  }

  // Each fleck sways with the canopy above it and fades as leaves cover the sun.
  function sundayFleck([x, y], i, t) {
    const sway = sundayBreeze(x, t, i)
    return [x + 7 * sway, y + 1.2 * sundayBreeze(x, t + 1.3, i), 0.55 + 0.45 * sin(t * 0.61 + 1.7 * i + 0.8 * sway)]
  }

  // Bands of swell on the river: [x, y, strength] in grid units. Each band rises at the
  // start of its run like a released spring, a little past its height, and holds; it
  // dies away before the run ends. It starts and ends at rest, so it never pops at the wrap.
  function sundaySwell(t) {
    return Array.from({ length: 9 }, (_, k) => {
      const p = fract(t * (0.018 + 0.004 * seed(k)) + seed(k + 30))
      const fade = unit((1 - p) / 0.45)
      return [650 * p - 160, 190 + 48 * k, 0.9 * springSettle(p, 1.4, 0.5) * fade * fade * (3 - 2 * fade)]
    })
  }

  // How much swell runs under one row of a strip of water centred at `middle`.
  function sundayRowSwell(gy, middle, swell) {
    let depth = 0
    for (const [x, y, a] of swell) depth = Math.max(depth, a * Math.exp(-(((gy - y) / 22) ** 2) - ((x - middle) / 330) ** 2))
    return depth
  }

  // The river in the sun, masked to open water.
  function sundayWater(mask, x0, y0, x1, y1) {
    const sx = layer.width / 1000
    const sy = layer.height / 1000
    const left = Math.round(x0 * sx)
    const top = Math.round(y0 * sy)
    const tile = document.createElement('canvas')
    tile.width = Math.round(x1 * sx) - left
    tile.height = Math.round(y1 * sy) - top
    const c = tile.getContext('2d')
    c.drawImage(mask, -left, -top, layer.width, layer.height)
    c.globalCompositeOperation = 'source-in'
    c.drawImage(art, -left, -top, layer.width, layer.height)
    return { paint: ctx.createPattern(tile, 'no-repeat'), width: tile.width, height: tile.height, left, top }
  }

  // Clip both passes to the lit band. Reuse the complete mask and scratch canvas
  // so the renderer can draw them without extracting a new image for each crop.
  function sundayShine(mask, box, light, keep = 'source-in') {
    const scratch = patches.scratch ??= Object.assign(document.createElement('canvas'), {
      width: layer.width, height: layer.height,
    })
    const c = scratch.getContext('2d')
    const sx = layer.width / 1000
    const sy = layer.height / 1000
    const [x0, y0, x1, y1] = [box[0] * sx, box[1] * sy, box[2] * sx, box[3] * sy].map(Math.round)
    for (const target of [c, ctx]) {
      target.save()
      target.setTransform(1, 0, 0, 1, 0, 0)
      target.beginPath()
      target.rect(x0, y0, x1 - x0, y1 - y0)
      target.clip()
    }
    c.clearRect(x0, y0, x1 - x0, y1 - y0)
    c.setTransform(sx, 0, 0, sy, 0, 0)
    light(c)
    c.setTransform(1, 0, 0, 1, 0, 0)
    c.globalAlpha = 1
    c.globalCompositeOperation = keep
    c.drawImage(mask, 0, 0, layer.width, layer.height)
    ctx.drawImage(scratch, 0, 0)
    c.restore()
    ctx.restore()
  }

  function sundayOriginal(t) {
    const sx = layer.width / 1000
    patches[0] ??= sundayMasks(sample, img.naturalWidth, img.naturalHeight)
    const [shadeMask, sunMask, waterMask] = patches[0]

    // Rows of water slide a little to and fro, further where the swell runs under them.
    patches[1] ??= [sundayWater(waterMask, 0, 180, 610, 305), sundayWater(waterMask, 0, 300, 125, 625)]
    const swell = sundaySwell(t)
    ctx.save()
    for (const { paint, width, height, left, top } of patches[1]) {
      ctx.fillStyle = paint
      const middle = (left + width / 2) / sx
      for (let y = 0; y < height; y += 2) {
        const gy = (top + y) * 1000 / layer.height
        const dx = 1.4 * sx * sin(gy * 0.45 - t * 1.6) * (0.6 + 0.45 * sundayRowSwell(gy, middle, swell))
        ctx.setTransform(1, 0, 0, 1, left + dx, top)
        ctx.fillRect(0, y, width, 2)
      }
    }
    ctx.restore()

    patches[2] ??= sundaySun.map(([, , rx, ry], i) => sundayDots(rx, ry, ['#8f9470', '#a3a074', '#7e8a6c', '#b0a878', '#969c80', '#a09466'], 1000 + 500 * i))
    patches[3] ??= sundayShade.map(([, , rx, ry], i) => sundayDots(rx, ry, ['#3d6246', '#325537', '#49694e', '#4a557a', '#2f4a3a', '#5b4a6a'], 9000 + 500 * i))
    for (const [flecks, tiles, mask, salt] of [[sundaySun, patches[2], shadeMask, 0], [sundayShade, patches[3], sunMask, 20]]) {
      sundayShine(mask, flecks === sundaySun ? sundaySunBox : sundayShadeBox, c => {
        flecks.forEach((fleck, i) => {
          const [x, y, a] = sundayFleck(fleck, i + salt, t)
          c.globalAlpha = 0.8 * a
          c.drawImage(tiles[i], x - fleck[2], y - fleck[3], 2 * fleck[2], 2 * fleck[3])
        })
      }, 'destination-in')
    }
  }

  function sundayAscii(t) {
    patches[0] ??= (() => {
      const { columns, rows } = media
      // Classify cells by the painting's own colours, as for the original.
      const grid = document.createElement('canvas')
      grid.width = columns
      grid.height = rows
      grid.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(media.colors), columns, rows), 0, 0)
      return sundayMasks(grid, columns, rows)
    })()
    const classOf = patches[0].kind
    patches[2] ??= cypressesLitInk((r, g, b, x, y) => classOf(x, y) === 0 ? [218, 222, 128] : null)
    patches[3] ??= cypressesLitInk((r, g, b, x, y) => classOf(x, y) === 1 ? [52, 92, 62] : null)
    // The sunlit water is already bright, so the swell shows as its darker, bluer troughs.
    patches[4] ??= cypressesLitInk((r, g, b, x, y) => classOf(x, y) === 2 ? [0.42 * r, 0.5 * g, 0.66 * b] : null)
    patches[5] ??= sundaySoft()

    // Sun through the leaves lifts the glyphs of the shaded lawn; leaf shadow dims the sunny lawn.
    for (const [flecks, lit, salt, strength] of [[sundaySun, patches[2], 0, 0.85], [sundayShade, patches[3], 20, 0.75]]) {
      sundayShine(lit, flecks === sundaySun ? sundaySunBox : sundayShadeBox, c => {
        flecks.forEach((fleck, i) => {
          const [x, y, a] = sundayFleck(fleck, i + salt, t)
          c.globalAlpha = strength * a
          c.drawImage(patches[5], x - 1.3 * fleck[2], y - 1.3 * fleck[3], 2.6 * fleck[2], 2.6 * fleck[3])
        })
      })
    }
    // Troughs of the swell run along the river in long thin bands.
    const swell = sundaySwell(t)
    sundayShine(patches[4], [0, 180, 610, 625], c => {
      for (const [x, y, a] of swell) {
        c.globalAlpha = 0.6 * a
        c.drawImage(patches[5], x - 120, y - 11, 240, 22)
      }
    })
    // Inside each trough some water glyphs lie down as ripples.
    patches[7] ??= cypressesCells((r, g, b, x, y, letter, i) => letter !== 32 && classOf(x, y) === 2 && seed(i + 90) < 0.5 && {})
    cypressesMarks(patches[7], '-', '#47718c', cell => {
      let depth = 0
      for (const [x, y, a] of swell) depth = Math.max(depth, a * Math.exp(-(((cell.x - x) / 90) ** 2) - ((cell.y - y) / 14) ** 2))
      return 6 * (depth - 0.3 - 0.3 * seed(cell.i + 91))
    })

    // Dots of sun replace the densest glyphs in the shade.
    patches[6] ??= cypressesCells((r, g, b, x, y, letter, i) => media.cell.shadowGlyphs.has(letter) && classOf(x, y) === 0 && seed(i + 77) < 0.7 && {})
    const flecks = sundaySun.map((fleck, i) => sundayFleck(fleck, i, t))
    cypressesMarks(patches[6], '.', '#ab881f', cell => {
      let light = 0
      flecks.forEach(([x, y, a], i) => {
        const u = (cell.x - x) / sundaySun[i][2]
        const v = (cell.y - y) / sundaySun[i][3]
        light = Math.max(light, a * (1 - u * u - v * v))
      })
      return 2 * light - 0.3 * seed(cell.i + 78)
    })
  }

  function sunday(t) {
    if (img) sundayOriginal(t)
    else sundayAscii(t)
  }

  // The pond starts below the reeds under the bridge.
  const bridgeTop = 396
  const bridgeSmooth = (a, b, n) => { const p = unit((n - a) / (b - a)); return p * p * (3 - 2 * p) }

  // Open water is darker than the pads and flowers. The reed banks at both sides stay still.
  function bridgeWater(x, y, r, g, b) {
    const lum = 0.3 * r + 0.59 * g + 0.11 * b
    const bank = unit((140 - x) / 40) * unit((575 - y) / 30) + unit((x - 875) / 30) * unit((560 - y) / 30)
    return (1 - unit((lum - 95) / 40)) * unit((y - bridgeTop) / 24) * (1 - unit(bank))
  }

  // Breaths of wind cross the still pond one patch at a time, wider in the foreground.
  function bridgeBreeze(t) {
    return [0, 1, 2].map(i => {
      const p = fract(t / (58 + 17 * i) + i / 3)
      return {
        x: -240 + 1480 * p, y: 505 + 160 * i + 26 * sin(t * 0.07 + 2 * i),
        rx: 290 + 80 * i, ry: 78 + 38 * i, a: sin(PI * p) ** 0.7,
      }
    })
  }
  const bridgeFalloff = d => bridgeSmooth(1, 0, d)
  // A breath raises wavelets as it comes. Once its middle has passed they ring down,
  // as on a struck pond, so each patch trails a wake upwind of it. `u` and `v` are in
  // radii of the patch, and the wake reaches `bridgeTail` radii past its upwind edge.
  const bridgeTail = 1.25
  function bridgeStir(u, v) {
    if (u >= 1 || v <= -1 || v >= 1 || u <= -1 - bridgeTail) return 0
    if (u >= 0) return bridgeFalloff(Math.hypot(u, v))
    return bridgeFalloff(Math.abs(v)) * Math.exp(u / 0.5) * bridgeSmooth(-1 - bridgeTail, -0.6 - bridgeTail, u)
  }
  // Wavelets travel toward the viewer. Perspective shortens them in the distance.
  function bridgeSwell(y, t, scale) {
    const phase = scale * Math.log((y - 190) / 200) - 1.1 * t
    return (sin(phase) + 0.3 * sin(1.7 * phase + 0.9 + 0.23 * t)) / 1.3
  }

  // Original: only water pixels are cut out, so pads and flowers are never dragged along.
  function bridgeReflections() {
    const top = Math.round(layer.height * bridgeTop / 1000)
    const width = layer.width
    const height = layer.height - top
    const margin = Math.ceil(width * 0.01)
    const tile = document.createElement('canvas')
    tile.width = width + 2 * margin
    tile.height = height
    const tc = tile.getContext('2d')
    tc.imageSmoothingQuality = 'high'
    tc.drawImage(art, margin, -top, width, layer.height)
    // Repeat the edge columns, so a shifted row never shows a gap.
    tc.drawImage(tile, margin, 0, 1, height, 0, 0, margin, height)
    tc.drawImage(tile, margin + width - 1, 0, 1, height, margin + width, 0, margin, height)
    // Classify water once on a small copy.
    const mw = 400
    const mh = Math.round(mw * height / width)
    const probe = document.createElement('canvas')
    probe.width = mw
    probe.height = mh
    // Without a sample, the probe reads the full-size tile, which comes from the painting.
    const pc = readContext(probe, media.sample ? sample : art)
    if (media.sample) pc.drawImage(sample, 0, -top * mh / height, mw, layer.height * mh / height)
    else pc.drawImage(tile, margin, 0, width, height, 0, 0, mw, mh)
    const pixels = pc.getImageData(0, 0, mw, mh)
    const gridTop = top * 1000 / layer.height
    for (let i = 0; i < mw * mh; i++) {
      const x = (i % mw + 0.5) * 1000 / mw
      const y = gridTop + (Math.floor(i / mw) + 0.5) * (1000 - gridTop) / mh
      const d = pixels.data
      d[4 * i + 3] = 255 * bridgeWater(x, y, d[4 * i], d[4 * i + 1], d[4 * i + 2])
    }
    pc.putImageData(pixels, 0, 0)
    // destination-in clears all it does not cover, so the mask, with its edge
    // columns repeated, must cover the whole tile in one draw.
    const scale = width / mw
    const pad = Math.ceil(margin / scale)
    const wide = document.createElement('canvas')
    wide.width = mw + 2 * pad
    wide.height = mh
    const wc = wide.getContext('2d')
    wc.drawImage(probe, pad, 0)
    wc.drawImage(probe, 0, 0, 1, mh, 0, 0, pad, mh)
    wc.drawImage(probe, mw - 1, 0, 1, mh, pad + mw, 0, pad, mh)
    tc.globalCompositeOperation = 'destination-in'
    tc.drawImage(wide, margin - pad * scale, 0, wide.width * scale, height)
    // The breeze and its wake, drawn with the same stir the ASCII mode computes per cell.
    const blob = document.createElement('canvas')
    blob.width = Math.round(32 * (2 + bridgeTail))
    blob.height = 64
    const bc = blob.getContext('2d')
    const shape = bc.createImageData(blob.width, 64)
    for (let i = 0; i < blob.width * 64; i++) {
      shape.data[4 * i + 3] = 255 * bridgeStir((i % blob.width + 0.5) / 32 - 1 - bridgeTail, (Math.floor(i / blob.width) + 0.5) / 32 - 1)
    }
    bc.putImageData(shape, 0, 0)
    const mask = document.createElement('canvas')
    mask.width = mw
    mask.height = mh
    // A plain copy of the water mask, since a canvas read back once may stay off the GPU.
    const water = document.createElement('canvas')
    water.width = mw
    water.height = mh
    water.getContext('2d').drawImage(probe, 0, 0)
    const buffer = document.createElement('canvas')
    buffer.width = width
    buffer.height = height
    return { tile, probe: water, blob, mask, buffer, top, margin, gridTop, step: Math.max(2, Math.round(height / 260)) }
  }

  function bridgeOriginal(t, breeze) {
    patches[0] ??= bridgeReflections()
    const { tile, probe, blob, mask, buffer, top, margin, gridTop, step } = patches[0]
    const bc = buffer.getContext('2d')
    const mc = mask.getContext('2d')
    const px = layer.width / 1000
    const py = layer.height / 1000
    const my = mask.height / (1000 - gridTop)
    for (const b of breeze) {
      // Work only inside this breeze, so the cost follows its size, not the pond's.
      const x0 = Math.max(0, Math.floor((b.x - b.rx * (1 + bridgeTail)) * px))
      const x1 = Math.min(buffer.width, Math.ceil((b.x + b.rx) * px))
      const y0 = Math.max(0, Math.floor((b.y - b.ry) * py) - top)
      const y1 = Math.min(buffer.height, Math.ceil((b.y + b.ry) * py) - top)
      if (b.a < 0.01 || x1 <= x0 || y1 <= y0) continue
      const w = x1 - x0
      bc.save()
      bc.beginPath()
      bc.rect(x0, y0, w, y1 - y0)
      bc.clip()
      bc.clearRect(x0, y0, w, y1 - y0)
      // Bands sit on a fixed grid. Starting them at the drifting breeze edge would re-cut every band each time it moves a pixel.
      for (let row = Math.floor(y0 / step) * step; row < y1; row += step) {
        const y = (top + row + step / 2) / py
        const depth = (y - bridgeTop) / (1000 - bridgeTop)
        const dx = (1.1 + 4.2 * depth) * bridgeSwell(y, t, 118) * px
        const h = Math.min(step, y1 - row)
        bc.drawImage(tile, margin + x0 - dx, row, w, h, x0, row, w, h)
      }
      // Open water inside the breeze outline, on the small mask first.
      mc.globalCompositeOperation = 'source-over'
      mc.clearRect(0, 0, mask.width, mask.height)
      mc.drawImage(probe, 0, 0)
      mc.globalCompositeOperation = 'destination-in'
      mc.drawImage(blob, (b.x - b.rx * (1 + bridgeTail)) * mask.width / 1000, (b.y - b.ry - gridTop) * my, b.rx * (2 + bridgeTail) * mask.width / 1000, 2 * b.ry * my)
      bc.globalCompositeOperation = 'destination-in'
      bc.drawImage(mask, 0, 0, buffer.width, buffer.height)
      bc.restore()
      ctx.globalAlpha = b.a
      ctx.drawImage(buffer, x0, y0, w, y1 - y0, x0 / px, (y0 + top) / py, w / px, (y1 - y0) / py)
    }
    ctx.globalAlpha = 1
  }

  // ASCII: light runs down the reflection glyphs with each wavelet. In a breeze, - marks the crests.
  function bridgeCells() {
    const { columns, rows, colors, letters, cell } = media
    const first = Math.floor(bridgeTop * rows / 1000)
    const list = []
    for (let i = first * columns; i < columns * rows; i++) {
      if (cell.shadowGlyphs.has(letters[i])) continue
      const x = (i % columns + 0.5) * 1000 / columns
      const y = (Math.floor(i / columns) + 0.5) * 1000 / rows
      const water = bridgeWater(x, y, colors[4 * i], colors[4 * i + 1], colors[4 * i + 2])
      if (water < 0.05) continue
      list.push([i, water])
    }
    const crests = cypressesCells((r, g, b, x, y, letter, i) => {
      if (!cell.shadowGlyphs.has(letter) || y < bridgeTop) return
      const water = bridgeWater(x, y, r, g, b)
      if (water >= 0.05) return { weight: Math.sqrt(water), jitter: 0.3 + 0.35 * seed(i) }
    })
    // Flat typed arrays keep the per-frame loop cheap.
    const count = list.length
    const index = new Uint32Array(count)
    const weight = new Float32Array(count)
    const color = new Uint8ClampedArray(3 * count)
    list.forEach(([i, water], n) => {
      index[n] = i
      // Partly open water still mirrors light, so the weight rises fast.
      weight[n] = Math.sqrt(water)
      // Each mark keeps its own green, lifted toward the pale sky the water mirrors.
      color[3 * n] = 0.5 * colors[4 * i] + 118
      color[3 * n + 1] = 0.5 * colors[4 * i + 1] + 132
      color[3 * n + 2] = 0.5 * colors[4 * i + 2] + 122
    })
    // Per-frame scratch arrays, allocated once.
    const scratch = { phase: new Float32Array(rows), slope: new Float32Array(rows), bend: new Float32Array(columns), gust: new Float32Array(columns * rows) }
    return { count, index, weight, crests, color, image: new ImageData(columns, rows), first, ...scratch }
  }

  function bridgeAscii(t, breeze) {
    patches[1] ??= bridgeCells()
    const { count, index, weight, crests, color, image, first, phase, slope, bend, gust } = patches[1]
    const { columns, rows } = media
    const data = image.data
    // Crests bend gently, so they never line up with a whole row of the grid.
    // Row and column terms are shared, so each cell needs only two sines.
    for (let row = first; row < rows; row++) {
      const y = (row + 0.5) * 1000 / rows
      phase[row] = 40 * Math.log((y - 190) / 200) - 1.1 * t
      slope[row] = 40 / (y - 190)
    }
    for (let col = 0; col < columns; col++) bend[col] = 9 * sin((col + 0.5) * 13 / columns + t * 0.17)
    // The breeze, sampled once per cell of the grid.
    gust.fill(0)
    for (const b of breeze) {
      if (b.a < 0.01) continue
      const r0 = Math.max(first, Math.floor((b.y - b.ry) * rows / 1000))
      const r1 = Math.min(rows - 1, Math.ceil((b.y + b.ry) * rows / 1000))
      const c0 = Math.max(0, Math.floor((b.x - b.rx * (1 + bridgeTail)) * columns / 1000))
      const c1 = Math.min(columns - 1, Math.ceil((b.x + b.rx) * columns / 1000))
      for (let row = r0; row <= r1; row++) {
        const v = ((row + 0.5) * 1000 / rows - b.y) / b.ry
        for (let col = c0; col <= c1; col++) {
          const u = ((col + 0.5) * 1000 / columns - b.x) / b.rx
          gust[row * columns + col] += b.a * bridgeStir(u, v)
        }
      }
    }
    const shift = 0.9 + 0.23 * t
    const swellAt = i => {
      const row = (i / columns) | 0
      const a = phase[row] + slope[row] * bend[i - row * columns]
      return (sin(a) + 0.3 * sin(1.7 * a + shift)) / 1.3
    }
    for (let n = 0; n < count; n++) {
      const i = index[n]
      const swell = swellAt(i)
      const g = Math.min(1, gust[i])
      const k = 4 * i
      // The troughs deepen the green ink.
      const lit = swell > 0
      const alpha = lit
        ? 0.85 * (0.3 + 0.7 * g) * bridgeSmooth(0.1, 0.9, swell)
        : 0.6 * (0.3 + 0.7 * g) * bridgeSmooth(0.2, 0.9, -swell)
      data[k] = lit ? color[3 * n] : 9
      data[k + 1] = lit ? color[3 * n + 1] : 18
      data[k + 2] = lit ? color[3 * n + 2] : 16
      data[k + 3] = 255 * weight[n] * alpha
    }
    tintGlyphs(image)
    cypressesMarks(crests, '-', '#548d81', cell =>
      cell.weight * Math.min(1, gust[cell.i]) * bridgeSmooth(cell.jitter, 0.85, swellAt(cell.i)))
  }

  function bridge(t) {
    // Only the reflections in the open water move. Pads, flowers, bridge and banks stay.
    const breeze = bridgeBreeze(t)
    if (img) bridgeOriginal(t, breeze)
    else bridgeAscii(t, breeze)
  }

  // The crescent and the band of open sky around it, in the 1000 grid.
  const moonX = 469
  const moonY = 521
  const moonTop = 150
  const moonBottom = 700
  // One grid unit across is this much wider than one unit down.
  const moonAspect = 2560 / 2040

  // The distance a veil gains from one gust of wind that rises at once and dies away.
  // The veil has mass and drag, so it speeds up and slows down smoothly.
  function moonPush(t) {
    return (fallDistance(t, 1, 0, 0.08) - fallDistance(t, 1, 0, 0.15)) / 0.07
  }

  // The share of its run a veil has covered `at` seconds into a run of `length` seconds
  // from `start`. A steady wind carries it; gusts every 30 s or so, shared by all veils,
  // push it on. Only gusts early in the run count, and their push is scaled to a fixed
  // share of the run, so every run still ends where it should.
  function moonDrift(start, length, at) {
    let push = 0
    let total = 0
    for (let m = Math.floor(start / 30); m * 30 < start + length; m++) {
      const gust = (m + 0.5 * seed(m + 400)) * 30
      if (gust < start || gust > start + 0.75 * length) continue
      const strength = 0.4 + 0.6 * seed(m + 450)
      push += strength * moonPush(start + at - gust)
      total += strength * moonPush(start + length - gust)
    }
    return total > 0 ? 0.75 * at / length + 0.25 * push / total : at / length
  }

  // Thin veils of cloud drift left to right, one schedule for both modes.
  function moonVeils(t) {
    return [0, 1, 2, 3, 4].map(i => {
      const length = 84 + 23 * i
      const q = t / length + seed(i + 3)
      const p = fract(q)
      const start = (Math.floor(q) - seed(i + 3)) * length
      return {
        i, x: -330 + 1660 * moonDrift(start, length, p * length), y: [392, 452, 516, 574, 630][i] + 12 * sin(t * 0.05 + 2 * i),
        rx: 300 + 140 * seed(i + 7), ry: 44 + 22 * seed(i + 11), a: sin(PI * p),
      }
    })
  }

  // Each veil is a soft, arced patch of value noise, stretched along the wind.
  // Both modes read the same table, so a wisp sits in the same place in either mode.
  const moonVeilSize = [128, 32]
  const moonVeilTable = moonVeilTables
  function moonVeilShape(i) {
    if (moonVeilTable[i]) return moonVeilTable[i]
    const [w, h] = moonVeilSize
    const hash = (x, y) => fract(sin(x * 127.1 + y * 311.7 + i * 74.7) * 43758.5453)
    const noise = (x, y) => {
      const ix = Math.floor(x), iy = Math.floor(y)
      const fx = x - ix, fy = y - iy
      const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy)
      const top = hash(ix, iy) + (hash(ix + 1, iy) - hash(ix, iy)) * sx
      const bottom = hash(ix, iy + 1) + (hash(ix + 1, iy + 1) - hash(ix, iy + 1)) * sx
      return top + (bottom - top) * sy
    }
    const table = new Float32Array(w * h)
    for (let k = 0; k < w * h; k++) {
      const u = (k % w + 0.5) / w * 2 - 1
      const v = (Math.floor(k / w) + 0.5) / h * 2 - 1
      // The arc stays inside |v| < 0.95, so the patch never touches the texture edge.
      const q = (v - 0.2 * sin(1.9 * u + i)) / 0.75
      if (Math.abs(q) >= 1) continue
      const body = (1 - u * u) ** 2 * (1 - q * q) ** 2
      // Low frequency along the wind, high across it, so the noise reads as streaks.
      const x = 2.6 * u + 9 * i, y = 3.4 * v
      const n = 0.55 * noise(x, y) + 0.3 * noise(2.1 * x, 2.3 * y + 5) + 0.15 * noise(4.3 * x, 4.1 * y + 9)
      table[k] = body * unit((n - 0.26) / 0.42) ** 1.2
    }
    return (moonVeilTable[i] = table)
  }
  function moonVeil(u, v, i) {
    if (u <= -1 || u >= 1 || v <= -1 || v >= 1) return 0
    const [w, h] = moonVeilSize
    return moonVeilShape(i)[Math.floor((v + 1) / 2 * h) * w + Math.floor((u + 1) / 2 * w)]
  }

  // Moonlight on the mist: bright and warm near the crescent, faint and mauve far away.
  function moonLight(x, y) {
    const d = Math.hypot((x - moonX) * moonAspect, y - moonY)
    return 0.2 + 0.56 * Math.exp(-((d / 150) ** 2)) + 0.24 * Math.exp(-((d / 420) ** 2))
  }
  // Mist thins out right at the crescent, so its outline stays as sharp as painted.
  function moonClear(x, y) {
    const p = unit((Math.hypot((x - moonX) * moonAspect, y - moonY) - 12) / 40)
    return 0.4 + 0.6 * p * p * (3 - 2 * p)
  }
  const moonWarm = [255, 226, 178]
  const moonCool = [196, 166, 172]
  function moonTint(light) {
    const k = unit((light - 0.2) / 0.62)
    return moonWarm.map((c, n) => moonCool[n] + (c - moonCool[n]) * k)
  }

  // Bilinear, so the one sample that drives the halo never steps between frames.
  function moonVeilSmooth(u, v, i) {
    if (u <= -1 || u >= 1 || v <= -1 || v >= 1) return 0
    const [w, h] = moonVeilSize
    const table = moonVeilShape(i)
    const x = Math.max(0, (u + 1) / 2 * w - 0.5), y = Math.max(0, (v + 1) / 2 * h - 0.5)
    const x0 = Math.min(w - 1, Math.floor(x)), y0 = Math.min(h - 1, Math.floor(y))
    const x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1)
    const fx = x - x0, fy = y - y0
    const top = table[y0 * w + x0] + (table[y0 * w + x1] - table[y0 * w + x0]) * fx
    const bottom = table[y1 * w + x0] + (table[y1 * w + x1] - table[y1 * w + x0]) * fx
    return top + (bottom - top) * fy
  }

  // How much mist lies over the crescent.
  function moonCover(veils) {
    let cover = 0
    for (const v of veils) cover += v.a * moonVeilSmooth((moonX - v.x) / v.rx, (moonY - v.y) / v.ry, v.i)
    return unit(cover)
  }

  // The halo is a slightly underdamped spring driven by the cover: it opens a little
  // after a veil crosses the crescent, closes slowly when the veil has gone, and dips
  // just past rest. It sums the spring's step response to each change of cover over
  // the last 24 s, so it stays a pure function of t; the spring has settled from older ones.
  function moonHalo(veils, t) {
    let after = moonCover(veils)
    let open = 0
    for (let j = 1; j <= 80; j++) {
      const before = moonCover(moonVeils(t - 0.3 * j))
      open += (after - before) * springSettle((j - 0.5) * 0.3, 0.05, 0.7)
      after = before
    }
    return { cover: Math.max(-0.1, open + after), breath: 0.5 + 0.5 * sin(t * 0.11) }
  }

  // Original: sky mask, veil textures and light map are built once.
  function moonMist() {
    const top = Math.round(layer.height * moonTop / 1000)
    const bottom = Math.round(layer.height * moonBottom / 1000)
    const gridTop = top * 1000 / layer.height
    const gridHeight = (bottom - top) * 1000 / layer.height
    // Sky is lighter than the silhouettes and smooth, unlike bark and foliage.
    const mw = 250
    const mh = Math.round(mw * (bottom - top) / layer.width)
    const sky = document.createElement('canvas')
    sky.width = mw
    sky.height = mh
    const sc = readContext(sky, sample)
    sc.drawImage(sample, 0, -top * mh / (bottom - top), mw, layer.height * mh / (bottom - top))
    const pixels = sc.getImageData(0, 0, mw, mh)
    const d = pixels.data
    const lum = new Float32Array(mw * mh)
    for (let i = 0; i < mw * mh; i++) lum[i] = 0.3 * d[4 * i] + 0.59 * d[4 * i + 1] + 0.11 * d[4 * i + 2]
    for (let y = 0; y < mh; y++) {
      for (let x = 0; x < mw; x++) {
        const i = y * mw + x
        let rough = 0
        for (let k = -2; k <= 2; k++) {
          for (let j = -2; j <= 2; j++) {
            rough += Math.abs(lum[Math.min(mh - 1, Math.max(0, y + k)) * mw + Math.min(mw - 1, Math.max(0, x + j))] - lum[i])
          }
        }
        // The crescent itself stays crisp. Mist glows around it, not over it.
        d[4 * i + 3] = 255 * unit((lum[i] - 66) / 16) * unit((9 - rough / 25) / 5) * unit((175 - lum[i]) / 30)
      }
    }
    sc.putImageData(pixels, 0, 0)
    // A plain copy of the sky mask, since a canvas read back once may stay off the GPU.
    const open = document.createElement('canvas')
    open.width = mw
    open.height = mh
    open.getContext('2d').drawImage(sky, 0, 0)
    // Light map on the same small grid, so no gradient is built.
    const light = document.createElement('canvas')
    light.width = mw
    light.height = mh
    const lc = light.getContext('2d')
    const map = lc.createImageData(light.width, light.height)
    for (let i = 0; i < light.width * light.height; i++) {
      const x = (i % light.width + 0.5) * 1000 / light.width
      const y = gridTop + (Math.floor(i / light.width) + 0.5) * gridHeight / light.height
      const l = moonLight(x, y)
      const [r, g, b] = moonTint(l)
      map.data[4 * i] = r
      map.data[4 * i + 1] = g
      map.data[4 * i + 2] = b
      map.data[4 * i + 3] = 255 * unit(l) * moonClear(x, y)
    }
    lc.putImageData(map, 0, 0)
    // One texture per veil, white with the shared density as alpha.
    const textures = [0, 1, 2, 3, 4].map(i => {
      const [w, h] = moonVeilSize
      const table = moonVeilShape(i)
      const tex = document.createElement('canvas')
      tex.width = w
      tex.height = h
      const tc = tex.getContext('2d')
      const data = tc.createImageData(w, h)
      data.data.fill(255)
      for (let k = 0; k < w * h; k++) data.data[4 * k + 3] = 255 * table[k]
      tc.putImageData(data, 0, 0)
      return tex
    })
    const halo = document.createElement('canvas')
    halo.width = halo.height = 64
    const hc = halo.getContext('2d')
    const glowData = hc.createImageData(64, 64)
    for (let k = 0; k < 64 * 64; k++) {
      const r = Math.hypot((k % 64 + 0.5) / 32 - 1, (Math.floor(k / 64) + 0.5) / 32 - 1)
      glowData.data[4 * k] = glowData.data[4 * k + 1] = glowData.data[4 * k + 2] = 255
      glowData.data[4 * k + 3] = 255 * Math.exp(-4 * r * r) * unit(1 - r)
    }
    hc.putImageData(glowData, 0, 0)
    // Half resolution is enough for soft mist.
    const buffer = document.createElement('canvas')
    buffer.width = Math.round(layer.width / 2)
    buffer.height = Math.round((bottom - top) / 2)
    return { sky: open, light, textures, halo, buffer, gridTop, gridHeight }
  }

  function moonOriginal(t, veils) {
    patches[0] ??= moonMist()
    const { sky, light, textures, halo, buffer, gridTop, gridHeight } = patches[0]
    const bc = buffer.getContext('2d')
    bc.setTransform(1, 0, 0, 1, 0, 0)
    bc.globalCompositeOperation = 'source-over'
    bc.clearRect(0, 0, buffer.width, buffer.height)
    bc.setTransform(buffer.width / 1000, 0, 0, buffer.height / gridHeight, 0, -gridTop * buffer.height / gridHeight)
    for (const v of veils) {
      if (v.a < 0.01) continue
      bc.globalAlpha = v.a * 0.9
      bc.drawImage(textures[v.i], v.x - v.rx, v.y - v.ry, 2 * v.rx, 2 * v.ry)
    }
    const { cover, breath } = moonHalo(veils, t)
    const r = 60 + 70 * cover
    bc.globalAlpha = 0.16 + 0.1 * breath + 0.5 * cover
    bc.drawImage(halo, moonX - r / moonAspect, moonY - r, 2 * r / moonAspect, 2 * r)
    bc.globalAlpha = 1
    bc.setTransform(1, 0, 0, 1, 0, 0)
    bc.globalCompositeOperation = 'source-in'
    bc.drawImage(light, 0, 0, buffer.width, buffer.height)
    bc.globalCompositeOperation = 'destination-in'
    bc.drawImage(sky, 0, 0, buffer.width, buffer.height)
    ctx.globalAlpha = 0.7
    ctx.drawImage(buffer, 0, gridTop, 1000, gridHeight)
    ctx.globalAlpha = 1
  }

  // ASCII: the same veils and halo light up the sky glyphs they cross. Nothing else changes.
  function moonCells() {
    const { columns, rows, colors, letters } = media
    const first = Math.floor(moonTop * rows / 1000)
    const last = Math.ceil(moonBottom * rows / 1000)
    const list = []
    for (let i = first * columns; i < last * columns; i++) {
      if (letters[i] === 32) continue
      const lum = 0.3 * colors[4 * i] + 0.59 * colors[4 * i + 1] + 0.11 * colors[4 * i + 2]
      const sky = unit((lum - 66) / 16)
      if (sky < 0.05) continue
      list.push([i, sky])
    }
    const count = list.length
    const index = new Uint32Array(count)
    const weight = new Float32Array(count)
    const glow = new Float32Array(count)
    // Colours never change. Each frame only rewrites the alpha.
    const image = new ImageData(columns, rows)
    list.forEach(([i, sky], n) => {
      const x = (i % columns + 0.5) * 1000 / columns
      const y = (Math.floor(i / columns) + 0.5) * 1000 / rows
      index[n] = i
      weight[n] = sky * moonClear(x, y)
      glow[n] = moonLight(x, y)
      // Glyphs near the moon are already warm, so the mist shows as a paler, silvery light.
      image.data.set(moonTint(glow[n]).map(c => c + (255 - c) * 0.35), 4 * i)
    })
    return { count, index, weight, glow, image }
  }

  function moonAscii(t, veils) {
    patches[1] ??= moonCells()
    const { count, index, weight, glow, image } = patches[1]
    const { columns, rows } = media
    const data = image.data
    const { cover, breath } = moonHalo(veils, t)
    const r = 60 + 70 * cover
    const haloAlpha = 0.16 + 0.1 * breath + 0.5 * cover
    const live = veils.filter(v => v.a >= 0.01)
    const hx = moonAspect / r
    for (let n = 0; n < count; n++) {
      const i = index[n]
      const x = (i % columns + 0.5) * 1000 / columns
      const y = (Math.floor(i / columns) + 0.5) * 1000 / rows
      let mist = 0
      for (const v of live) {
        const dy = y - v.y
        if (dy > -v.ry && dy < v.ry) mist += 0.75 * v.a * moonVeil((x - v.x) / v.rx, dy / v.ry, v.i)
      }
      const hh = ((x - moonX) * hx) ** 2 + ((y - moonY) / r) ** 2
      if (hh < 1) mist += haloAlpha * Math.exp(-4 * hh) * (1 - Math.sqrt(hh))
      data[4 * i + 3] = 255 * weight[n] * unit(mist * (0.3 + glow[n]) * 1.3)
    }
    tintGlyphs(image)
  }

  function moon(t) {
    // Only mist and moonlight move. The figures, the tree and the crescent stay still.
    const veils = moonVeils(t)
    if (img) moonOriginal(t, veils)
    else moonAscii(t, veils)
  }

  // Eases in and out between a and b, so the moving area has no visible edge.
  const waveSmooth = (a, b, x) => { const u = unit((x - a) / (b - a)); return u * u * (3 - 2 * u) }

  // The curl turns about the hollow under the claws. Water climbs the face, crosses the
  // crest and reaches forward, so each point moves along that clockwise path.
  const waveHollow = [490, 395]
  function waveFlow(x, y) {
    const dx = x - waveHollow[0]
    const dy = y - waveHollow[1]
    const r = Math.hypot(dx, dy) || 1
    let a = Math.atan2(dy, dx) * 180 / PI
    if (a < 60) a += 360
    // 0 at the root of the face, 0.5 at the crest, 0.8 at the claws. The angle wraps at
    // s = -0.13 and 1.07, so reach and lag return to their root values before the wrap.
    const s = (a - 100) / 300
    const reach = (2.2 + 2.6 * waveSmooth(0, 0.5, s) + 1.4 * waveSmooth(0.45, 0.8, s) - 4 * waveSmooth(0.82, 1.05, s))
      * waveSmooth(25, 95, r) * (1 - waveSmooth(330, 420, r))
      * waveSmooth(110, 170, x) * (1 - waveSmooth(590, 650, x)) * waveSmooth(60, 110, y) * (1 - waveSmooth(600, 670, y))
    // Mostly along the curl, a little outward so the crest lifts as it leans.
    return { x: reach * (-dy + 0.3 * dx) / r, y: reach * (dx + 0.3 * dy) / r, lag: 0.3 * unit(s) * (1 - waveSmooth(0.85, 1.05, s)) }
  }
  // The near sea lifts a beat later, from left to right. Fuji and the far boat stay still.
  function waveSwell(x, y) {
    const top = 650 + 130 * waveSmooth(480, 580, x)
    const lift = 2.4 * waveSmooth(top, top + 70, y) * (1 - waveSmooth(935, 995, y)) * waveSmooth(0, 50, x) * (1 - waveSmooth(950, 1000, x))
    return { x: 0.35 * lift, y: -lift, lag: 0.32 + 0.22 * x / 1000 }
  }
  // Where a damped spring lags behind a rest point that moves at unit speed from t = 0.
  // Differences of it give the response to any drive built from straight ramps.
  function waveRamp(t, frequency, damping) {
    if (t <= 0) return 0
    const omega = tau * frequency
    if (damping >= 1) return t - 2 / omega + Math.exp(-omega * t) * (2 / omega + t)
    const omegaD = omega * Math.sqrt(1 - damping * damping)
    return t - 2 * damping / omega + Math.exp(-damping * omega * t)
      * (2 * damping / omega * cos(omegaD * t) + (2 * damping * damping - 1) / omegaD * sin(omegaD * t))
  }
  // One surge per 9 s cycle drives the water like a mass on a spring: the sea is pushed up
  // within a second, held, then let down over five. The water climbs with momentum, its
  // crest overshoots the held height, and after the fall it dips a little and settles.
  // The near sea is heavier, so it answers more slowly and rings longer.
  const waveSprings = [[0.3, 0.55], [0.2, 0.5]]
  let waveTables
  function waveResponse(s, [frequency, damping]) {
    const ramp = r => waveRamp(r, frequency, damping)
    return 0.9 * (ramp(s) - ramp(s - 1) - (ramp(s - 2.6) - ramp(s - 7.4)) / 4.8)
  }
  // Sampled once per field. Each sample adds the ringing left by earlier surges, so the
  // cycle joins itself without a step.
  const wavePulse = (u, heavy) => {
    waveTables ??= waveSprings.map(spring => Float32Array.from({ length: 1025 }, (_, i) => {
      let sum = 0
      for (let m = 0; m < 4; m++) sum += waveResponse((i / 1024 + m) * 9, spring)
      return sum
    }))
    const table = waveTables[heavy ? 1 : 0]
    const x = fract(u) * 1024
    const i = Math.min(1023, Math.floor(x))
    return table[i] + (table[i + 1] - table[i]) * (x - i)
  }

  // Redraw the moving parts of the print in thin sheared columns. Each column follows the
  // field at its knots, so lines bend smoothly and still parts are left to the picture below.
  function waveWarp(fields) {
    const W = layer.width
    const H = layer.height
    const tile = document.createElement('canvas')
    tile.width = W
    tile.height = H
    const c = tile.getContext('2d')
    c.imageSmoothingQuality = 'high'
    c.drawImage(art, 0, 0, W, H)
    // All strips sample the same texture, transformed with the strip.
    const texture = ctx.createPattern(tile, 'no-repeat')
    const step = Math.max(2, Math.round(W / 380))
    const knotY = 25
    const knots = Math.ceil(1000 / knotY)
    const columns = []
    for (let left = 0; left < W; left += step) {
      const width = Math.min(step, W - left)
      const gx = (left + width / 2) * 1000 / W
      const data = new Float32Array((knots + 1) * 6)
      const live = []
      for (let k = 0; k <= knots; k++) {
        const gy = Math.min(1000, k * knotY)
        for (let f = 0; f < fields.length; f++) {
          const d = fields[f](gx, gy)
          data[k * 6 + f * 3] = d.x * W / 1000
          data[k * 6 + f * 3 + 1] = d.y * H / 1000
          data[k * 6 + f * 3 + 2] = d.lag
        }
        live[k] = Math.abs(data[k * 6]) + Math.abs(data[k * 6 + 1]) + Math.abs(data[k * 6 + 3]) + Math.abs(data[k * 6 + 4]) > 0.04
      }
      const segments = []
      for (let k = 0; k < knots; k++) if (live[k] || live[k + 1]) segments.push(k)
      if (segments.length) columns.push({ left, width, data, segments })
    }
    const ys = Array.from({ length: knots + 1 }, (_, k) => Math.round(Math.min(1000, k * knotY) * H / 1000))
    const shift = new Float32Array((knots + 1) * 2)
    return phase => {
      ctx.save()
      ctx.fillStyle = texture
      for (const { left, width, data, segments } of columns) {
        for (let k = 0; k <= knots; k++) {
          const a = wavePulse(phase - data[k * 6 + 2], false)
          const b = wavePulse(phase - data[k * 6 + 5], true)
          shift[2 * k] = data[k * 6] * a + data[k * 6 + 3] * b
          shift[2 * k + 1] = data[k * 6 + 1] * a + data[k * 6 + 4] * b
        }
        // Join runs of knots that one affine piece already fits within a third of a pixel.
        for (let i = 0; i < segments.length;) {
          const k = segments[i]
          let j = i
          while (j + 1 < segments.length && segments[j + 1] === segments[j] + 1) {
            const end = segments[j + 1] + 1
            let fits = true
            for (let m = k + 1; m < end && fits; m++) {
              const u = (ys[m] - ys[k]) / (ys[end] - ys[k])
              fits = Math.abs(shift[2 * m] - shift[2 * k] - u * (shift[2 * end] - shift[2 * k])) < 0.33
                && Math.abs(shift[2 * m + 1] - shift[2 * k + 1] - u * (shift[2 * end + 1] - shift[2 * k + 1])) < 0.33
            }
            if (!fits) break
            j++
          }
          const end = segments[j] + 1
          i = j + 1
          const y0 = ys[k]
          const h = ys[end] - y0
          const shear = (shift[2 * end] - shift[2 * k]) / h
          const scale = (h + shift[2 * end + 1] - shift[2 * k + 1]) / h
          ctx.setTransform(1, 0, shear, scale, shift[2 * k] - shear * y0, y0 + shift[2 * k + 1] - scale * y0)
          // Overlap the next column and segment by a pixel, so antialiased edges never
          // reveal the undisplaced picture below.
          ctx.fillRect(left, y0, width + 1, h + 1)
        }
      }
      ctx.restore()
    }
  }

  // In the character painting the same surge lightens the indigo glyphs it passes.
  // A per-cell colour map tints a cached glyph mask, so the grid itself never moves.
  function waveGlyphs(fields) {
    const { columns, rows, colors } = media
    const cells = []
    for (let i = 0; i < columns * rows; i++) {
      if (media.letters[i] === 32) continue
      const x = (i % columns + 0.5) * 1000 / columns
      const y = (Math.floor(i / columns) + 0.5) * 1000 / rows
      const blue = unit((colors[4 * i + 2] - colors[4 * i] - 15) / 62)
      if (blue === 0) continue
      let weight = 0
      let lag = 0
      let heavy = 0
      fields.forEach((field, f) => {
        const d = field(x, y)
        const reach = unit(Math.hypot(d.x, d.y) / 2.2)
        if (reach > weight) [weight, lag, heavy] = [reach, d.lag, f]
      })
      if (weight * blue > 0.02) cells.push(i, weight * blue, lag, heavy)
    }
    const tint = new ImageData(columns, rows)
    // Hokusai's pale blue, the lightest tone of the printed wave.
    for (let i = 0; i < columns * rows; i++) tint.data.set([132, 184, 214], 4 * i)
    return phase => {
      // The dip below rest after a surge clamps to no tint.
      for (let n = 0; n < cells.length; n += 4) {
        tint.data[4 * cells[n] + 3] = 235 * cells[n + 1] * wavePulse(phase - cells[n + 2], cells[n + 3])
      }
      tintGlyphs(tint)
    }
  }

  function wave(t) {
    patches[0] ??= img ? waveWarp([waveFlow, waveSwell]) : waveGlyphs([waveFlow, waveSwell])
    patches[0](t / 9)
  }

  // Eases in and out between a and b, so every swell, bead and fade starts and stops softly.
  const parisSmooth = (a, b, x) => { const u = unit((x - a) / (b - a)); return u * u * (3 - 2 * u) }

  // Rib tips of the couple's umbrella, then of the dark umbrella at the right edge.
  const parisTips = [[469, 357], [526, 372], [694, 385], [859, 417], [732, 267], [826, 315], [866, 365]]
  // Each tip gathers a bead, lets it fall for half a second and starts again.
  // Both modes share this timing, so a mode switch keeps every drop in place.
  // Air drag per second. It caps the drop's speed, so the fall accelerates less and less.
  const parisDrag = 1.5
  const parisFall = 0.5
  function parisDrip(i, t) {
    const period = 3.4 + 2.6 * seed(i + 31)
    const time = fract(t / period + seed(i + 47)) * period
    const hold = period - parisFall
    const [x, y] = parisTips[i]
    // Surface tension pulls the swelling bead like a spring: it bulges a little past its
    // size, draws back and is still by the time it lets go.
    if (time < hold) return { x, y, bead: springSettle(time, 1 / hold, 0.6), drop: -1 }
    const s = time - hold
    // Gravity is scaled so each drop still ends at its own depth below the tip.
    const depth = (58 + 44 * seed(i + 53)) / fallDistance(parisFall, 0, 1, parisDrag)
    const speed = (1 - Math.exp(-parisDrag * s)) / (1 - Math.exp(-parisDrag * parisFall))
    return { x, y: y + depth * fallDistance(s, 0, 1, parisDrag), bead: 0, drop: s / parisFall, speed }
  }

  // Drops land on open street and sidewalk, never on the walkers or their coats.
  const parisGround = [[20, 740, 470, 985], [400, 935, 515, 990], [150, 610, 300, 700]]
  function parisRing(i, t) {
    const period = 2.3 + 1.5 * seed(i + 90)
    const cycle = t / period + seed(i + 110)
    const n = Math.floor(cycle)
    const pick = seed(i * 17.3 + n * 7.1)
    const [x0, y0, x1, y1] = parisGround[pick < 0.75 ? 0 : pick < 0.92 ? 1 : 2]
    const x = x0 + (x1 - x0) * seed(i * 5.1 + n * 3.7 + 2)
    const y = y0 + (y1 - y0) * seed(i * 9.7 + n * 1.3 + 5)
    // Nearer rings are larger and less foreshortened.
    const near = unit((y - 600) / 380)
    return { x, y, p: fract(cycle), size: 8 + 15 * near, flat: 0.22 + 0.12 * near, period }
  }
  const parisRings = 7
  // Water drag slows a ring as it spreads, and its height dies away exponentially. Both
  // are rescaled to end exactly at the full size and at nothing, so a ring that moves to a
  // new spot at the end of its cycle never pops.
  const parisSpread = p => (1 - Math.exp(-3.5 * p)) / (1 - Math.exp(-3.5))
  const parisFade = p => unit(p * 10) * (Math.exp(-2 * p) - Math.exp(-2)) / (1 - Math.exp(-2))

  // Each landing kicks the wet sidewalk. Keep the last three landings of every ring, so a
  // new landing never cuts the ringing of an older one short.
  function parisLandings(t) {
    const list = []
    for (let i = 0; i < parisRings; i++) {
      for (let m = 0; m < 3; m++) {
        const ring = parisRing(i, t - m * parisRing(i, 0).period)
        // Only landings near the reflections move them.
        const near = Math.exp(-Math.hypot(ring.x - 500, ring.y - 880) / 160)
        if (near > 0.01) list.push({ y: ring.y, since: (ring.p + m) * ring.period, near })
      }
    }
    return list
  }
  // The kick runs outward from the landing and rings down like a damped spring.
  function parisKick(y, landings) {
    let sum = 0
    for (const { y: y0, since, near } of landings) sum += near * springImpulse(since - Math.abs(y - y0) / 220, 1.6, 0.2)
    return sum
  }

  // The reflections in the wet sidewalk tremble as the drops land. Only the reflections
  // move: the tiles stop short of the coat and the trousers above them.
  function parisSheen(x0, y0, x1, y1, fadeTop) {
    const W = layer.width
    const H = layer.height
    const left = Math.round(W * x0 / 1000)
    const top = Math.round(H * y0 / 1000)
    const tile = document.createElement('canvas')
    tile.width = Math.round(W * (x1 - x0) / 1000)
    tile.height = Math.round(H * (y1 - y0) / 1000)
    const c = tile.getContext('2d')
    c.drawImage(art, -left, -top, W, H)
    // Feather the sides, and the top where the reflection starts, so shifted rows blend in.
    c.globalCompositeOperation = 'destination-in'
    const across = c.createLinearGradient(0, 0, tile.width, 0)
    across.addColorStop(0, 'transparent')
    across.addColorStop(0.3, 'black')
    across.addColorStop(0.7, 'black')
    across.addColorStop(1, 'transparent')
    c.fillStyle = across
    c.fillRect(0, 0, tile.width, tile.height)
    if (fadeTop) {
      const down = c.createLinearGradient(0, 0, 0, tile.height)
      down.addColorStop(0, 'transparent')
      down.addColorStop(fadeTop, 'black')
      c.fillStyle = down
      c.fillRect(0, 0, tile.width, tile.height)
    }
    const band = Math.max(2, Math.round(H / 520))
    return t => {
      const landings = parisLandings(t)
      ctx.save()
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      for (let row = 0; row < tile.height; row += band) {
        const y = y0 + (y1 - y0) * row / tile.height
        // Long, slow ripples run toward the viewer. A slower swell varies their strength,
        // and each nearby landing sets the rows trembling in turn.
        const dx = ((0.35 + 0.15 * sin(t * 0.37 + y * 0.01)) * sin(y * 0.16 - t * 1.7) + 0.3 * parisKick(y, landings)) * W / 1000
        ctx.drawImage(tile, 0, row, tile.width, band, left + dx, top + row, tile.width, band)
      }
      ctx.restore()
    }
  }

  // A water bead and the thin streak it leaves when it falls. Both are drawn once.
  // The bead is filled, not ringed: a pale body that gathers light at the bottom, a soft
  // shadow under it and one small highlight, so at a few pixels it still reads as water.
  function parisBead() {
    const bead = document.createElement('canvas')
    bead.width = bead.height = 48
    const c = bead.getContext('2d')
    const shade = c.createRadialGradient(25, 27, 12, 25, 27, 23)
    shade.addColorStop(0, 'rgba(40,50,60,.42)')
    shade.addColorStop(1, 'rgba(40,50,60,0)')
    c.fillStyle = shade
    c.fillRect(0, 0, 48, 48)
    const body = c.createRadialGradient(24, 30, 2, 24, 24, 19)
    body.addColorStop(0, 'rgba(238,243,246,.85)')
    body.addColorStop(0.75, 'rgba(176,188,198,.7)')
    body.addColorStop(1, 'rgba(120,134,146,.55)')
    c.fillStyle = body
    c.beginPath()
    c.arc(24, 24, 18, 0, tau)
    c.fill()
    c.fillStyle = 'rgba(255,255,255,.9)'
    c.beginPath()
    c.ellipse(18, 16, 4, 3, -0.5, 0, tau)
    c.fill()
    const streak = document.createElement('canvas')
    streak.width = 16
    streak.height = 64
    const s = streak.getContext('2d')
    // A faint shadow keeps it visible on pale walls, the light core on dark coats.
    // The shadow stays weak so the streak reads as one line, not two.
    for (const [color, width, strength] of [['40,50,60', 7, 0.28], ['238,243,246', 4, 0.85]]) {
      const fall = s.createLinearGradient(0, 0, 0, 64)
      fall.addColorStop(0, `rgba(${color},0)`)
      fall.addColorStop(0.7, `rgba(${color},${strength * 0.6})`)
      fall.addColorStop(1, `rgba(${color},${strength})`)
      s.fillStyle = fall
      s.beginPath()
      s.ellipse(8, 32, width, 31, 0, 0, tau)
      s.fill()
    }
    return { bead, streak }
  }

  // A soft ring that lightens the far side of the water and darkens the near side, so it
  // takes on the colour of whatever stone it lands on.
  function parisRipple() {
    const ring = document.createElement('canvas')
    ring.width = ring.height = 96
    const c = ring.getContext('2d')
    for (const [color, from, to] of [['255,255,255', PI, tau], ['0,0,0', 0, PI]]) {
      const g = c.createRadialGradient(48, 48, 0, 48, 48, 48)
      g.addColorStop(0.72, `rgba(${color},0)`)
      g.addColorStop(0.84, `rgba(${color},1)`)
      g.addColorStop(0.97, `rgba(${color},0)`)
      c.fillStyle = g
      c.beginPath()
      c.moveTo(48, 48)
      c.arc(48, 48, 48, from, to)
      c.fill()
    }
    return ring
  }

  function parisOriginal(t) {
    patches[0] ??= parisSheen(452, 740, 496, 900, 0.15)
    patches[1] ??= parisSheen(452, 900, 548, 1000, 0)
    patches[2] ??= parisBead()
    patches[3] ??= parisRipple()
    patches[0](t)
    patches[1](t)
    const { bead, streak } = patches[2]
    const ring = patches[3]
    ctx.save()
    for (let i = 0; i < parisRings; i++) {
      const { x, y, p, size, flat } = parisRing(i, t)
      const alpha = parisFade(p)
      // The main ring and a fainter one inside it, both spreading and fading.
      for (const [k, strength] of [[1, 0.95], [0.6, 0.5]]) {
        const r = size * k * parisSpread(p)
        ctx.globalAlpha = alpha * strength
        ctx.drawImage(ring, x - r, y - r * flat, 2 * r, 2 * r * flat)
      }
    }
    for (let i = 0; i < parisTips.length; i++) {
      const { x, y, bead: grow, drop, speed } = parisDrip(i, t)
      if (drop < 0) {
        // The bead swells and sags a little before it lets go.
        const r = 3 * grow
        ctx.globalAlpha = unit(grow * 3)
        ctx.drawImage(bead, x - r, y - r * 0.6, 2 * r, r * (2 + 0.5 * grow * grow))
      } else {
        // The bead lets go and thins into a streak that lengthens with speed.
        const fade = 1 - parisSmooth(0.5, 1, drop)
        ctx.globalAlpha = 1 - parisSmooth(0, 0.3, drop)
        ctx.drawImage(bead, x - 3, y - 1.8, 6, 7.5)
        const length = 5 + 19 * speed
        ctx.globalAlpha = parisSmooth(0, 0.25, drop) * fade
        ctx.drawImage(streak, x - 1.1, y + 2.5 - length, 2.2, length)
      }
    }
    ctx.restore()
  }

  // In the character painting the grid stays still: a ring is a row of dashes spreading
  // from an o, and a drop is a dot at the rim that falls as a bar from cell to cell.
  function parisGlyphs(t) {
    const { columns, rows, letters, cell } = media
    const cw = 1000 / columns
    const ch = 1000 / rows
    // Marks are drawn in layer pixels. The 1000 grid is scaled unevenly, which would squash them.
    const pw = layer.width / columns
    const ph = layer.height / rows
    const size = cell.size * pw / cell.width
    const ink = '#4b5a63'
    const inside = (col, row) => col >= 0 && row >= 0 && col < columns && row < rows
    const blank = (col, row) => inside(col, row) && letters[row * columns + col] === 32
    const mark = (char, col, row, alpha) => {
      if (alpha < 0.02) return
      ctx.globalAlpha = Math.min(1, alpha)
      asciiGlyph(ctx, char, (col + 0.5) * pw, (row + 0.5) * ph, size)
    }
    // Cover the printed glyph with paper before drawing a drop in its place.
    const take = (col, row, alpha) => {
      if (alpha < 0.02 || !inside(col, row) || blank(col, row)) return
      ctx.globalAlpha = Math.min(1, alpha)
      ctx.fillStyle = asciiGround
      ctx.fillRect(col * pw, row * ph, pw, ph)
      ctx.fillStyle = ink
    }
    ctx.save()
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.font = `${size}px OpenMono, monospace`
    ctx.fillStyle = ctx.strokeStyle = ink
    for (let i = 0; i < parisRings; i++) {
      const { x, y, p, size } = parisRing(i, t)
      const col = Math.floor(x / cw)
      const row = Math.floor(y / ch)
      const reach = size * parisSpread(p) / cw
      const alpha = 0.8 * parisFade(p)
      if (blank(col, row)) mark('o', col, row, alpha * (1 - parisSmooth(0.3, 1.2, reach)))
      for (let d = 1; d <= Math.ceil(reach) + 1; d++) {
        const strength = alpha * Math.exp(-(((d - reach) / 0.7) ** 2))
        for (const side of [-1, 1]) if (blank(col + side * d, row)) mark('-', col + side * d, row, strength)
      }
    }
    for (let i = 0; i < parisTips.length; i++) {
      const { x, y, bead, drop } = parisDrip(i, t)
      const col = Math.floor(x / cw)
      if (drop < 0) {
        const row = Math.floor(y / ch)
        const heavy = parisSmooth(0.55, 1, bead)
        take(col, row, unit(bead * 2.5))
        mark('.', col, row, unit(bead * 2.5) * (1 - heavy))
        mark(':', col, row, heavy)
        continue
      }
      // Split the falling drop between the two cells it straddles. It starts whole in the
      // bead's own cell, so the release does not jump.
      const fall = Math.floor(parisTips[i][1] / ch) + (y - parisTips[i][1]) / ch
      const row = Math.floor(fall)
      const share = fall - row
      const alpha = 1 - parisSmooth(0.45, 1, drop)
      take(col, row, alpha * (1 - share))
      take(col, row + 1, alpha * share)
      mark('|', col, row, alpha * (1 - share))
      mark('|', col, row + 1, alpha * share)
    }
    ctx.restore()
  }

  function paris(t) {
    if (img) parisOriginal(t)
    else parisGlyphs(t)
  }

  // Twig tips that carry buds in the painting. Petals let go from here.
  const plumTwigs = [[554, 386], [515, 465], [638, 336], [711, 358], [774, 347], [701, 459], [649, 448], [727, 493]]
  // The painted mist where the mountain foot dissolves: x, y, half length, half height, sway, period, strength.
  const plumMists = [[250, 566, 270, 48, 22, 37, 0.26], [450, 622, 250, 36, 16, 29, 0.2]]

  // One flight per cycle: the petal trembles on its twig, lets go, and swings down to the left
  // like a pendulum. Both modes share it, so a mode switch keeps each petal in place.
  // Air drag per second. A petal is light, so it soon falls and drifts at a steady speed.
  const plumDrag = 0.6
  // Peak of (1 - e^-s) · e^(-0.035 s), reached at s = ln(1.035 / 0.035).
  const plumSwingPeak = (1 - 0.035 / 1.035) * (0.035 / 1.035) ** 0.035
  function plumPetal(i, t) {
    const { delay, speed, depth } = particles[i]
    const period = 13 + 6 * speed
    const cycle = t / period + delay
    const p = fract(cycle)
    // The trail samples slightly earlier times, so the cycle can be negative at the start.
    const n = plumTwigs.length
    const [sx, sy] = plumTwigs[((i * 3 + Math.floor(cycle) * 5) % n + n) % n]
    const fall = unit((p - 0.1) / 0.9)
    // Seconds since the petal let go. Gravity down and the breeze to the left both work
    // against drag, rescaled so the petal still ends where it did.
    const flight = fall * 0.9 * period
    const travel = fallDistance(flight, 0, 1, plumDrag) / fallDistance(0.9 * period, 0, 1, plumDrag)
    // The swing builds as the petal leaves the twig and dies away as air damps it. Its
    // largest swing keeps the old size; it ends near two thirds of that.
    const reach = (1 - Math.exp(-flight)) * Math.exp(-0.035 * flight) / plumSwingPeak
    const swing = tau * (3.4 + 1.2 * depth) * fall + i * 1.7
    // A gust at the start of the cycle sets the petal ringing on its twig.
    const tremble = 0.18 * springImpulse(p * period, 1.1, 0.12)
    return {
      x: sx - (110 + 120 * depth) * travel + (16 + 10 * depth) * sin(swing) * reach,
      // The petal lifts a little at each end of its swing.
      y: sy + (240 + 130 * speed) * travel - 8 * sin(swing) ** 2 * reach,
      tilt: 0.8 * cos(swing) * reach + tremble * Math.exp(-flight),
      face: 0.3 + 0.7 * Math.abs(cos(swing * 0.5 + i)),
      alpha: unit(p / 0.05) * unit((1 - p) / 0.3) * (0.6 + 0.3 * depth),
      depth,
    }
  }

  // Mist stays behind the ink: dark branches, rocks and figures keep their strokes.
  function plumMask() {
    let w, h, data
    if (img) {
      // Read from a throwaway canvas, so the mask canvas below stays quick to draw.
      const probe = document.createElement('canvas')
      w = probe.width = Math.ceil(layer.width / 2)
      h = probe.height = Math.ceil(layer.height / 2)
      const c = readContext(probe, sample)
      c.drawImage(sample, 0, 0, w, h)
      data = c.getImageData(0, 0, w, h)
    } else {
      w = media.columns
      h = media.rows
      data = new ImageData(new Uint8ClampedArray(media.colors), w, h)
    }
    const d = data.data
    const open = new Float32Array(w * h)
    for (let i = 0; i < w * h; i++) {
      const light = d[4 * i] * 0.213 + d[4 * i + 1] * 0.715 + d[4 * i + 2] * 0.072
      const s = unit((light - 98) / 30)
      open[i] = s * s * (3 - 2 * s)
    }
    // Widen the protection by one sample, so thin twigs are not washed out. The 3 × 3
    // minimum is separable: take it along each row, then down each column.
    const across = new Float32Array(w * h)
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let low = 1
        for (let k = Math.max(0, x - 1); k <= Math.min(w - 1, x + 1); k++) low = Math.min(low, open[y * w + k])
        across[y * w + x] = low
      }
    }
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let low = 1
        for (let j = Math.max(0, y - 1); j <= Math.min(h - 1, y + 1); j++) low = Math.min(low, across[j * w + x])
        const i = 4 * (y * w + x)
        d[i] = d[i + 1] = d[i + 2] = 0
        d[i + 3] = 255 * low
      }
    }
    const mask = document.createElement('canvas')
    mask.width = w
    mask.height = h
    mask.getContext('2d').putImageData(data, 0, 0)
    return mask
  }

  // A soft wash of mist, rasterized once and stretched per bank.
  function plumMistTile(color) {
    const tile = document.createElement('canvas')
    tile.width = 256
    tile.height = 64
    const c = tile.getContext('2d')
    const g = c.createRadialGradient(0, 0, 0, 0, 0, 1)
    g.addColorStop(0, color)
    g.addColorStop(0.35, color + 'b0')
    g.addColorStop(0.7, color + '38')
    g.addColorStop(1, color + '00')
    c.fillStyle = g
    // Overlapping lobes keep the wash uneven, as if laid with a wet brush.
    for (const [x, y, rx, ry, a] of [[128, 32, 128, 30, 0.7], [92, 29, 84, 20, 0.5], [176, 36, 72, 16, 0.45]]) {
      c.save()
      c.globalAlpha = a
      c.setTransform(rx, 0, 0, ry, x, y)
      c.fillRect(-1, -1, 2, 2)
      c.restore()
    }
    return tile
  }

  // A plum petal: round, warm white, a touch of rose at its base.
  function plumPetalTile() {
    const tile = document.createElement('canvas')
    tile.width = tile.height = 32
    const c = tile.getContext('2d')
    const g = c.createRadialGradient(10, 16, 1, 16, 16, 13)
    g.addColorStop(0, '#e9c9c0')
    g.addColorStop(0.45, '#f7f1e6')
    g.addColorStop(1, '#fbf8ef')
    c.fillStyle = g
    c.beginPath()
    c.moveTo(4, 16)
    c.bezierCurveTo(5, 6, 22, 4, 27, 11)
    c.quadraticCurveTo(25.5, 16, 27, 21)
    c.bezierCurveTo(22, 28, 5, 26, 4, 16)
    c.fill()
    return tile
  }
  let plumPetalSprite

  // The air turns each half cycle, from -1 to 1 and back. The mist is a heavy mass that
  // follows it with critical damping: it gathers speed, slows and turns without a jolt.
  // Older turns are summed in, so the drift never jumps when a new half cycle starts.
  function plumDrift(t, half) {
    const s = t / half
    const n = Math.floor(s)
    const wind = k => (k % 2 + 2) % 2 ? 1 : -1
    let x = wind(n - 4)
    for (let k = n - 3; k <= n; k++) x += (wind(k) - wind(k - 1)) * springSettle((s - k) * half, 5 / (tau * half), 1)
    return x
  }

  function plum(t) {
    const sx = layer.width / 1000
    const sy = layer.height / 1000
    const paper = !img
    patches[0] ??= plumMask()
    // Paper-coloured mist thins the ink it crosses.
    patches[1] ??= plumMistTile(paper ? asciiGround : '#ece2cc')

    // The valley mist thickens and thins in place, drifting a little with the air.
    for (const [x, y, rx, ry, sway, period, strength] of plumMists) {
      const breath = 0.5 - 0.5 * cos(tau * t / period)
      ctx.globalAlpha = (paper ? 2.4 : 1) * strength * (0.25 + 0.75 * breath)
      ctx.drawImage(patches[1], x - rx + sway * plumDrift(t, period * 0.85), y - ry, 2 * rx, 2 * ry)
    }
    ctx.globalAlpha = 1
    // Mask only the band the mist can reach. The rest of the layer is still empty.
    ctx.save()
    ctx.beginPath()
    ctx.rect(-40, 500, 780, 180)
    ctx.clip()
    ctx.globalCompositeOperation = 'destination-in'
    ctx.drawImage(patches[0], 0, 0, 1000, 1000)
    ctx.restore()

    ctx.save()
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    if (paper) {
      const { columns, rows, letters, cell } = media
      const w = layer.width / columns
      const h = layer.height / rows
      const size = cell.size * layer.width / (columns * cell.width)
      ctx.font = `${size}px OpenMono, monospace`
      // The branch glyphs, re-inked in petal colour, for petals that cross them.
      patches[2] ??= (() => {
        const ink = media.ink
        const c = ink.getContext('2d')
        c.globalCompositeOperation = 'source-in'
        c.fillStyle = '#a2675b'
        c.fillRect(0, 0, ink.width, ink.height)
        return ink
      })()
      const inkW = patches[2].width / columns
      const inkH = patches[2].height / rows
      ctx.fillStyle = ctx.strokeStyle = '#a2675b'
      // A petal hops from cell to cell. On a blank cell it is a mark of its own; over the
      // branch it tints the glyph it passes. The cells it left fade, so the flight reads as a path.
      for (let i = 0; i < particles.length; i++) {
        const seen = new Set()
        for (let j = 0; j < 3; j++) {
          const q = plumPetal(i, t - j * 0.3)
          const col = Math.floor(q.x / 1000 * columns)
          const row = Math.floor(q.y / 1000 * rows)
          const key = row * columns + col
          if (q.alpha < 0.01 || seen.has(key) || col < 0 || row < 0 || col >= columns || row >= rows) continue
          seen.add(key)
          ctx.globalAlpha = q.alpha * [1, 0.45, 0.2][j]
          if (letters[key] !== 32) {
            ctx.drawImage(patches[2], col * inkW, row * inkH, inkW, inkH, col * w, row * h, w, h)
            continue
          }
          // Face on, a petal is a blossom. Edge on, it is a stroke turned with its tilt.
          const turn = Math.abs(q.tilt) > 0.4 ? (q.tilt > 0 ? '\\' : '/') : '-'
          asciiGlyph(ctx, j ? '.' : q.face > 0.62 ? '*' : turn, (col + 0.5) * w, (row + 0.5) * h, size)
        }
      }
    } else {
      plumPetalSprite ??= plumPetalTile()
      for (let i = 0; i < particles.length; i++) {
        const q = plumPetal(i, t)
        if (q.alpha < 0.01) continue
        const size = (8 + 3.5 * q.depth) * sx
        ctx.setTransform(1, 0, 0, 1, q.x * sx, q.y * sy)
        ctx.rotate(q.tilt + i)
        ctx.scale(1, q.face)
        ctx.globalAlpha = q.alpha
        ctx.drawImage(plumPetalSprite, -size / 2, -size / 2, size, size)
      }
    }
    ctx.restore()
  }

  // The window is on the left. Its light swells across the table from upper left to lower right,
  // then fades and rests: lit paint warms, shadows deepen. Nothing else moves.
  const applesTilt = 0.46
  const applesBandLength = 900

  // Rise, a short plateau, then a slower fall, as when a cloud uncovers the sun and returns.
  function applesBand() {
    const strip = document.createElement('canvas')
    strip.width = 256
    strip.height = 1
    const c = strip.getContext('2d')
    const row = c.createImageData(256, 1)
    const smooth = s => s * s * (3 - 2 * s)
    for (let i = 0; i < 256; i++) {
      const u = i / 255
      // Index 0 is the trailing edge; the band moves toward index 255.
      row.data[4 * i + 3] = 255 * smooth(unit(u / 0.45)) * smooth(unit((1 - u) / 0.3))
    }
    c.putImageData(row, 0, 0)
    return strip
  }

  // The painting under full window light, at full resolution so every brushstroke stays.
  function applesLight() {
    const tile = document.createElement('canvas')
    tile.width = layer.width
    tile.height = layer.height
    const c = tile.getContext('2d')
    if (img) {
      c.imageSmoothingQuality = 'high'
      c.drawImage(art, 0, 0, tile.width, tile.height)
      // Overlaying the painting on itself deepens the darks and lifts the lights.
      c.globalCompositeOperation = 'overlay'
      c.globalAlpha = 0.5
      c.drawImage(art, 0, 0, tile.width, tile.height)
      // Afternoon light is warm.
      c.globalCompositeOperation = 'soft-light'
      c.globalAlpha = 0.38
      c.fillStyle = '#ffcf88'
      c.fillRect(0, 0, tile.width, tile.height)
      return tile
    }
    // Character painting: the same glyphs, recoloured. Lit cells glow warmer, shaded cells dim.
    const { columns, rows, colors } = media
    const palette = new ImageData(columns, rows)
    const d = palette.data
    for (let i = 0; i < columns * rows; i++) {
      const [r, g, b] = [colors[4 * i], colors[4 * i + 1], colors[4 * i + 2]]
      const light = (r * 0.213 + g * 0.715 + b * 0.072) / 255
      const lit = unit((light - 0.38) / 0.4)
      const shade = unit((0.28 - light) / 0.2) * 0.7
      if (lit >= shade) {
        const top = Math.max(r, g, b, 1)
        d[4 * i] = 255 * (r / top) * 0.98 + 10
        d[4 * i + 1] = 255 * (g / top) * 0.92 + 8
        d[4 * i + 2] = 255 * (b / top) * 0.7
        d[4 * i + 3] = 255 * lit
      } else {
        d[4 * i] = 9
        d[4 * i + 1] = 18
        d[4 * i + 2] = 16
        d[4 * i + 3] = 255 * shade
      }
    }
    const cells = document.createElement('canvas')
    cells.width = columns
    cells.height = rows
    cells.getContext('2d').putImageData(palette, 0, 0)
    c.drawImage(media.ink, 0, 0, tile.width, tile.height)
    c.globalCompositeOperation = 'source-in'
    c.imageSmoothingEnabled = false
    c.drawImage(cells, 0, 0, tile.width, tile.height)
    return tile
  }

  function apples(t) {
    // Each swell has its own strength and pace. Between swells the painting rests untouched.
    // A slide starts at rest and shows one whole swell within its 30 seconds.
    patches[0] ??= applesLight()
    patches[1] ??= applesBand()
    const period = 30
    const cycle = t / period + 0.85
    const k = Math.floor(cycle)
    // The band is a mass dragged along by the passing cloud on a critically damped spring:
    // it gathers speed, crosses steadily and slows to a stop. The cloud's own path takes 70 %
    // of the swell; the rest lets the band catch up. Rescaled to end exactly at the edge.
    const length = (0.56 + 0.1 * seed(k)) * period
    const time = fract(cycle) * period
    // Report a frame with nothing drawn, so draw() can leave the empty layer alone.
    if (time <= 0 || time >= length) return false
    const push = 0.7 * length
    const frequency = 7 / (tau * (length - push))
    const follow = s => waveRamp(s, frequency, 1) - waveRamp(s - push, frequency, 1)
    const travel = follow(time) / follow(length)
    const span = 1000 * (cos(applesTilt) + sin(applesTilt)) + applesBandLength
    const lead = travel * span
    // Work only inside the band; the rest of the layer stays empty.
    ctx.save()
    ctx.rotate(applesTilt)
    ctx.beginPath()
    ctx.rect(lead - applesBandLength, -1500, applesBandLength, 3500)
    ctx.clip()
    ctx.rotate(-applesTilt)
    ctx.globalAlpha = (img ? 0.75 : 0.85) * (0.7 + 0.3 * seed(k + 17))
    ctx.drawImage(patches[0], 0, 0, 1000, 1000)
    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = 'destination-in'
    ctx.rotate(applesTilt)
    ctx.drawImage(patches[1], lead - applesBandLength, -1500, applesBandLength, 3500)
    ctx.restore()
  }

  const paint = { cypresses, bridge, wave, paris, plum, apples, sunday, moon }[id]
  // A layer that is already empty needs no clear, so the compositor gets no new frame.
  let blank = false
  function draw(t) {
    const scatter = pointer || scattered.size
    if (!blank) ctx.clearRect(0, 0, 1000, 1000)
    blank = paint(t) === false && !scatter
    if (scatter) drawScatter()
  }

  return { resize, draw, hover, leave }
}
