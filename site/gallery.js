const painting = document.querySelector('.painting')
const original = painting.querySelector('picture')
const reader = document.querySelector('#reader')
const read = document.querySelector('#read')
const back = document.querySelector('#back')
const status = document.querySelector('#status')
const position = document.querySelector('#position')
const number = value => String(value).padStart(2, '0')
let current = 0
let requested = 0
let pending

function describe(work) {
  position.textContent = `${number(current + 1)} / ${number(works.length)}`
  read.querySelector('.title').textContent = work.title
  read.querySelector('.byline').textContent = `${work.artist.split('·').at(-1)}　${work.date}`
  reader.querySelector('h2').textContent = work.title
  reader.querySelector('.metadata').textContent = `${work.date}　${work.medium}`
  reader.querySelector('.history').textContent = work.history
  reader.querySelector('.artist').textContent = `${work.artist}　${work.life}`
  reader.querySelector('.biography').textContent = work.biography
  const museum = reader.querySelector('.museum')
  museum.textContent = work.museum
  museum.href = work.source
  const bio = reader.querySelector('.bio')
  bio.href = work.bio
  reader.querySelector('.study')?.remove()
  if (work.study) {
    const study = bio.cloneNode()
    study.className = 'study'
    study.href = work.study
    study.textContent = '延伸阅读'
    bio.after(study)
  }
  reader.scrollTop = 0
}

function pictureFor(work) {
  if (work === works[0]) return original
  const picture = document.createElement('picture')
  const source = document.createElement('source')
  const img = new Image()
  const base = `./art/${work.id}`
  source.type = 'image/avif'
  source.sizes = original.querySelector('source').sizes
  source.srcset = `${base}-1000.avif 1000w, ${base}-1552.avif 1552w`
  picture.append(source, img)
  img.alt = work.alt
  img.style.setProperty('--focus', work.focus)
  img.src = `${base}.webp`
  return picture
}

async function turn(step) {
  requested = (requested + step + works.length) % works.length
  status.hidden = true
  if (requested === current) {
    pending = null
    return
  }

  const work = works[requested]
  const picture = pictureFor(work)
  pending = picture
  status.textContent = '正在加载画作…'
  status.hidden = false
  try {
    await picture.querySelector('img').decode()
  } catch (error) {
    if (pending !== picture) return
    console.error('画作加载失败', work.title, error)
    requested = current
    pending = null
    status.textContent = '加载失败，请重新切换画作。'
    return
  }

  // Only the most recently requested painting may replace the current caption.
  if (pending !== picture) return
  pending = null
  current = requested
  painting.querySelector('picture').replaceWith(picture)
  describe(work)
  status.hidden = true
}

function setReading(open) {
  document.body.classList.toggle('reading', open)
  document.querySelector('.ball').hidden = open
  document.querySelector('#counter').hidden = open
  read.hidden = open
  reader.hidden = !open
  back.hidden = !open
  if (open) reader.scrollTop = 0
  const target = open ? reader : read
  target.focus({ preventScroll: true })
}

document.querySelector('#previous').addEventListener('click', () => turn(-1))
document.querySelector('#next').addEventListener('click', () => turn(1))
read.addEventListener('click', () => setReading(true))
back.addEventListener('click', () => setReading(false))
document.addEventListener('keydown', event => {
  if (event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return
  if (event.key === 'Escape' && !reader.hidden) setReading(false)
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
