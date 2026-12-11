import { create } from 'zustand'
import type { Price, Rates } from './connections/types.js'

export type ExchangeRate = {
  usdToCny: number
  date: string
  fetchedAt: number
  source: string
}
export const FX_URL = 'https://api.frankfurter.dev/v2/rate/USD/CNY?providers=ecb'
export const FX_SOURCE =
  'https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html'
// Verified against Frankfurter / ECB on 2026-11-29; used until a live fetch succeeds.
export const BUNDLED_FX: ExchangeRate = {
  usdToCny: 6.6544,
  date: '2026-11-27',
  fetchedAt: 0,
  source: FX_SOURCE,
}
const STORAGE_KEY = 'ds-chat:exchange-rate:v1'
const TTL = 6 * 60 * 60 * 1000
const RETRY = 5 * 60 * 1000
const validDate = (value: unknown) =>
  typeof value === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) &&
  new Date(value).toISOString().slice(0, 10) === value &&
  Date.parse(value) <= Date.now() + 86400000
export function validExchangeRate(value: unknown): value is ExchangeRate {
  if (!value || typeof value !== 'object') {
    return false
  }
  const r = value as ExchangeRate
  return (
    typeof r.usdToCny === 'number' &&
    Number.isFinite(r.usdToCny) &&
    r.usdToCny > 0 &&
    r.usdToCny < 100 &&
    validDate(r.date) &&
    Number.isFinite(r.fetchedAt) &&
    r.fetchedAt >= 0 &&
    r.fetchedAt <= Date.now() + 60000 &&
    r.source === FX_SOURCE
  )
}
function initialRate(): ExchangeRate {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')
    if (validExchangeRate(saved)) {
      return saved
    }
  } catch {
    /* Use the bundled verified reference when storage is unavailable. */
  }
  return BUNDLED_FX
}
export const useExchangeRate = create<{
  rate: ExchangeRate
  loading: boolean
  failed: boolean
}>(() => ({ rate: initialRate(), loading: false, failed: false }))
let pending: Promise<ExchangeRate> | undefined
let lastAttempt = 0
export function refreshExchangeRate(force = false): Promise<ExchangeRate> {
  if (pending) {
    return pending
  }
  const now = Date.now()
  const current = useExchangeRate.getState().rate
  if (
    !force &&
    ((current.fetchedAt && now - current.fetchedAt < TTL) || now - lastAttempt < RETRY)
  ) {
    return Promise.resolve(current)
  }
  lastAttempt = now
  useExchangeRate.setState({ loading: true })
  pending = (async () => {
    await Promise.resolve()
    try {
      const response = await fetch(FX_URL, {
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        signal: AbortSignal.timeout(8000),
      })
      if (!response.ok) {
        throw new Error('Exchange rate unavailable')
      }
      const data: unknown = await response.json()
      if (!data || typeof data !== 'object') {
        throw new Error('Invalid exchange rate')
      }
      const wire = data as { base?: unknown; quote?: unknown; date?: unknown; rate?: unknown }
      const rate = {
        usdToCny: wire.rate,
        date: wire.date,
        fetchedAt: Date.now(),
        source: FX_SOURCE,
      }
      if (wire.base !== 'USD' || wire.quote !== 'CNY' || !validExchangeRate(rate)) {
        throw new Error('Invalid exchange rate')
      }
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(rate))
      } catch {
        /* Keep the rate in memory. */
      }
      useExchangeRate.setState({ rate, failed: false })
      return rate
    } catch {
      useExchangeRate.setState({ failed: true })
      return useExchangeRate.getState().rate
    } finally {
      useExchangeRate.setState({ loading: false })
      pending = undefined
    }
  })()
  return pending
}
export const exchangeRateSnapshot = (): ExchangeRate => ({ ...useExchangeRate.getState().rate })
export const staleExchangeRate = (r: ExchangeRate) => Date.now() - Date.parse(r.date) > 5 * 86400000
export function bindExchangeRateRefresh() {
  const refresh = () => {
    if (document.visibilityState === 'visible') {
      void refreshExchangeRate()
    }
  }
  void refreshExchangeRate()
  window.addEventListener('online', refresh)
  document.addEventListener('visibilitychange', refresh)
  const timer = setInterval(refresh, 60 * 60 * 1000)
  return () => {
    window.removeEventListener('online', refresh)
    document.removeEventListener('visibilitychange', refresh)
    clearInterval(timer)
  }
}
export function convertAmount(
  amount: number,
  from: Rates['currency'],
  to: Rates['currency'],
  fx: ExchangeRate
) {
  return from === to ? amount : from === 'USD' ? amount * fx.usdToCny : amount / fx.usdToCny
}
export function convertPrice(price: Price, currency: Rates['currency'], fx: ExchangeRate): Price {
  const convert = (r: Rates): Rates => ({
    currency,
    input: convertAmount(r.input, r.currency, currency, fx),
    output: convertAmount(r.output, r.currency, currency, fx),
    ...(r.cacheRead === undefined
      ? {}
      : { cacheRead: convertAmount(r.cacheRead, r.currency, currency, fx) }),
    ...(r.cacheWrite === undefined
      ? {}
      : { cacheWrite: convertAmount(r.cacheWrite, r.currency, currency, fx) }),
    ...(r.cacheWriteLong === undefined
      ? {}
      : { cacheWriteLong: convertAmount(r.cacheWriteLong, r.currency, currency, fx) }),
  })
  return {
    ...price,
    ...convert(price),
    ...(price.above ? { above: { ...price.above, rates: convert(price.above.rates) } } : {}),
    ...(price.tiers ? { tiers: price.tiers.map((t) => ({ ...t, rates: convert(t.rates) })) } : {}),
    ...(price.scheduled
      ? { scheduled: { ...price.scheduled, rates: convert(price.scheduled.rates) } }
      : {}),
    ...(price.peak ? { peak: { ...price.peak, rates: convert(price.peak.rates) } } : {}),
  }
}
