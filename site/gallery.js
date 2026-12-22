const painting = document.querySelector('.painting')
const artwork = document.querySelector('#artwork')
const caption = document.querySelector('#caption')
const autoplay = document.querySelector('#autoplay')
const render = document.querySelector('#render')
const status = document.querySelector('#status')
const position = document.querySelector('#position')
const announcer = document.querySelector('#announcer')
const number = value => String(value).padStart(2, '0')
const interval = 30_000
let current = 0
let ascii = render.getAttribute('aria-checked') === 'true'
let pending
let advanceTimer, preloadTimer, upcoming
let sampleUpcoming
let playing = true
let wipe
let frameId, previousTime
let clock = 0
// Spring timings, computed once. Opacity and wipe progress must not pass 1, so both are
// critically damped. The incoming page may ring a little, since it only scales.
// Element.animate throws on an easing it cannot parse, so older engines keep the
// previous curves and skip the landing.
const springs = CSS.supports('transition-timing-function', 'linear(0, 1)')
const fade = springs ? springEasing(1.2, 1) : { duration: 760, easing: 'ease-in-out' }
const unveil = springs ? springEasing(1.1, 1) : { duration: 1050 }
const landing = springs && springEasing(1.2, 0.6)

// announce reads the new title once after a page turn the visitor asked for.
function describe(work, announce = false) {
  position.textContent = `${number(current + 1)} / ${number(works.length)}`
  if (announce) announcer.textContent = `${work.title}，${position.textContent}`
  caption.querySelector('a').href = work.source
  caption.querySelector('.title').textContent = work.title
  caption.querySelector('.byline').textContent = work.artist + '　' + work.date
  caption.querySelector('.history').textContent = work.history
}

function schedule() {
  clearTimeout(advanceTimer)
  clearTimeout(preloadTimer)
  if (!playing || document.hidden || pending) return
  advanceTimer = setTimeout(() => turn(1, true), interval)
  const connection = navigator.connection
  if (connection?.saveData || ['slow-2g', '2g', '3g'].includes(connection?.effectiveType)) return
  const work = works[(current + 1) % works.length]
  if (ascii) {
    // The next character painting needs its colour sample. Fetch and decode it while
    // the current slide is still on screen.
    if (sampleUpcoming === work) return
    preloadTimer = setTimeout(() => {
      sampleUpcoming = work
      asciiSample(work).catch(error => {
        if (sampleUpcoming === work) sampleUpcoming = null
        console.warn('预载字符画采样失败，展示时重试', work.title, error)
      })
    }, 800)
    return
  }
  if (upcoming?.work === work) return
  preloadTimer = setTimeout(() => {
    const preload = { work }
    upcoming = preload
    preload.ready = originalPainting(work, preload, 'low').catch(error => {
      if (upcoming !== preload) return null
      upcoming = null
      console.warn('预载画作失败，展示时重试', work.title, error)
      return null
    })
  }, 800)
}

async function originalPainting(work, request, priority = 'high') {
  const picture = document.createElement('picture')
  const source = document.createElement('source')
  const img = new Image()
  img.fetchPriority = priority
  const base = work.id === 'cypresses' ? './cypresses' : `./art/${work.id}`
  source.sizes = artSizes(work.aspect)
  source.type = 'image/avif'
  source.srcset = work.widths.map(w => `${base}-${w}.avif ${w}w`).join(', ')
  picture.append(source, img)
  img.alt = work.alt
  img.src = `${base}.webp`
  request.cancel = () => {
    img.removeAttribute('src')
    source.removeAttribute('srcset')
  }
  try {
    await img.decode()
    // The motion layer draws this bitmap. It decodes off the main thread, where a first
    // canvas draw of the <img> would decode the file again and stall a frame.
    try {
      picture.bitmap = await createImageBitmap(img)
      picture.bitmapSource = img.currentSrc
    } catch (error) {
      console.warn('位图解码失败，动画层改用原图', work.title, error)
    }
    // Local files can be displayed, but canvas pixel reads need the embedded sample.
    if (location.protocol === 'file:' && samples[work.id]) picture.sample = await asciiSample(work)
  } finally {
    request.cancel = null
  }
  return picture
}

async function takeOriginal(work, request) {
  if (upcoming?.work === work) {
    const cached = upcoming
    upcoming = null
    request.cancel = cached.cancel
    const picture = await cached.ready
    if (picture || pending !== request) return picture
  }
  return originalPainting(work, request)
}

// A scheme change repaints the glyph paintings for the new paper.
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
  asciiReadGround()
  for (const frame of artwork.children) frame.resize()
})

new ResizeObserver(() => {
  for (const frame of artwork.children) frame.resize()
}).observe(artwork)

// Both sides of a transition advance on the same clock, including reversals.
function tickScenes(now) {
  frameId = requestAnimationFrame(tickScenes)
  const delta = now - previousTime
  if (delta < 15) return
  previousTime = now
  clock += Math.min(50, delta) / 1000
  for (const frame of artwork.children) frame.paint()
}

function playScene() {
  cancelAnimationFrame(frameId)
  if (reduced.matches) {
    for (const animation of artwork.getAnimations({ subtree: true })) animation.finish()
  }
  for (const frame of artwork.children) frame.lastElementChild.hidden = reduced.matches
  if (!playing || reduced.matches || document.hidden || !artwork.childElementCount) return
  previousTime = performance.now()
  frameId = requestAnimationFrame(tickScenes)
}

function mount(media, id, start) {
  const frame = document.createElement('div')
  const layer = document.createElement('canvas')
  layer.className = 'scene'
  layer.setAttribute('aria-hidden', 'true')
  layer.hidden = reduced.matches
  if (media.cell) {
    frame.style.backgroundColor = 'transparent'
    frame.classList.add('glyphs')
  }
  frame.dataset.work = id
  frame.start = start
  frame.append(media, layer)
  artwork.append(frame)
  preview.remove()
  const scene = createScene(layer, media, id)
  if (media.cell) {
    const hover = event => {
      if (event.pointerType !== 'mouse') return
      if (playing && !reduced.matches && !event.buttons) scene.hover(event)
      else scene.leave()
    }
    media.addEventListener('pointerenter', hover)
    media.addEventListener('pointermove', hover)
    media.addEventListener('pointerup', hover)
    media.addEventListener('pointerleave', scene.leave)
    media.addEventListener('pointerdown', scene.leave)
    media.addEventListener('pointercancel', scene.leave)
  }
  frame.paint = () => scene.draw(clock - start)
  function refresh() {
    if (!frame.isConnected) return
    if (scene.resize() && !reduced.matches) frame.paint()
  }
  frame.resize = () => {
    media.redraw?.()
    refresh()
  }
  media.querySelector('img')?.addEventListener('load', refresh)
  media.addEventListener('redraw', refresh)
  frame.resize()
  if (artwork.childElementCount === 1) playScene()
  return frame
}

function reveal(media, asText, switching, id) {
  // While a mode switch runs, the frame on screen is its target, or its origin when reversed.
  const previous = wipe ? (wipe.playbackRate > 0 ? wipe.to : wipe.from) : artwork.lastElementChild
  if (wipe) {
    wipe.cancel()
    previous.firstElementChild.surface?.(1)
  }
  wipe = null
  const sameWork = previous?.dataset.work === id
  for (const old of [...artwork.children]) {
    if (old !== previous) old.remove()
    // A page that is still landing keeps its motion under the next page; a mode
    // switch needs both layers at rest so the glyphs cover the same strokes.
    else old.getAnimations().forEach(animation => {
      if (sameWork || animation !== old.landing) animation.cancel()
    })
  }
  const next = mount(media, id, sameWork ? previous.start : clock)
  if (!previous || reduced.matches) {
    previous?.remove()
    return
  }
  previous.setAttribute('aria-hidden', 'true')
  let animation
  if (switching && sameWork) {
    // Keep the original under the ink in both directions. The motion layer
    // fades in after the first strokes and supplies the reversible timeline.
    const glyphs = asText ? next : previous
    if (!asText) artwork.insertBefore(next, previous)
    const canvas = glyphs.firstElementChild
    canvas.surface(asText ? 0 : 1)
    // The scene erases moving glyphs with paper. Wait until it covers the original.
    // Mirror the keyframes instead of reversing the direction, so the spring leads
    // with its fast part both ways. Progress then counts toward the target mode.
    const keyframes = [
      { opacity: 0 }, { opacity: 0, offset: asciiPaperReady }, { opacity: 1 },
    ]
    if (!asText) {
      keyframes.reverse()
      keyframes[1].offset = 1 - asciiPaperReady
    }
    animation = glyphs.lastElementChild.animate(keyframes, { ...unveil, fill: 'both' })
    Object.assign(animation, { from: previous, to: next })
    wipe = animation
    // A manual switch also runs when the slideshow is paused.
    function surface() {
      if (wipe !== animation) return
      const { progress } = animation.effect.getComputedTiming()
      if (progress !== null) canvas.surface(asText ? progress : 1 - progress)
      requestAnimationFrame(surface)
    }
    requestAnimationFrame(surface)
  } else {
    animation = next.animate({ opacity: [0, 1] }, fade)
    // The new page lands slightly large and settles with one small rebound.
    if (landing) next.landing = next.animate({ transform: ['scale(1.012)', 'none'] }, landing)
  }
  animation.onfinish = () => {
    if (!next.isConnected || !previous.isConnected) return
    const [shown, hidden] = animation.playbackRate < 0 ? [previous, next] : [next, previous]
    if (wipe === animation) shown.firstElementChild.surface?.(1)
    hidden.remove()
    shown.removeAttribute('aria-hidden')
    animation.cancel()
    wipe = null
  }
}

async function show(index, asText, automatic = false) {
  clearTimeout(advanceTimer)
  clearTimeout(preloadTimer)
  pending?.cancel?.()
  if (upcoming && (asText || upcoming.work !== works[index])) {
    upcoming.cancel?.()
    upcoming = null
  }
  status.textContent = ''
  render.setAttribute('aria-checked', String(asText))
  if (wipe && index === current && asText !== ascii) {
    pending = null
    wipe.reverse()
    ascii = asText
    schedule()
    return
  }
  if (artwork.childElementCount && index === current && asText === ascii) {
    pending = null
    schedule()
    return
  }

  const work = works[index]
  const request = { index, asText, automatic }
  pending = request
  const loading = setTimeout(() => {
    if (pending !== request || automatic || (preview.isConnected && index === 0)) return
    status.textContent = '正在加载画作…'
  }, 400)
  try {
    const next = asText ? await asciiPainting(work, artwork) : await takeOriginal(work, request)
    if (pending !== request) return
    reveal(next, asText, asText !== ascii, work.id)
    const turned = index !== current
    current = index
    ascii = asText
    describe(work, !automatic && turned)
    status.textContent = ''
  } catch (error) {
    if (pending !== request) return
    render.setAttribute('aria-checked', String(ascii))
    console.error('画作加载失败', work.title, error)
    status.textContent = '加载失败，请重新切换画作。'
  } finally {
    clearTimeout(loading)
    if (pending === request) {
      pending = null
      schedule()
    }
  }
}

function turn(step, automatic) {
  const index = ((pending?.index ?? current) + step + works.length) % works.length
  show(index, pending?.asText ?? ascii, automatic)
}

function updatePlayback() {
  if (pending?.automatic && (!playing || document.hidden)) {
    pending.cancel?.()
    pending = null
  }
  const label = playing ? '暂停轮播与动画' : '继续轮播与动画'
  autoplay.classList.toggle('paused', !playing)
  autoplay.title = label
  autoplay.setAttribute('aria-label', label)
  playScene()
  schedule()
}

render.addEventListener('click', event => {
  const mode = event.target.dataset.mode
  const selected = pending?.asText ?? ascii
  const asText = mode ? mode === 'ascii' : !selected
  // Keep a page turn that is still loading. Only its display mode changes.
  if (asText !== selected) show(pending?.index ?? current, asText)
})
autoplay.addEventListener('click', () => {
  playing = !playing
  updatePlayback()
})
document.addEventListener('visibilitychange', updatePlayback)
reduced.addEventListener('change', playScene)
document.querySelector('#previous').addEventListener('click', () => turn(-1))
document.querySelector('#next').addEventListener('click', () => turn(1))
document.addEventListener('keydown', event => {
  if (event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    event.preventDefault()
    if (!event.repeat) turn(event.key === 'ArrowLeft' ? -1 : 1)
  }
})

let swipe
painting.addEventListener('pointerdown', event => {
  if (event.pointerType !== 'touch' || !event.isPrimary || event.target.closest('.ball')) return
  swipe = event
  painting.setPointerCapture(event.pointerId)
})
painting.addEventListener('pointerup', event => {
  if (swipe?.pointerId !== event.pointerId) return
  const dx = event.clientX - swipe.clientX
  const dy = event.clientY - swipe.clientY
  swipe = null
  if (Math.abs(dx) > Math.max(45, 2 * Math.abs(dy))) turn(dx < 0 ? 1 : -1)
})
painting.addEventListener('pointercancel', () => { swipe = null })

const preview = new Image()
preview.id = 'preview'
preview.alt = ''
preview.dataset.work = works[0].id
preview.src = 'data:image/webp;base64,' + previews[works[0].id]
painting.prepend(preview)
describe(works[0])
updatePlayback()
show(current, ascii)
