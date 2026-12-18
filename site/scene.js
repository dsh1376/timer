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
  function ripple(top, bottom, t, amplitude, clouds = false) {
    const rows = textMode ? source.rows : 300
    const step = 1000 / rows
    const right = clouds ? 0.76 : 1
    for (let row = Math.ceil(top / step); row < Math.floor(bottom / step); row++) {
      const y = row * step
      const envelope = sin(PI * (y - top) / (bottom - top))
      const wave = clouds ? sin(y * 0.021 + t * 0.66) : sin(y * 0.09 + t * 2) + 0.4 * cos(y * 0.21 - t * 1.4)
      const dx = amplitude * envelope * wave
      ctx.drawImage(source, 0, row * source.height / rows, source.width * right, source.height / rows,
        dx, y, right * 1000 - dx, step)
    }
  }

  function water(x, y, w, h, t) {
    ctx.fillStyle = '#fff5cc'
    for (let i = 1; i <= 60; i++) {
      const gleam = Math.max(0, sin(t * 2.1 + i * 5)) ** 5
      ctx.globalAlpha = gleam * 0.7
      ctx.fillRect(x + phase(i) * w + sin(t + i) * 6, y + phase(i * 23) * h, 3 + gleam * 14, 2)
    }
    ctx.globalAlpha = 1
  }

  function falling(t, rain) {
    ctx.fillStyle = rain ? '#e5f3ff' : '#fff0ec'
    for (let i = 1; i <= (rain ? 145 : 16); i++) {
      const p = (phase(i) + t * (rain ? 0.72 + phase(i * 9) * 0.5 : 0.09 + phase(i * 3) * 0.07)) % 1
      const x = rain ? (phase(i * 7) * 1100 - p * 90) : 480 + phase(i * 7) * 260 - p * 230 + 45 * sin(t * 1.4 + i)
      const y = rain ? p * 1000 : 335 + p * 545 + 32 * sin(i)
      ctx.save()
      ctx.globalAlpha = sin(PI * p) * (rain ? 0.46 : 0.91)
      ctx.translate(x, y)
      ctx.rotate(rain ? 0.11 : t + i)
      if (textMode) {
        ctx.fillText(rain ? '|' : '*', 0, 0)
      } else if (rain) {
        ctx.fillRect(0, 0, 1.6, 12 + phase(i * 9) * 23)
      } else {
        ctx.beginPath()
        ctx.ellipse(0, 0, 6, 3 + sin(t * 3 + i) * 2, 0, 0, 2 * PI)
        ctx.fill()
      }
      ctx.restore()
    }
  }

  const scenes = {
    cypresses(t) {
      ripple(0, 420, t, 14, true)
      // The wheat bends in a traveling gust and stays rooted along the lower edge.
      const columns = textMode ? source.columns : 300
      const step = 1000 / columns
      for (let i = 0; i < columns; i++) {
        const x = i * step
        const y = 781 - x * 0.07 + 20 * cos(x * 0.007)
        const dy = (5 * sin(x * 0.018 - t * 2.7) + 2 * cos(x * 0.046 - t * 3)) * sin(PI * x / 1000)
        ctx.drawImage(source, i * source.width / columns, y * source.height / 1000,
          source.width / columns, (1000 - y) * source.height / 1000, x, y + dy, step, 1000 - y - dy)
      }
      glow(500 + sin(t * 0.65) * 510, 824, 205, '#ffe272', 0.19)
      glow(415 + cos(t * 0.4) * 235, 197, 215, '#dcefff', 0.11)
    },
    bridge(t) {
      ripple(456, 1000, t, 6)
      water(68, 472, 850, 489, t)
      for (let i = 0; i < 4; i++) {
        const p = (t * 0.29 + i / 4) % 1
        ctx.beginPath()
        ctx.ellipse(224 + 182 * i, 690 + sin(i * 7) * 180, 98 * p, 22 * p, 0, 0, PI * 2)
        ctx.strokeStyle = `rgba(235,255,221,${sin(p * PI) * 0.52})`
        ctx.lineWidth = 1.8
        ctx.stroke()
      }
    },
    wave(t) {
      ripple(612, 1000, t, 11)
      ctx.fillStyle = '#ffffeb'
      for (let i = 1; i <= 75; i++) {
        const p = (t * 0.52 + phase(i)) % 1
        const x = 323 + phase(i * 3) * 113 + (105 + phase(i * 11) * 205) * p
        const y = 175 + 570 * p * p - (160 + phase(i * 17) * 368) * p
        ctx.globalAlpha = sin(PI * p)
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
      falling(t, true)
      water(65, 705, 383, 274, t * 1.8)
    },
    plum(t) {
      falling(t, false)
      glow(840, 417, 95, '#ffe7b5', 0.24 + 0.12 * sin(t))
    },
    apples(t) {
      const x = 485 + 336 * sin(t * 0.56)
      glow(x, 460 + 130 * cos(t * 0.6), 330, '#ffe8a1', 0.28)
      glow(475 + 8 * sin(t), 302, 42, '#ffffdb', 0.2 + 0.18 * cos(t * 1.6))
      glow(752, 568, 65, '#ffffbf', 0.14 + 0.13 * sin(t * 0.9))
    },
    sunday(t) {
      water(20, 198, 121, 223, t)
      for (let i = 1; i <= 25; i++) {
        const x = 180 + 610 * phase(i) + 15 * sin(t * 1.4 + i)
        const y = 560 + 360 * phase(i * 13) - x * 0.18
        glow(x, y, 42, '#ffef8a', 0.1 + 0.09 * sin(i + t * 2))
      }
    },
    moon(t) {
      glow(466, 521, 214, '#ffb764', 0.21 + 0.1 * sin(t * 0.89))
      glow(466, 521, 55, '#ffe69b', 0.33 + 0.22 * sin(t * 0.89))
      for (let i = 1; i <= 24; i++) {
        const x = 280 + phase(i) * 400
        const y = 245 + phase(i * 13) * 182
        glow(x, y, 3, '#fff3ca', (0.5 + 0.5 * sin(t * 1.6 + i)) ** 4)
      }
    },
  }

  function tick(now) {
    frameId = requestAnimationFrame(tick)
    if (now - previous < 48) return
    elapsed += Math.min(100, now - previous) / 1000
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
    layer.width = 1200
    layer.height = Math.round(1200 * ratio)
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
    elapsed = 0
    paint = scenes[id]
    layer.hidden = false
  }

  return { attach, sync }
}
