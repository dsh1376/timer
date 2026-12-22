const start = Date.parse(document.querySelector('#start').dateTime)
const today = document.querySelector('#today')
const digits = document.querySelectorAll('.clock span')
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
let timeout

function updateDigits(digit, value) {
  const previous = digit.dataset.value
  digit.dataset.value = value
  if (!previous || reduced.matches || previous.length !== value.length) {
    digit.textContent = value
    return
  }

  digit.classList.remove('is-animating')
  digit.classList.add('t-subtle-number')
  digit.style.setProperty('--subtle-dir', value > previous ? 1 : -1)
  digit.replaceChildren()
  for (const [i, char] of [...value].entries()) {
    if (char === previous[i]) {
      digit.append(char)
      continue
    }
    const slot = document.createElement('span')
    slot.className = 't-subtle-slot'
    const old = document.createElement('span')
    old.className = 't-subtle-old'
    old.setAttribute('aria-hidden', 'true')
    old.textContent = previous[i]
    const fresh = document.createElement('span')
    fresh.className = 't-subtle-new'
    fresh.textContent = char
    slot.append(old, fresh)
    digit.append(slot)
  }
  void digit.offsetHeight
  digit.classList.add('is-animating')
}

const clockFace = document.querySelector('.clock')
for (const event of ['animationend', 'animationcancel']) {
  clockFace.addEventListener(event, ({ animationName, target }) => {
    if (animationName === 't-subtle-out') target.remove()
  })
}

function tick() {
  clearTimeout(timeout)
  if (document.hidden) return

  const now = Date.now()
  const { dateTime, label } = beijingDate(now)
  if (today.dateTime !== dateTime) {
    today.dateTime = dateTime
    today.textContent = label
  }
  const values = elapsed(start, now)
  digits.forEach((digit, index) => {
    if (digit.dataset.value === values[index]) return
    updateDigits(digit, values[index])
    if (index > 0) return
    if (values[0].length > 2) digit.parentElement.dataset.length = values[0].length
    document.title = `${Number(values[0])} 天 · 计时`
  })
  timeout = setTimeout(tick, 1000 - now % 1000)
}

document.addEventListener('visibilitychange', tick)
tick()

const fullscreen = document.querySelector('#fullscreen')
fullscreen.hidden = !document.fullscreenEnabled
document.addEventListener('fullscreenchange', () => {
  const label = document.fullscreenElement ? '退出全屏' : '进入全屏'
  fullscreen.dataset.state = document.fullscreenElement ? 'b' : 'a'
  fullscreen.title = label
  fullscreen.setAttribute('aria-label', label)
})
fullscreen.addEventListener('click', async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  } catch (error) {
    console.error('无法切换全屏', error)
    fullscreen.hidden = true
  }
})
