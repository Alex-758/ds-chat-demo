import test from 'node:test'
import assert from 'node:assert/strict'
import {
  convertAmount,
  convertPrice,
  exchangeRateSnapshot,
  refreshExchangeRate,
  useExchangeRate,
  validExchangeRate,
  BUNDLED_FX,
  FX_URL,
} from '../src/services/exchangeRate.ts'
import {
  estimateCost,
  estimateCnyCost,
  cacheHitRate,
  usageTotals,
  ratesFor,
} from '../src/services/usage.ts'
import { PRESETS, newConnection } from '../src/services/connections/store.ts'
import { findModel, readCatalog, validPrice } from '../src/services/connections/catalog.ts'
import { normalizeUsage } from '../src/services/api/providers.ts'
import {
  createLatestReminder,
  withoutReminderLocation,
} from '../src/services/chat/latestReminder.ts'

const fx = { ...BUNDLED_FX, usdToCny: 6.8 }
const u = normalizeUsage(
  {
    prompt_tokens: 120,
    prompt_tokens_details: { cached_tokens: 20 },
    completion_tokens: 60,
    completion_tokens_details: { reasoning_tokens: 15 },
  },
  'openai-chat'
)
const record = {
  price: { currency: 'USD', input: 2, output: 10, cacheRead: 0.2 },
  usage: u,
  createdAt: 1,
  exchangeRate: fx,
}
const close = (actual, expected) =>
  assert.ok(Math.abs(actual - expected) < 1e-10, `${actual} != ${expected}`)

test('converts original currencies and every price tier without mutating source prices', () => {
  assert.equal(convertAmount(10, 'USD', 'CNY', fx), 68)
  close(convertAmount(68, 'CNY', 'USD', fx), 10)
  assert.equal(convertAmount(10, 'CNY', 'CNY', fx), 10)
  const price = {
    ...record.price,
    cacheWrite: 2.5,
    cacheWriteLong: 4,
    tiers: [{ tokens: 100, rates: { currency: 'USD', input: 4, output: 20 } }],
    scheduled: { from: '2026-01-01', rates: { currency: 'USD', input: 1, output: 5 } },
    peak: {
      utcOffsetMinutes: 480,
      weekdays: [1],
      hours: [[9, 12]],
      holidays: [],
      calendarYear: 2026,
      rates: { currency: 'USD', input: 4, output: 20 },
    },
  }
  const original = structuredClone(price)
  const cny = convertPrice(price, 'CNY', fx)
  close(cny.input, 13.6)
  close(cny.cacheWriteLong, 27.2)
  close(cny.tiers[0].rates.output, 136)
  close(cny.scheduled.rates.output, 34)
  close(cny.peak.rates.input, 27.2)
  assert.equal(cny.tiers[0].rates.currency, 'CNY')
  assert.deepEqual(price, original)
})

test('historical requests keep their FX snapshot while legacy records explicitly use the current rate', (t) => {
  const previous = useExchangeRate.getState().rate
  t.after(() => useExchangeRate.setState({ rate: previous }))
  const dollars = estimateCost(record).amount
  close(dollars, 0.000804)
  close(estimateCnyCost(record).amount, dollars * 6.8)
  useExchangeRate.setState({ rate: { ...fx, usdToCny: 8 } })
  close(estimateCnyCost(record).amount, dollars * 6.8)
  close(estimateCnyCost({ ...record, exchangeRate: undefined }).amount, dollars * 8)
  const cny = { ...record, price: { ...record.price, currency: 'CNY' } }
  close(estimateCnyCost(cny).amount, dollars)
  const totals = usageTotals([record, cny, { ...record, usage: undefined }])
  assert.equal(totals.costs, `¥${(dollars * 7.8).toFixed(6)}`)
  assert.equal(totals.missing, 1)
  assert.equal(totals.unpriced, 1)
  assert.equal(totals.cacheRead, 40)
  assert.equal(totals.input, 240)
  close(totals.hitRate, 1 / 6)
  assert.equal(cacheHitRate(), undefined)
  assert.equal(cacheHitRate({ ...u, complete: false }), undefined)
  close(cacheHitRate(u), 1 / 6)
  const noCache = normalizeUsage({ prompt_tokens: 500, completion_tokens: 100 }, 'openai-chat')
  assert.equal(cacheHitRate(noCache), undefined)
  close(usageTotals([record, { ...record, usage: noCache }]).hitRate, 1 / 6)
  const snapshot = exchangeRateSnapshot()
  snapshot.usdToCny = 99
  assert.equal(useExchangeRate.getState().rate.usdToCny, 8)
})

test('FX requests deduplicate, cache successful data, validate data and fall back after failures', async (t) => {
  const previous = useExchangeRate.getState()
  t.after(() => useExchangeRate.setState(previous))
  let calls = 0
  const payload = { base: 'USD', quote: 'CNY', date: '2026-11-27', rate: 6.7 }
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls++
    assert.equal(url, FX_URL)
    assert.equal(options.credentials, 'omit')
    assert.equal(options.referrerPolicy, 'no-referrer')
    assert.equal(options.headers, undefined)
    return Response.json(payload)
  })
  useExchangeRate.setState({ rate: { ...BUNDLED_FX }, failed: false })
  const first = refreshExchangeRate(true)
  const second = refreshExchangeRate(true)
  assert.equal(first, second)
  const fetched = await first
  assert.equal(fetched.usdToCny, 6.7)
  await refreshExchangeRate()
  assert.equal(calls, 1)
  assert.equal(useExchangeRate.getState().failed, false)
  assert.ok(validExchangeRate(JSON.parse(localStorage.getItem('ds-chat:exchange-rate:v1'))))
  for (const invalid of [
    { ...payload, rate: 0 },
    { ...payload, rate: -1 },
    { ...payload, rate: '7' },
    { ...payload, date: '2026-02-31' },
    { ...payload, date: '2099-01-01' },
    { ...payload, base: 'EUR' },
  ]) {
    t.mock.method(globalThis, 'fetch', async () => Response.json(invalid))
    const fallback = await refreshExchangeRate(true)
    assert.deepEqual(fallback, fetched)
    assert.equal(useExchangeRate.getState().failed, true)
    assert.equal(useExchangeRate.getState().loading, false)
  }
  t.mock.method(globalThis, 'fetch', () => {
    throw new Error('offline')
  })
  assert.deepEqual(await refreshExchangeRate(true), fetched)
  t.mock.method(globalThis, 'fetch', async () => Response.json(payload))
  await refreshExchangeRate(true)
  assert.equal(useExchangeRate.getState().failed, false)
  assert.equal(validExchangeRate({ ...fx, usdToCny: Infinity }), false)
})

test('provider presets resolve regional prices and keep the custom connection default independent of ordering', () => {
  assert.ok(PRESETS.length >= 15)
  assert.equal(new Set(PRESETS.map((p) => p.id)).size, PRESETS.length)
  assert.equal(newConnection().baseUrl, '')
  for (const id of [
    'alibaba-cn',
    'moonshotai-cn',
    'minimax-cn',
    'groq',
    'cerebras',
    'siliconflow-cn',
  ]) {
    const preset = PRESETS.find((p) => p.id === id)
    assert.ok(preset)
    const c = newConnection(preset)
    const info = findModel(c.model, c)
    assert.ok(info, `${id}/${c.model}`)
    assert.equal(info.provider, id)
  }
  const domestic = findModel(
    'qwen3.8-max',
    newConnection(PRESETS.find((p) => p.id === 'alibaba-cn'))
  )
  assert.equal(domestic.price.currency, 'CNY')
  assert.equal(domestic.price.input, 12)
  assert.equal(domestic.price.sourceKind, 'official')
  assert.equal(
    findModel('qwen3.8-max', newConnection(PRESETS.find((p) => p.id === 'alibaba'))).price.currency,
    'USD'
  )
})

test('official time-based prices use Beijing peak hours and exclude weekends and holidays', () => {
  const price = findModel('deepseek-flash').price
  assert.equal(price.currency, 'CNY')
  assert.equal(price.sourceKind, 'official')
  assert.equal(ratesFor(price, 100, Date.parse('2026-11-30T09:00:00+08:00')).input, 2)
  assert.equal(ratesFor(price, 100, Date.parse('2026-11-30T12:00:00+08:00')).input, 1)
  assert.equal(ratesFor(price, 100, Date.parse('2026-11-30T14:00:00+08:00')).cacheRead, 0.04)
  assert.equal(ratesFor(price, 100, Date.parse('2026-11-30T18:00:00+08:00')).input, 1)
  assert.equal(ratesFor(price, 100, Date.parse('2026-11-29T09:30:00+08:00')).input, 1)
  assert.equal(ratesFor(price, 100, Date.parse('2026-10-01T09:30:00+08:00')).input, 1)
  assert.equal(validPrice(price), true)
  assert.equal(validPrice({ ...price, peak: { ...price.peak, hours: [[12, 9]] } }), false)
  assert.throws(() =>
    readCatalog([
      {
        id: 'test',
        provider: 'test',
        temperature: true,
        vision: false,
        price: {
          ...price,
          peak: { ...price.peak, rates: { currency: 'CNY', input: -1, output: 1 } },
        },
      },
    ])
  )
  const glm = findModel('glm-5.1').price
  assert.equal(ratesFor(glm, 31999, 0).input, 6)
  assert.equal(ratesFor(glm, 32000, 0).input, 8)
})

test('new reminders do not send previously stored location data', () => {
  const reminder = createLatestReminder(
    { locale: 'zh-CN', location: { region: 'CN', province: '上海', city: '上海' } },
    new Date('2026-11-29T12:00:00+08:00')
  )
  assert.ok(!reminder.includes('上海'))
  assert.equal(reminder.split(',')[2], '')
  assert.equal(
    withoutReminderLocation('2026-11-28,Saturday,Shanghai,Web,Chinese'),
    '2026-11-28,Saturday,,Web,Chinese'
  )
})
