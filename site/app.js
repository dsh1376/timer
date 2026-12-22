const start = Date.parse(document.querySelector('#start').dateTime)
const today = document.querySelector('#today')
const digits = document.querySelectorAll('.clock span')
let timeout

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
    if (digit.textContent === values[index]) return
    digit.textContent = values[index]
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
