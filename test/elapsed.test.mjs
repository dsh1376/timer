import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { elapsed } from '../site/elapsed.mjs'

const html = readFileSync(new URL('../site/index.html', import.meta.url), 'utf8')
const start = Date.parse(html.match(/<time datetime="([^"]+)"/)[1])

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
