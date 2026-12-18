const painting = document.querySelector('.painting')
const artwork = document.querySelector('#artwork')
const layer = document.querySelector('#scene')
const scene = createScene(layer)
const caption = document.querySelector('#caption')
const autoplay = document.querySelector('#autoplay')
const render = document.querySelector('#render')
const status = document.querySelector('#status')
const position = document.querySelector('#position')
const number = value => String(value).padStart(2, '0')
const interval = 30_000
let current = 0
let ascii = true
let pending
let advanceTimer
let playing = true
let wipe

function describe(work) {
  position.textContent = `${number(current + 1)} / ${number(works.length)}`
  caption.querySelector('a').href = work.source
  caption.querySelector('.title').textContent = work.title
  caption.querySelector('.byline').textContent = work.artist + '　' + work.date
  caption.querySelector('.history').textContent = work.history
}

function schedule() {
  clearTimeout(advanceTimer)
  if (playing && !document.hidden && !pending) {
    advanceTimer = setTimeout(() => turn(1, true), interval)
  }
}

async function originalPainting(work) {
  const picture = document.createElement('picture')
  const source = document.createElement('source')
  const img = new Image()
  const base = work.id === 'cypresses' ? './cypresses' : `./art/${work.id}`
  picture.redraw = () => {
    const width = Math.max(artwork.clientWidth, artwork.clientHeight * work.aspect)
    source.sizes = `${Math.ceil(width)}px`
  }
  picture.redraw()
  source.type = 'image/avif'
  source.srcset = work.widths.map(w => `${base}-${w}.avif ${w}w`).join(', ')
  picture.append(source, img)
  img.alt = work.alt
  img.src = `${base}.webp`
  await img.decode()
  img.addEventListener('load', () => {
    if (picture === artwork.lastElementChild && artwork.childElementCount === 1) {
      scene.attach(work.id, picture)
    }
  })
  return picture
}

new ResizeObserver(() => {
  const visible = artwork.lastElementChild
  visible?.redraw()
  if (artwork.childElementCount === 1) scene.attach(visible.dataset.work, visible)
}).observe(artwork)

function playScene() {
  layer.hidden = reduced.matches || artwork.childElementCount !== 1
  scene.sync(playing && !document.hidden && !layer.hidden)
}

function reveal(next, switching, id) {
  const previous = wipe?.playbackRate < 0 ? artwork.firstElementChild : artwork.lastElementChild
  wipe?.cancel()
  wipe = null
  next.dataset.work = id
  scene.sync(false)
  layer.hidden = true
  artwork.replaceChildren(next)
  function ready() {
    if (artwork.lastElementChild !== next) return
    const visible = wipe?.playbackRate < 0 ? previous : next
    wipe = null
    if (visible === previous) next.remove()
    else previous?.remove()
    visible.removeAttribute('aria-hidden')
    layer.dataset.work = id
    scene.attach(id, visible)
    playScene()
  }
  if (!previous || reduced.matches) return ready()
  previous.setAttribute('aria-hidden', 'true')
  artwork.prepend(previous)
  const animation = switching
    ? next.animate([
        { clipPath: ascii ? 'inset(0 0 0 100%)' : 'inset(0 100% 0 0)' },
        { clipPath: 'inset(0 0% 0 0)' },
      ], { duration: 460, easing: 'cubic-bezier(.35,0,.15,1)' })
    : next.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 540, easing: 'ease-in-out' })
  if (switching) wipe = animation
  animation.onfinish = ready
}

async function show(index, asText, automatic = false) {
  clearTimeout(advanceTimer)
  status.hidden = true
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
    if (pending !== request || automatic) return
    status.textContent = '正在加载画作…'
    status.hidden = false
  }, 400)
  try {
    const next = asText ? await asciiPainting(work, artwork) : await originalPainting(work)
    if (pending !== request) return
    reveal(next, asText !== ascii, work.id)
    current = index
    ascii = asText
    describe(work)
    status.hidden = true
  } catch (error) {
    if (pending !== request) return
    render.setAttribute('aria-checked', String(ascii))
    console.error('画作加载失败', work.title, error)
    status.textContent = '加载失败，请重新切换画作。'
    status.hidden = false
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
  if (pending?.automatic && (!playing || document.hidden)) pending = null
  const label = playing ? '暂停轮播' : '继续轮播'
  autoplay.classList.toggle('paused', !playing)
  autoplay.title = label
  autoplay.setAttribute('aria-label', label)
  caption.setAttribute('aria-live', playing ? 'off' : 'polite')
  playScene()
  schedule()
}

render.addEventListener('click', event => {
  const mode = event.target.dataset.mode
  const selected = pending?.asText ?? ascii
  const asText = mode ? mode === 'ascii' : !selected
  if (asText !== selected) show(current, asText)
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

describe(works[0])
updatePlayback()
show(0, true)
