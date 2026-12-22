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
// Squash after a floor impact: x is the stretch of the width, v its rate.
const squash = { x: 0, v: 0 }

// The leather loses some speed on every contact. The floor feeds a little back toward
// a steady bounce and a steady drift, so the motion never dies out or jumps.
const gravity = 0.95
const airDrag = 0.08
const wallRestitution = 0.82
const floorRestitution = 0.78
const steadyBounce = 1.55
const floorFriction = 0.9
const steadyDrift = 0.35

function draw() {
  ball.style.transform = `translate(${x * width}px, ${y * height}px)`
    + ` scale(${1 + squash.x}, ${1 - squash.x})`
}

function resize() {
  width = Math.max(1, frame.clientWidth - ball.offsetWidth)
  height = Math.max(1, frame.clientHeight - ball.offsetHeight)
  draw()
}

function bounce(now) {
  const dt = Math.min((now - lastTime) / 1000, 0.05)
  lastTime = now
  const air = Math.exp(-airDrag * dt)
  vx *= air
  vy = vy * air + gravity * dt
  x += vx * dt
  y += vy * dt

  if (x < 0 || x > 1) {
    x = x < 0 ? -x * wallRestitution : 1 - (x - 1) * wallRestitution
    vx = -vx * wallRestitution
  }
  if (y < 0) {
    y = -y * wallRestitution
    vy = -vy * wallRestitution
  } else if (y > 1) {
    const impact = vy
    y = 1 - (y - 1) * floorRestitution
    vy = -(impact * floorRestitution + steadyBounce * (1 - floorRestitution))
    const drift = Math.abs(vx) * floorFriction + steadyDrift * (1 - floorFriction)
    vx = (vx < 0 ? -1 : 1) * drift
    squash.v += Math.min(impact, 1.6) * 2.2
  }
  springStep(squash, 0, dt, 600, 20)
  squash.x = Math.max(-0.12, Math.min(0.12, squash.x))
  draw()
  animation = requestAnimationFrame(bounce)
}

function sync() {
  cancelAnimationFrame(animation)
  const label = ball.hidden ? '显示皮球' : '收起皮球'
  motion.title = `${label}，可拖动抛出`
  motion.setAttribute('aria-label', label)
  if (reduced.matches || drag || document.hidden || ball.hidden) {
    // A stopped ball must not stay squashed.
    squash.x = squash.v = 0
    if (width) draw()
    return
  }
  lastTime = performance.now()
  animation = requestAnimationFrame(bounce)
}

ball.addEventListener('pointerdown', event => {
  if (!event.isPrimary || event.button !== 0) return
  event.preventDefault()
  ball.setPointerCapture(event.pointerId)
  drag = { x, y, start: event, previous: event }
  squash.x = squash.v = 0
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
  ball.hidden = !ball.hidden
  if (!ball.hidden) resize()
  sync()
})
reduced.addEventListener('change', sync)
document.addEventListener('visibilitychange', sync)
new ResizeObserver(resize).observe(frame)
resize()
sync()
