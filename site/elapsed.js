function elapsed(start, now) {
  const seconds = Math.max(0, Math.floor((now - start) / 1000))
  return [
    Math.floor(seconds / 86400),
    Math.floor(seconds / 3600) % 24,
    Math.floor(seconds / 60) % 60,
    seconds % 60,
  ].map(value => String(value).padStart(2, '0'))
}

if (typeof module !== 'undefined') module.exports = { elapsed }
