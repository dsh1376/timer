// Coordinates follow the uncropped painting on a 1000 × 1000 grid.
function createScene(layer, media, id) {
  const ctx = layer.getContext('2d')
  const img = media.querySelector('img')
  const { sin, cos, PI } = Math
  const tau = 2 * PI
  const unit = n => Math.max(0, Math.min(1, n))
  const fract = n => n - Math.floor(n)
  // Stable seeds keep both sides of a mode switch in phase.
  const seed = i => fract(sin(i * 127.1 + 311.7) * 43758.5453)
  const fade = p => unit(p * 8) * unit((1 - p) * 4)
  const particles = Array.from({ length: 152 }, (_, i) => ({
    delay: seed(i), depth: seed(i + 200), drift: seed(i + 400), speed: seed(i + 600),
  }))

  // Cache feathered areas of paint. Only the centre follows the motion fully.
  function brush(x, y, rx, ry) {
    const tile = document.createElement('canvas')
    tile.width = Math.ceil(layer.width * rx / 500)
    tile.height = Math.ceil(layer.height * ry / 500)
    const c = tile.getContext('2d')
    c.setTransform(tile.width / 2, 0, 0, tile.height / 2, tile.width / 2, tile.height / 2)
    c.drawImage(img, -x / rx, -y / ry, 1000 / rx, 1000 / ry)
    const mask = c.createRadialGradient(0, 0, 0, 0, 0, 1)
    mask.addColorStop(0.47, 'black')
    mask.addColorStop(0.73, 'rgba(0,0,0,.6)')
    mask.addColorStop(1, 'transparent')
    c.globalCompositeOperation = 'destination-in'
    c.fillStyle = mask
    c.fillRect(-1, -1, 2, 2)
    return (dx, dy, angle = 0) => {
      ctx.save()
      ctx.translate(x + dx, y + dy)
      ctx.rotate(angle)
      ctx.drawImage(tile, -rx, -ry, rx * 2, ry * 2)
      ctx.restore()
    }
  }

  // Rasterize each symbol once per painting, then vary only its opacity.
  const symbols = new Map()
  function stamp(char, color) {
    const key = char + color
    if (!symbols.has(key)) {
      const glyph = document.createElement('canvas')
      glyph.width = 16
      glyph.height = 24
      const c = glyph.getContext('2d')
      c.fillStyle = '#091210'
      c.fillRect(0, 0, 16, 24)
      c.font = asciiFont
      c.textAlign = 'center'
      c.textBaseline = 'middle'
      c.fillStyle = color
      c.fillText(char, 8, 12)
      symbols.set(key, glyph)
    }
    return symbols.get(key)
  }

  // Keep the grid still. A wave of changing glyphs follows each stroke.
  function glyphsIn(x, y, rx, ry) {
    const w = 1000 / media.columns
    const h = 1000 / media.rows
    const wheat = id === 'cypresses' && y > 700
    const chars = wheat ? 'i!;v' : id === 'bridge' ? '=:.-' : 'coO:'
    const stamps = [...chars].map(char => stamp(char, wheat ? '#ffd576' : '#ecf5ed'))
    const cells = []
    for (let row = Math.max(0, Math.floor((y - ry) / h)); row < Math.min(media.rows, (y + ry) / h); row++) {
      for (let col = Math.max(0, Math.floor((x - rx) / w)); col < Math.min(media.columns, (x + rx) / w); col++) {
        const px = (col + 0.5) * w
        const py = (row + 0.5) * h
        const u = (px - x) / rx
        const v = (py - y) / ry
        const weight = 1 - u * u - v * v
        if (weight <= 0 || seed(row * media.columns + col) > 0.22) continue
        cells.push({ px, py, weight, phase: wheat ? 3 * u : 4 * v + 1.2 * u, glyph: stamps[(row + col) % stamps.length] })
      }
    }
    return (dx, dy, angle = 0) => {
      const offset = dx * 0.28 - dy * 0.16 + angle * 13
      ctx.save()
      for (const cell of cells) {
        const pulse = cos(cell.phase - offset)
        if (pulse < 0) continue
        ctx.globalAlpha = cell.weight * pulse * 0.88
        ctx.drawImage(cell.glyph, cell.px - w / 2, cell.py - h / 2, w, h)
      }
      ctx.restore()
    }
  }

  let patches, lastSource
  function resize() {
    const ratio = img ? img.naturalHeight / img.naturalWidth : media.height / media.width
    const width = Math.max(layer.parentElement.clientWidth, layer.parentElement.clientHeight / ratio)
    const pixels = Math.max(1, Math.min(2304, Math.ceil(width * devicePixelRatio)))
    const source = img ? img.currentSrc : media.columns
    if (patches && layer.width === pixels && lastSource === source) return false
    lastSource = source
    layer.width = pixels
    layer.height = Math.round(pixels * ratio)
    ctx.setTransform(layer.width / 1000, 0, 0, layer.height / 1000, 0, 0)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = 'bold ' + Math.min(20, 1340 / (media.columns || 100)) + 'px OpenMono, monospace'
    patches = []
    return true
  }

  function drift(index, x, y, rx, ry, dx, dy, angle) {
    patches[index] ??= img ? brush(x, y, rx, ry) : glyphsIn(x, y, rx, ry)
    patches[index](dx, dy, angle)
  }

  const lights = new Map()
  function glow(x, y, rx, ry, color, strength) {
    if (strength < 0.002) return
    if (!lights.has(color)) {
      const light = document.createElement('canvas')
      light.width = light.height = 128
      const c = light.getContext('2d')
      const g = c.createRadialGradient(64, 64, 0, 64, 64, 64)
      g.addColorStop(0, color)
      g.addColorStop(1, 'transparent')
      c.fillStyle = g
      c.fillRect(0, 0, 128, 128)
      lights.set(color, light)
    }
    ctx.globalAlpha = strength
    ctx.drawImage(lights.get(color), x - rx, y - ry, 2 * rx, 2 * ry)
    ctx.globalAlpha = 1
  }

  // Broken arcs catch the light on one side and shade the opposite bank.
  function ripple(x, y, p, size, opacity) {
    if (p <= 0 || p >= 1) return
    const r = size * (1 - (1 - p) ** 2)
    ctx.save()
    ctx.translate(x, y)
    ctx.lineWidth = 1.65 - p
    ctx.globalAlpha = opacity * fade(p) * (1 - p)
    for (let i = 0; i < 3; i++) {
      const a = i * tau / 3 + sin(x + i) * 0.36 + 0.32 * p
      ctx.beginPath()
      ctx.ellipse(0, 1.6, r, r * 0.21, 0, a, a + 1.54)
      ctx.strokeStyle = '#263c41'
      ctx.stroke()
      ctx.translate(0, -1.6)
      ctx.strokeStyle = '#fff8d4'
      ctx.stroke()
      ctx.translate(0, 1.6)
    }
    ctx.restore()
  }

  function glints(x, y, w, h, t, count) {
    ctx.save()
    ctx.fillStyle = '#fff5cd'
    for (let i = 0; i < count; i++) {
      const { delay, depth, drift, speed } = particles[i]
      const p = fract(t * (0.28 + speed * 0.36) + delay)
      const light = sin(PI * p) ** 4
      if (light < 0.04) continue
      const px = x + drift * w + sin(t * 1.6 + i) * 6
      const py = y + depth * h + cos(t + i) * 2
      ctx.globalAlpha = light * (0.23 + speed * 0.37)
      if (!img) ctx.fillText('-', px, py)
      else {
        ctx.beginPath()
        ctx.ellipse(px, py, 1 + light * (3 + speed * 7), 0.9, 0.08 * sin(t + i), 0, tau)
        ctx.fill()
      }
    }
    ctx.restore()
  }

  function cypresses(t) {
    // Each curl of sky turns about its own centre. The tree moves at the tip.
    drift(0, 153, 138, 163, 211, 5 * sin(t * 0.46), 2 * cos(t * 0.55), 0.053 * sin(t * 0.47))
    drift(1, 409, 228, 229, 227, 7 * sin(t * 0.38), 4 * sin(t * 0.57), -0.046 * sin(t * 0.52))
    drift(2, 644, 103, 158, 172, 4 * sin(t * 0.43), 2 * cos(t * 0.43), 0.048 * cos(t * 0.45))
    const gust = (x, time) => sin(time * 1.9 - x * 0.013) * (0.63 + 0.37 * cos(time * 0.86 - x * 0.004))
    const tip = gust(858, t - 0.32)
    drift(3, 867, 134, 52, 174, 3.8 * tip, 0, 0.022 * tip)
    for (let row = 0; row < 2; row++) {
      for (let i = 0; i < 13; i++) {
        const x = 26 + i * 77 + row * 26
        const y = 814 + 78 * row - 0.058 * x + 14 * cos(x * 0.014)
        const wind = gust(x, t - row * 0.38) + 0.21 * sin(t * 3.35 - x * 0.036)
        const bend = wind * (row ? 6 : 4)
        drift(4 + row * 13 + i, x, y, 76, 82, bend, 0.34 * bend, 0.016 * bend)
        glow(x + 7, y, 76, 47, '#ffe590', 0.22 * Math.max(0, wind))
      }
    }
  }

  function bridge(t) {
    // Small, slower reflections in the distance. Larger eddies in the foreground.
    for (let i = 0; i < 18; i++) {
      const row = Math.floor(i / 3)
      const x = 172 + (i % 3) * 310 + 38 * sin(i)
      const y = 452 + row * 64 + row * row * 7
      const a = t * (0.84 + 0.13 * row) + x * 0.009 + row
      drift(i, x, y, 255, 49 + row * 12, (1.6 + row * 0.67) * sin(a), (0.7 + row * 0.34) * cos(a * 1.32))
    }
    glints(88, 464, 807, 504, t, 64)
    for (let i = 0; i < 4; i++) {
      const time = t / (5.6 + i * 0.57) + i * 0.25
      const event = Math.floor(time) * 4 + i
      const x = 194 + seed(event) * 612
      const y = 517 + seed(event + 56) * 375
      for (let j = 0; j < 3; j++) {
        const p = (fract(time) - j * 0.093) / 0.74
        ripple(x + 6 * p, y, p, 0.145 * y - j * 8, 0.68 - j * 0.16)
      }
    }
  }

  function wave(t) {
    const swell = sin(t * 1.68) + 0.23 * sin(t * 3.36 + 0.7)
    drift(0, 423, 261, 245, 258, 6 * swell, -7 * swell, 0.026 * swell)
    drift(1, 265, 788, 235, 208, -4 * swell, 5 * cos(t * 1.68), -0.017 * swell)
    // Spray breaks away from the curled tips, ranges out and falls under gravity.
    ctx.save()
    ctx.fillStyle = '#fffce8'
    for (let i = 0; i < 98; i++) {
      const { delay, depth, speed, drift } = particles[i]
      const age = t * 0.535 + delay
      const p = fract(age)
      const height = 0.58 + seed(i + 98 * Math.floor(age)) * 0.42
      const x = 359 + 167 * depth + (72 + 147 * drift) * p + 6 * swell
      const y = 144 + 213 * depth + 561 * p * p - (148 + 255 * speed) * height * p - 7 * swell
      ctx.globalAlpha = fade(p) * height
      if (!img) ctx.fillText(speed > 0.7 ? 'o' : '.', x, y)
      else {
        const r = 0.9 + 2.3 * speed
        ctx.beginPath()
        ctx.ellipse(x, y, r, r * (1 + 1.3 * p * p), -0.26, 0, tau)
        ctx.fill()
      }
    }
    ctx.restore()
  }

  function paris(t) {
    const wind = 78 + 19 * sin(t * 0.93) + 8 * cos(t * 2.31)
    ctx.save()
    ctx.fillStyle = '#eaf5ff'
    for (let i = 0; i < particles.length; i++) {
      const { delay, depth, speed, drift } = particles[i]
      const time = t * (0.69 + speed * 0.52) + delay
      const p = fract(time)
      const lane = seed(i + Math.floor(time) * particles.length)
      // The near drops finish on the pavement. Their impact starts the rings.
      const street = i < 26
      const endX = street ? 52 + lane * 362 : lane * 1160 - 110
      const endY = street ? 763 + 214 * depth : 1070
      const fall = street ? 0.64 : 1
      if (p > fall) {
        ripple(endX, endY, (p - fall) / (1 - fall), 9 + depth * 17, 0.61)
        continue
      }
      const y = p / fall * endY
      const x = endX + (endY - y) * wind / 1000
      // Distant rain ends at the umbrellas, leaving faces in their shelter.
      if (depth < 0.72 && x > 465 && y > 338 - 126 * sin((x - 465) * 0.008)) continue
      ctx.save()
      ctx.translate(x, y)
      ctx.rotate(Math.atan(wind / 1000))
      ctx.globalAlpha = (0.17 + 0.36 * depth) * unit(y / 110)
      if (!img) ctx.fillText('|', 0, 0)
      else ctx.fillRect(0, 0, 0.75 + depth, -9 - 18 * depth - 6 * drift)
      ctx.restore()
    }
    // Water gathers along the scalloped umbrella edge before dripping off.
    for (const [x, y] of [[471, 343], [532, 367], [682, 378], [829, 397]]) {
      const p = fract(t * 0.74 + seed(x))
      const fall = unit((p - 0.66) / 0.34)
      ctx.globalAlpha = 0.82 * unit(p * 3) * (1 - fall)
      ctx.beginPath()
      ctx.ellipse(x - fall * 6, y + 114 * fall * fall, 1.6, 2 + 4 * fall, 0, 0, tau)
      ctx.fill()
    }
    ctx.restore()
  }

  function plum(t) {
    glow(841, 415, 87, 115, '#ffe8b7', 0.18 + 0.065 * sin(t * 0.61))
    for (let i = 0; i < 3; i++) {
      glow(329 + 92 * sin(t * 0.22 + i), 493 + 52 * i, 247, 35, '#e2d5c0', 0.13)
    }
    const twigs = [[527, 395], [593, 382], [649, 346], [712, 346], [747, 358]]
    for (let i = 0; i < 12; i++) {
      const { delay, speed, depth } = particles[i]
      const cycle = t / (7.6 + 4.2 * speed) + delay
      const p = fract(cycle)
      const [sx, sy] = twigs[(i + Math.floor(cycle)) % twigs.length]
      const swing = 3.2 * tau * p + i
      const sway = sin(swing) + 0.34 * sin(swing * 1.53)
      const x = sx + (42 * sway - p * (175 + 94 * depth)) * unit(p * 7)
      const y = sy + (421 + 52 * speed) * p + 14 * sin(swing * 2) * sin(PI * p)
      ctx.save()
      ctx.translate(x, y)
      ctx.rotate(0.92 * sway + p * PI)
      ctx.globalAlpha = fade(p) * (0.4 + 0.53 * depth)
      ctx.fillStyle = i % 3 ? '#fff3dd' : '#f4d7be'
      if (!img) ctx.fillText('*', 0, 0)
      else {
        ctx.scale(0.56 + depth * 0.61, 0.3 + 0.7 * Math.abs(cos(swing * 1.3)))
        ctx.beginPath()
        ctx.moveTo(-6, 0)
        ctx.bezierCurveTo(-1, -5, 6, -5, 5, 0)
        ctx.bezierCurveTo(7, 3, 1, 6, -6, 0)
        ctx.fill()
      }
      ctx.restore()
    }
  }

  function apples(t) {
    // The window reflection travels along the glass before crossing the fruit.
    const x = 473 + 284 * sin(t * 0.29) + 85 * sin(t * 0.61)
    const light = ctx.createLinearGradient(x - 432, 0, x + 94, 210)
    light.addColorStop(0, 'transparent')
    light.addColorStop(0.38, 'rgba(255,231,163,.16)')
    light.addColorStop(0.51, 'rgba(255,241,185,.03)')
    light.addColorStop(0.65, 'rgba(255,232,162,.18)')
    light.addColorStop(1, 'transparent')
    ctx.fillStyle = light
    ctx.fillRect(0, 0, 1000, 1000)
    const reflection = 0.5 + 0.5 * cos(t * 0.6 + sin(t * 0.73))
    glow(463 + 5 * reflection, 254, 8, 87, '#fffedc', 0.48 * reflection)
    glow(454 + 7 * reflection, 279, 20, 36, '#f7e7ab', 0.31 * reflection)
    for (const [cx, cy] of [[222, 247], [291, 614], [478, 655], [627, 549], [788, 484], [905, 526]]) {
      const offset = (cx - x + (cy - 500) * 0.4) / 152
      const shine = Math.exp(-offset * offset)
      glow(cx, cy, 49, 62, '#ffe79f', 0.24 * shine)
      glow(cx - offset * 17, cy - 5, 12, 15, '#fffcd0', 0.55 * shine)
    }
    ctx.save()
    ctx.fillStyle = '#fff6d4'
    for (let i = 0; i < 56; i++) {
      const { delay, depth, speed, drift } = particles[i]
      const px = 80 + 828 * delay + 28 * sin(t * (0.28 + speed * 0.26) + i)
      const py = 42 + 732 * depth + 53 * cos(t * 0.38 + i)
      const beam = unit(1 - Math.abs(px - x + (py - 500) * 0.4) / 158)
      ctx.globalAlpha = beam * (0.41 + 0.37 * sin(t * 1.45 + i))
      if (!img) ctx.fillText('.', px, py)
      else {
        ctx.beginPath()
        ctx.arc(px, py, 0.6 + 1.46 * drift, 0, tau)
        ctx.fill()
      }
    }
    ctx.restore()
  }

  function sunday(t) {
    glints(18, 216, 151, 73, t, 23)
    glints(23, 324, 41, 108, t + 2, 12)
    // Dabs of sun follow the same breeze across the shaded lawn.
    for (let i = 0; i < 44; i++) {
      const { delay, speed, depth } = particles[i]
      const x = 157 + 578 * delay
      const y = 760 + 192 * depth - x * 0.16
      const wind = sin(1.22 * t - x * 0.007 + y * 0.009) + 0.53 * cos(1.93 * t + i)
      glow(x + 15 * wind, y + 3 * wind, 25 + speed * 45, 17 + speed * 32, '#ffed9e', 0.13 + 0.08 * wind)
    }
    for (let i = 0; i < 2; i++) {
      const flight = t * (0.42 + 0.08 * i) + 2.8 * i
      const x = 523 + 134 * sin(flight) + 28 * cos(2.6 * flight)
      const y = 678 + 46 * sin(flight * 2.7) + 9 * sin(4 * t + i)
      const flap = sin(24 * t + 1.3 * sin(3 * t) + i)
      const bank = 0.48 * cos(flight) + 0.21 * sin(t * 2.1)
      ctx.save()
      ctx.translate(x, y)
      ctx.rotate(bank)
      ctx.fillStyle = i ? '#ffd68a' : '#fff5d0'
      if (!img) ctx.fillText(flap > 0 ? 'w' : 'v', 0, 0)
      else {
        for (const side of [-1, 1]) {
          ctx.save()
          ctx.scale(side * (0.62 + 0.41 * flap + 0.2 * bank * side), 1)
          ctx.beginPath()
          ctx.moveTo(0, 1)
          ctx.bezierCurveTo(4, -8, 13, -10, 8, -1)
          ctx.bezierCurveTo(12, 4, 4, 7, 0, 1)
          ctx.fill()
          ctx.restore()
        }
        ctx.fillStyle = '#604327'
        ctx.fillRect(-0.68, -3, 1.36, 7)
      }
      ctx.restore()
    }
  }

  function moon(t) {
    const haze = 0.47 + 0.32 * sin(t * 0.44) + 0.19 * cos(t * 0.89)
    glow(469, 521, 185, 211, '#ffbd71', 0.08 + 0.16 * haze)
    glow(469, 521, 51, 64, '#ffe69b', 0.1 + 0.27 * haze)
    // Thin veils of mist pass behind the silhouettes and across the moon.
    for (let i = 0; i < 11; i++) {
      const p = fract(t * (0.039 + 0.007 * sin(i)) + i / 11)
      const x = 314 + 323 * p
      const y = 472 + 131 * seed(i) + 11 * sin(t * 0.34 + i)
      glow(x, y, 108, 18 + 9 * cos(i), '#e9c6a0', sin(PI * p) * 0.11)
    }
    for (let i = 0; i < 21; i++) {
      const { delay, speed, depth } = particles[i]
      const x = 338 + delay * 283
      const y = 322 + depth * 139
      const shine = (0.5 + 0.5 * sin(t * (0.69 + speed) + i)) ** 3
      glow(x, y, 4.5, 5.5, '#fff3ca', 0.37 * shine)
      glow(x, y, 1.7, 2.1, '#ffefc1', 0.81 * shine)
    }
  }

  const paint = { cypresses, bridge, wave, paris, plum, apples, sunday, moon }[id]
  function draw(t) {
    ctx.clearRect(0, 0, 1000, 1000)
    paint(t)
  }

  return { resize, draw }
}
