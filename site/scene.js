// Each composition uses the same 1000 × 1000 coordinates, fitted to the artwork.
function createScene(layer) {
  const ctx = layer.getContext('2d')
  const { sin, cos, PI } = Math
  const phase = i => (i * 0.61803398875) % 1
  let source, paint, textMode, frameId
  let elapsed = 0
  let previous = 0

  function glow(x, y, radius, color, strength) {
    const light = ctx.createRadialGradient(x, y, 0, x, y, radius)
    light.addColorStop(0, color)
    light.addColorStop(1, 'transparent')
    ctx.globalAlpha = strength
    ctx.fillStyle = light
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2)
    ctx.globalAlpha = 1
  }

  // Shift narrow strips of actual paint. Keep the banks and the horizon still.
  function ripple(top, bottom, t, amplitude, right = 1, clouds = false) {
    const rows = textMode ? source.rows : 240
    const step = 1000 / rows
    for (let row = Math.ceil(top / step); row < Math.floor(bottom / step); row++) {
      const y = row * step
      const envelope = sin(PI * (y - top) / (bottom - top))
      const wave = clouds ? sin(y * 0.016 + t * 0.52) : sin(y * 0.065 + t * 1.6) + 0.34 * cos(y * 0.15 - t)
      const dx = amplitude * envelope * wave
      ctx.drawImage(source, 0, row * source.height / rows, source.width * right, source.height / rows,
        dx, y, right * 1000 - dx, step)
    }
  }

  function water(x, y, w, h, t, count) {
    ctx.fillStyle = '#fff5cc'
    for (let i = 1; i <= count; i++) {
      const gleam = Math.max(0, sin(t * 1.7 + i * 5)) ** 3
      if (!gleam) continue
      ctx.globalAlpha = gleam * 0.62
      ctx.fillRect(x + phase(i) * w + sin(t + i) * 6, y + phase(i * 23) * h, 3 + gleam * 12, 1.8)
    }
    ctx.globalAlpha = 1
  }

  function ring(x, y, p, radius, opacity) {
    if (p < 0 || p > 1) return
    const r = radius * (1 - (1 - p) ** 2)
    ctx.globalAlpha = opacity * sin(PI * p) * (1 - p)
    ctx.strokeStyle = '#f5faff'
    ctx.lineWidth = 2 - p
    ctx.beginPath()
    ctx.ellipse(x, y, r, r * 0.21, 0, 0, 2 * PI)
    ctx.stroke()
    ctx.globalAlpha = 1
  }

  function rain(t, near) {
    const wind = 96 + 21 * sin(t * 0.86)
    ctx.save()
    ctx.transform(1, 0, -wind / 1000, 1, 0, 0)
    ctx.fillStyle = '#e4f2ff'
    for (let i = 1; i <= (near ? 56 : 125); i++) {
      const depth = phase(i * 9)
      const speed = (near ? 1.35 : 0.65) + 0.45 * depth
      const p = (phase(i) + t * speed) % 1
      const x = phase(i * 7) * 1140
      ctx.globalAlpha = sin(PI * p) * (near ? 0.54 : 0.32)
      if (textMode) ctx.fillText('|', x, p * 1000)
      else ctx.fillRect(x, p * 1000, near ? 1.9 : 1.1, speed * 17)
    }
    ctx.restore()
  }

  const scenes = {
    cypresses(t) {
      ripple(0, 480, t, 19, 0.76, true)
      // The wheat bends in a traveling gust and stays rooted along the lower edge.
      const columns = textMode ? source.columns : 200
      const step = 1000 / columns
      const breeze = 0.78 + 0.22 * sin(t * 0.93)
      for (let i = 0; i < columns; i++) {
        const x = i * step
        const y = 781 - x * 0.07 + 20 * cos(x * 0.007)
        const dy = (10 * sin(x * 0.015 - t * 2.2) + 3 * cos(x * 0.034 - t * 3)) * sin(PI * x / 1000) * breeze
        ctx.drawImage(source, i * source.width / columns, y * source.height / 1000,
          source.width / columns, (1000 - y) * source.height / 1000, x, y + dy, step, 1000 - y - dy)
      }
      for (let i = 0; i < 3; i++) {
        const p = (t * 0.12 + i / 3) % 1
        glow(1200 * p - 100, 842 - 60 * p, 188, '#ffe272', 0.21 * sin(PI * p))
      }
      glow(415 + cos(t * 0.4) * 235, 197, 215, '#dcefff', 0.11)
    },
    bridge(t) {
      ripple(446, 1000, t, 5)
      water(68, 472, 850, 489, t, 72)
      for (let i = 0; i < 5; i++) {
        const time = t * 0.18 + phase(i)
        const x = 160 + phase(i + Math.floor(time) * 7) * 680
        const y = 576 + phase(i * 13 + Math.floor(time)) * 362
        ring(x, y, time % 1, 96, 0.64)
        ring(x, y, time % 1 - 0.11, 73, 0.45)
      }
    },
    wave(t) {
      // Leave Mount Fuji and the fishing boats still behind the near wave.
      ripple(692, 1000, t, 11, 0.43)
      ctx.fillStyle = '#ffffeb'
      for (let i = 1; i <= 75; i++) {
        const p = (t * 0.57 + phase(i)) % 1
        const crest = phase(i * 3)
        const x = 350 + crest * 180 + (64 + phase(i * 11) * 143) * p
        const y = 157 + 206 * crest + 565 * p * p - (123 + phase(i * 17) * 235) * p
        ctx.globalAlpha = sin(PI * p) * (0.78 + 0.22 * sin(t * 2.2))
        if (textMode) ctx.fillText('.', x, y)
        else {
          ctx.beginPath()
          ctx.arc(x, y, 1.5 + phase(i * 19) * 3.5, 0, 2 * PI)
          ctx.fill()
        }
      }
      ctx.globalAlpha = 1
    },
    paris(t) {
      rain(t, false)
      rain(t, true)
      for (let i = 1; i <= 12; i++) {
        const time = t * 0.94 + phase(i)
        const x = 50 + 357 * phase(i * 7 + Math.floor(time))
        ring(x, 757 + phase(i * 13) * 231, time % 1, 13 + phase(i) * 22, 0.74)
      }
    },
    plum(t) {
      glow(840, 417, 95, '#ffe7b5', 0.22 + 0.1 * sin(t * 0.7))
      ctx.fillStyle = '#fff3dc'
      for (let i = 1; i <= 13; i++) {
        const p = (phase(i) + t * (0.096 + phase(i * 3) * 0.058)) % 1
        const sway = sin(t * 1.55 + i)
        const x = 520 + phase(i * 7) * 228 - p * 241 + 43 * sway
        const y = 348 + p * 464 + 31 * cos(i) + 14 * cos(t * 2 + i)
        ctx.globalAlpha = sin(PI * p) * 0.86
        if (textMode) ctx.fillText('*', x, y)
        else {
          ctx.beginPath()
          ctx.ellipse(x, y, 6, 3 + 2 * sin(t * 3 + i), sway + t * 0.8, 0, 2 * PI)
          ctx.fill()
        }
      }
      ctx.globalAlpha = 1
    },
    apples(t) {
      // A moving shaft of window light catches the bottle, fruit and folded cloth.
      const x = 504 + 392 * sin(t * 0.36)
      const light = ctx.createLinearGradient(x - 430, 0, x + 88, 198)
      light.addColorStop(0, 'transparent')
      light.addColorStop(0.36, 'rgba(255,231,163,.18)')
      light.addColorStop(0.5, 'rgba(255,241,185,.05)')
      light.addColorStop(0.64, 'rgba(255,231,163,.19)')
      light.addColorStop(1, 'transparent')
      ctx.fillStyle = light
      ctx.fillRect(0, 0, 1000, 1000)
      for (const [cx, cy] of [[465, 263], [291, 623], [570, 514], [627, 555], [788, 481], [899, 550]]) {
        const shine = Math.exp(-(((cx - x) / 135) ** 2))
        glow(cx + 8 * sin(t), cy, 44, '#fff2bf', 0.46 * shine)
      }
      ctx.fillStyle = '#fff7d4'
      for (let i = 1; i <= 32; i++) {
        const px = 110 + phase(i) * 810 + 22 * sin(i + t * 0.48)
        const py = 75 + phase(i * 7) * 720 + 53 * cos(i + t * 0.39)
        ctx.globalAlpha = Math.max(0, 1 - Math.abs(px - x) / 180) * 0.73
        ctx.fillRect(px, py, 2.6, 3)
      }
      ctx.globalAlpha = 1
    },
    sunday(t) {
      water(20, 214, 145, 88, t, 24)
      water(22, 322, 44, 122, t, 10)
      // The tree canopy casts moving patches of light on the grass.
      for (let i = 1; i <= 32; i++) {
        const x = 160 + 589 * phase(i) + 23 * sin(t * 0.92 + i)
        const y = 718 + 231 * phase(i * 13) - x * 0.13 + 9 * cos(t + i)
        glow(x, y, 24 + phase(i * 11) * 52, '#ffe894', 0.15 + 0.13 * sin(i + t * 1.43))
      }
      for (let i = 0; i < 2; i++) {
        const x = 525 + 122 * sin(t * 0.59 + i) + 25 * cos(t * 1.21)
        const y = 658 + 47 * sin(t * 1.52 + i * 3) + 36 * cos(t * 0.84)
        const wing = 2 + 6 * Math.abs(sin(t * 9 + i))
        ctx.fillStyle = i ? '#ffda83' : '#fff9d9'
        if (textMode) ctx.fillText(wing < 6 ? 'v' : 'w', x, y)
        else for (const side of [-1, 1]) {
          ctx.beginPath()
          ctx.ellipse(x + side * wing * 0.65, y, wing * 0.59, 8, side * 0.64, 0, 2 * PI)
          ctx.fill()
        }
      }
    },
    moon(t) {
      const haze = 0.5 + 0.33 * sin(t * 0.52) + 0.17 * cos(t * 1.17)
      glow(466, 521, 213, '#ffb764', 0.09 + 0.18 * haze)
      glow(466, 521, 54, '#ffe69b', 0.12 + 0.32 * haze)
      ctx.save()
      ctx.scale(1, 0.24)
      for (let i = 0; i < 4; i++) {
        const x = 458 + 124 * sin(t * 0.24 + i)
        glow(x, (494 + 27 * i) / 0.24, 142, '#edcca6', 0.09 + 0.04 * cos(t * 0.48 + i))
      }
      ctx.restore()
      for (let i = 1; i <= 24; i++) {
        const x = 337 + phase(i) * 296
        const y = 321 + phase(i * 13) * 137
        glow(x, y, 3, '#fff3ca', (0.5 + 0.5 * sin(t * (0.8 + phase(i)) + i)) ** 4)
      }
    },
  }

  function tick(now) {
    frameId = requestAnimationFrame(tick)
    if (now - previous < 15) return
    const delta = Math.min(50, now - previous)
    elapsed += delta / 1000
    previous = now
    ctx.clearRect(0, 0, 1000, 1000)
    paint(elapsed)
  }

  function sync(run) {
    cancelAnimationFrame(frameId)
    if (run && paint) {
      previous = performance.now()
      frameId = requestAnimationFrame(tick)
    }
  }

  function attach(id, element) {
    const img = element.querySelector('img')
    const ratio = img ? img.naturalHeight / img.naturalWidth : element.height / element.width
    const width = Math.max(element.clientWidth, element.clientHeight / ratio)
    layer.width = Math.min(2304, Math.ceil(width * devicePixelRatio))
    layer.height = Math.round(layer.width * ratio)
    ctx.setTransform(layer.width / 1000, 0, 0, layer.height / 1000, 0, 0)
    ctx.font = 'bold 18px OpenMono, monospace'
    textMode = !img
    source = element
    if (img && ['cypresses', 'bridge', 'wave'].includes(id)) {
      // srcset density changes naturalWidth. Sample a fixed pixel grid instead.
      source = document.createElement('canvas')
      source.width = layer.width
      source.height = layer.height
      source.getContext('2d').drawImage(img, 0, 0, layer.width, layer.height)
    }
    if (paint !== scenes[id]) elapsed = 0
    paint = scenes[id]
    if (!layer.hidden) {
      ctx.clearRect(0, 0, 1000, 1000)
      paint(elapsed)
    }
  }

  return { attach, sync }
}
