import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { beijingDate, elapsed } from '../site/elapsed.js'

const html = readFileSync(new URL('../site/index.html', import.meta.url), 'utf8')
const start = Date.parse(html.match(/<time id="start" datetime="([^"]+)"/)[1])

for (const [name, instant, expected] of [
  ['起点之前不显示负数', '2026-11-06T15:59:59Z', ['00', '00', '00', '00']],
  ['北京时间零点起算', '2026-11-06T16:00:00Z', ['00', '00', '00', '00']],
  ['未满一秒不进位', '2026-11-07T01:02:03.999+08:00', ['00', '01', '02', '03']],
  ['跨天前一秒', '2026-11-07T23:59:59+08:00', ['00', '23', '59', '59']],
  ['满一天进位', '2026-11-08T00:00:00+08:00', ['01', '00', '00', '00']],
  ['跨年继续累计', '2027-01-01T00:00:00+08:00', ['55', '00', '00', '00']],
  ['周年不重置', '2027-11-07T00:00:00+08:00', ['365', '00', '00', '00']],
]) {
  test(name, () => assert.deepEqual(elapsed(start, Date.parse(instant)), expected))
}

for (const [instant, dateTime, label] of [
  ['2026-10-31T16:00:00Z', '2026-11-01', '2026 年 11 月 1 日　星期日'],
  ['2026-12-31T15:59:59Z', '2026-12-31', '2026 年 12 月 31 日　星期四'],
  ['2026-12-31T16:00:00Z', '2027-01-01', '2027 年 1 月 1 日　星期五'],
  ['2028-02-28T16:00:00Z', '2028-02-29', '2028 年 2 月 29 日　星期二'],
]) {
  test(`北京时间显示 ${label}`, () => {
    assert.deepEqual(beijingDate(Date.parse(instant)), { dateTime, label })
  })
}
