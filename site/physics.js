// Shared motion physics. Times are in seconds, frequencies in hertz.
//
// Painting scenes are pure functions of the scene clock: both layers of a mode switch
// draw the same t and must stay in phase. Use the closed-form responses below there.
// Only interactive motion (the pointer scatter, the ball) carries state from frame to
// frame, through springStep.

// Displacement of a damped oscillator after a unit kick at t = 0. Zero before the kick.
// The first peak is close to 1 for light damping.
function springImpulse(t, frequency, damping) {
  if (t <= 0) return 0
  const omega = 2 * Math.PI * frequency
  const zeta = Math.min(damping, 0.999)
  const omegaD = omega * Math.sqrt(1 - zeta * zeta)
  return Math.exp(-zeta * omega * t) * Math.sin(omegaD * t)
}

// Position of a damped oscillator released at 0 toward 1 at t = 0. With damping < 1 it
// overshoots and rings; with damping >= 1 it rises once without passing 1.
function springSettle(t, frequency, damping) {
  if (t <= 0) return 0
  const omega = 2 * Math.PI * frequency
  if (damping >= 1) {
    // Critical damping is the fastest response with no overshoot.
    return 1 - Math.exp(-omega * t) * (1 + omega * t)
  }
  const omegaD = omega * Math.sqrt(1 - damping * damping)
  return 1 - Math.exp(-damping * omega * t)
    * (Math.cos(omegaD * t) + damping / Math.sqrt(1 - damping * damping) * Math.sin(omegaD * t))
}

// Distance fallen after t seconds from speed v0, under gravity with linear air drag.
// The speed approaches gravity / drag. Units follow the caller (grid units per second).
function fallDistance(t, v0, gravity, drag) {
  if (t <= 0) return 0
  if (drag <= 0) return v0 * t + gravity * t * t / 2
  const terminal = gravity / drag
  return terminal * t + (v0 - terminal) * (1 - Math.exp(-drag * t)) / drag
}

// A CSS linear() easing that follows springSettle, and the time it takes to settle
// within 0.1 %. Keep damping >= 1 where progress past 1 has no meaning.
function springEasing(frequency, damping, points = 40) {
  const omega = 2 * Math.PI * frequency
  const rate = Math.min(damping, 1) * omega
  // Solve e^(-rate·t)·(1 + rate·t) = 0.001 for critical damping; it bounds the rest.
  const duration = 9.23 / rate
  const stops = []
  for (let i = 0; i <= points; i++) {
    const value = i === points ? 1 : springSettle(duration * i / points, frequency, damping)
    stops.push(Math.round(value * 10000) / 10000)
  }
  return { easing: `linear(${stops.join(', ')})`, duration: duration * 1000 }
}

// Advance a mass-spring toward target in place. state holds { x, v }. Stiffness and
// damping are per unit mass. Substeps keep stiff springs stable on slow frames.
function springStep(state, target, dt, stiffness, damping) {
  const steps = Math.max(1, Math.ceil(dt / (1 / 240)))
  const h = dt / steps
  for (let i = 0; i < steps; i++) {
    state.v += ((target - state.x) * stiffness - state.v * damping) * h
    state.x += state.v * h
  }
  return state
}

if (typeof module !== 'undefined') module.exports = { springImpulse, springSettle, fallDistance, springEasing, springStep }
