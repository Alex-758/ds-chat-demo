import { openDB } from 'idb'
import { create } from 'zustand'
import type { MessageUsage } from './api/types.js'
import type { ConnectionSnapshot, Parameters, Price, Rates } from './connections/types.js'
import { convertAmount, exchangeRateSnapshot, type ExchangeRate } from './exchangeRate.js'

export type UsageRecord = {
  id: string
  sessionId: string
  messageId: string
  createdAt: number
  endedAt?: number
  connection: ConnectionSnapshot
  model: string
  parameters: Parameters
  status: 'pending' | 'done' | 'error' | 'stopped'
  usage?: MessageUsage
  price?: Price
  priceSource: 'custom' | 'reference'
  exchangeRate?: ExchangeRate
  error?: string
}
export const useUsage = create<{ records: UsageRecord[]; ready: boolean; error: boolean }>(() => ({
  records: [],
  ready: false,
  error: false,
}))
const database = () =>
  openDB('ds-chat-usage', 1, {
    upgrade(db) {
      db.createObjectStore('requests', { keyPath: 'id' })
    },
  })
let loading: Promise<void> | undefined
let writes = Promise.resolve()
export const flushUsage = () => writes
export const initUsage = () =>
  (loading ??= (async () => {
    try {
      const db = await database()
      const records: UsageRecord[] = await db.getAll('requests')
      db.close()
      // Requests left pending by a tab closing are retained as interrupted, with any reported usage.
      const merged = new Map(
        records.map((r) => [
          r.id,
          r.status === 'pending' ? { ...r, status: 'stopped' as const } : r,
        ])
      )
      useUsage.getState().records.forEach((r) => merged.set(r.id, r))
      useUsage.setState({
        records: [...merged.values()].sort((a, b) => b.createdAt - a.createdAt),
        ready: true,
        error: false,
      })
    } catch {
      useUsage.setState({ ready: true, error: true })
      loading = undefined
    }
  })())
export const saveUsage = (record: UsageRecord) => {
  useUsage.setState((s) => ({ records: [record, ...s.records.filter((r) => r.id !== record.id)] }))
  writes = writes.then(async () => {
    try {
      const db = await database()
      await db.put('requests', record)
      db.close()
    } catch {
      useUsage.setState({ error: true })
    }
  })
}
export const clearUsage = async () => {
  await writes
  const db = await database()
  await db.clear('requests')
  db.close()
  useUsage.setState({ records: [], error: false })
}
export const inputTokens = (u?: MessageUsage) =>
  u ? u.input_tokens + u.cache_read_input_tokens + u.cache_creation_input_tokens : 0
export const totalTokens = (u?: MessageUsage) => inputTokens(u) + (u?.output_tokens ?? 0)
export const cacheHitRate = (u?: MessageUsage) =>
  u?.complete && u.cache_reported !== false && inputTokens(u)
    ? u.cache_read_input_tokens / inputTokens(u)
    : undefined
export function ratesFor(price: Price, input: number, time: number): Rates {
  let rates: Rates =
    price.scheduled && time >= Date.parse(price.scheduled.from) ? price.scheduled.rates : price
  if (price.peak) {
    const { utcOffsetMinutes, weekdays, hours, holidays } = price.peak
    const local = new Date(time + utcOffsetMinutes * 60000)
    const hour = local.getUTCHours() + local.getUTCMinutes() / 60
    if (
      weekdays.includes(local.getUTCDay()) &&
      !holidays.includes(local.toISOString().slice(0, 10)) &&
      hours.some(([from, to]) => hour >= from && hour < to)
    ) {
      rates = price.peak.rates
    }
  }
  const tiers = [...(price.tiers ?? []), ...(price.above ? [price.above] : [])].sort(
    (a, b) => a.tokens - b.tokens
  )
  for (const tier of tiers) {
    if (input > tier.tokens) {
      rates = tier.rates
    }
  }
  return rates
}
/** New requests use their saved FX snapshot. Legacy records use the current reference, labelled in UI. */
export function estimateCnyCost(
  record: Pick<UsageRecord, 'price' | 'usage' | 'createdAt' | 'exchangeRate'>
) {
  const cost = estimateCost(record)
  return cost
    ? {
        currency: 'CNY',
        amount: convertAmount(
          cost.amount,
          cost.currency as Rates['currency'],
          'CNY',
          record.exchangeRate ?? exchangeRateSnapshot()
        ),
      }
    : null
}
export function usageTotals(records: UsageRecord[]) {
  let cacheInput = 0,
    knownCacheRead = 0
  let input = 0,
    output = 0,
    cacheRead = 0,
    cacheWrite = 0,
    missing = 0,
    unpriced = 0,
    amount = 0,
    priced = 0
  for (const r of records) {
    input += inputTokens(r.usage)
    output += r.usage?.output_tokens ?? 0
    cacheRead += r.usage?.cache_read_input_tokens ?? 0
    cacheWrite += r.usage?.cache_creation_input_tokens ?? 0
    if (cacheHitRate(r.usage) !== undefined) {
      cacheInput += inputTokens(r.usage)
      knownCacheRead += r.usage?.cache_read_input_tokens ?? 0
    }
    if (!r.usage?.complete) {
      missing++
    }
    const cost = estimateCnyCost(r)
    if (cost) {
      amount += cost.amount
      priced++
    } else {
      unpriced++
    }
  }
  return {
    input,
    output,
    cacheRead,
    cacheWrite,
    missing,
    unpriced,
    hitRate: cacheInput ? knownCacheRead / cacheInput : undefined,
    costs: priced ? formatCost({ currency: 'CNY', amount }) : '—',
  }
}
/** The normalized input excludes cache reads/writes; reasoning is already in output. */
export function estimateCost(
  record: Pick<UsageRecord, 'price' | 'usage' | 'createdAt'>
): { currency: string; amount: number } | null {
  const { price, usage: u } = record
  if (!price || !u?.complete) {
    return null
  }
  const p = ratesFor(price, inputTokens(u), record.createdAt)
  const long = u.cache_creation_long_tokens ?? 0
  if (
    (u.cache_creation_input_tokens - long > 0 && p.cacheWrite === undefined) ||
    (u.cache_read_input_tokens && p.cacheRead === undefined) ||
    (u.cache_creation_long_tokens && p.cacheWriteLong === undefined)
  ) {
    return null
  }
  return {
    currency: p.currency,
    amount:
      (u.input_tokens * p.input +
        u.output_tokens * p.output +
        u.cache_read_input_tokens * (p.cacheRead ?? 0) +
        (u.cache_creation_input_tokens - long) * (p.cacheWrite ?? 0) +
        long * (p.cacheWriteLong ?? 0)) /
      1_000_000,
  }
}
export const formatCost = (cost: { currency: string; amount: number } | null) =>
  cost
    ? `${cost.currency === 'CNY' ? '¥' : '$'}${cost.amount.toFixed(cost.amount < 0.01 ? 6 : 4)}`
    : '—'
