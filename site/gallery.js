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
  const first = work === works[0]
  const base = first ? './cypresses' : `./art/${work.id}`
  const widths = first ? [800, 1200, 2000] : [1000, 1552]
  source.type = 'image/avif'
  source.sizes = '(orientation: portrait) 100vw, 58vw'
  source.srcset = widths.map(w => `${base}-${w}.avif ${w}w`).join(', ')
  picture.append(source, img)
  img.alt = work.alt
  img.src = `${base}.webp`
  await img.decode()
  return picture
}

new ResizeObserver(() => artwork.lastElementChild?.redraw?.()).observe(artwork)

function playScene() {
  layer.hidden = reduced.matches || artwork.childElementCount !== 1
  scene.sync(playing && !document.hidden && !layer.hidden)
}

function reveal(next, switching, id) {
  const previous = artwork.lastElementChild
  scene.sync(false)
  layer.hidden = true
  artwork.replaceChildren(next)
  function ready() {
    if (artwork.lastElementChild !== next) return
    previous?.remove()
    scene.attach(id, next)
    playScene()
  }
  if (!previous || reduced.matches) return ready()
  previous.setAttribute('aria-hidden', 'true')
  artwork.prepend(previous)
  const animation = switching
    ? next.animate([
        { clipPath: 'inset(0 100% 0 0)' },
        { clipPath: 'inset(0 0% 0 0)' },
      ], { duration: 580, easing: 'cubic-bezier(.45,0,.2,1)' })
    : next.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 340 })
  animation.onfinish = ready
}

async function show(index, asText, automatic = false) {
  clearTimeout(advanceTimer)
  status.hidden = true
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
    render.textContent = ascii ? '原画' : 'ASCII'
    describe(work)
    status.hidden = true
  } catch (error) {
    if (pending !== request) return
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

render.addEventListener('click', () => show(current, !(pending?.asText ?? ascii)))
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
