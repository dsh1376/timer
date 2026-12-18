const frame = document.querySelector('.painting')
const ball = document.querySelector('.ball')
const motion = document.querySelector('#motion')
const reduced = matchMedia('(prefers-reduced-motion: reduce)')

// Positions and velocities use fractions of the available travel on each axis.
let x = 0.28
let y = 0.24
let vx = 0.15
let vy = 0
let width, height, lastTime, animation, drag
let paused = reduced.matches

function draw() {
  ball.style.transform = `translate(${x * width}px, ${y * height}px)`
}

function resize() {
  width = Math.max(1, frame.clientWidth - ball.offsetWidth)
  height = Math.max(1, frame.clientHeight - ball.offsetHeight)
  draw()
}

function bounce(now) {
  const dt = Math.min((now - lastTime) / 1000, 0.05)
  lastTime = now
  x += vx * dt
  vy += 0.95 * dt
  y += vy * dt

  if (x < 0 || x > 1) {
    x = x < 0 ? -x : 2 - x
    vx = -vx
  }
  if (y < 0) {
    y = -y
    vy = -vy
  } else if (y > 1) {
    y = 2 - y
    vy = -Math.max(1.2, vy * 0.85)
  }
  draw()
  animation = requestAnimationFrame(bounce)
}

function sync() {
  cancelAnimationFrame(animation)
  motion.classList.toggle('paused', paused)
  const label = paused ? '继续弹跳' : '暂停皮球'
  motion.title = label
  motion.setAttribute('aria-label', label)
  if (paused || drag || document.hidden || ball.hidden) return
  lastTime = performance.now()
  animation = requestAnimationFrame(bounce)
}

ball.addEventListener('pointerdown', event => {
  if (!event.isPrimary || event.button !== 0) return
  event.preventDefault()
  ball.setPointerCapture(event.pointerId)
  drag = { x, y, start: event, previous: event }
  sync()
})

ball.addEventListener('pointermove', event => {
  if (!drag || event.pointerId !== drag.start.pointerId) return
  const dt = Math.max(16, event.timeStamp - drag.previous.timeStamp) / 1000
  const nextX = drag.x + (event.clientX - drag.start.clientX) / width
  const nextY = drag.y + (event.clientY - drag.start.clientY) / height
  vx = Math.max(-0.8, Math.min(0.8, (nextX - x) / dt))
  vy = Math.max(-1.4, Math.min(1.4, (nextY - y) / dt))
  x = Math.max(0, Math.min(1, nextX))
  y = Math.max(0, Math.min(1, nextY))
  drag.previous = event
  draw()
})

ball.addEventListener('lostpointercapture', () => {
  drag = null
  if (Math.abs(vx) < 0.1) vx = 0.15
  sync()
})

motion.addEventListener('click', () => {
  paused = !paused
  sync()
})
reduced.addEventListener('change', () => {
  paused = reduced.matches
  sync()
})
document.addEventListener('visibilitychange', sync)
new MutationObserver(sync).observe(ball, { attributeFilter: ['hidden'] })
new ResizeObserver(resize).observe(frame)
motion.hidden = false
resize()
sync()
