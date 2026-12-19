function elapsed(start, now) {
  const seconds = Math.max(0, Math.floor((now - start) / 1000))
  return [
    Math.floor(seconds / 86400),
    Math.floor(seconds / 3600) % 24,
    Math.floor(seconds / 60) % 60,
    seconds % 60,
  ].map(value => String(value).padStart(2, '0'))
}

function beijingDate(now) {
  // Read UTC fields after shifting to the timer's UTC+08:00 calendar day.
  const date = new Date(now + 8 * 3600 * 1000)
  const weekday = '日一二三四五六'[date.getUTCDay()]
  return {
    dateTime: date.toISOString().slice(0, 10),
    label: `${date.getUTCFullYear()} 年 ${date.getUTCMonth() + 1} 月 ${date.getUTCDate()} 日　星期${weekday}`,
  }
}

if (typeof module !== 'undefined') module.exports = { elapsed, beijingDate }
