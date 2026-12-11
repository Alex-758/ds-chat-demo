import { useTranslate, type TranslationKey } from '../../i18n/index.js'
import { useExchangeRate } from '../../services/exchangeRate.js'
import {
  cacheHitRate,
  estimateCost,
  estimateCnyCost,
  formatCost,
  inputTokens,
  totalTokens,
  type UsageRecord,
} from '../../services/usage.js'
import { IconCacheOutline16, IconTokensOutline16 } from '../base/icons.js'
import styles from './RequestUsage.module.css'

export const STATUS_KEYS: Record<UsageRecord['status'], TranslationKey> = {
  done: 'usageStatusDone',
  pending: 'usageStatusPending',
  error: 'usageStatusError',
  stopped: 'usageStatusStopped',
}
export const RequestUsage = ({ record: r }: { record: UsageRecord }) => {
  const t = useTranslate()
  const currentFx = useExchangeRate((s) => s.rate)
  const fx = r.exchangeRate ?? currentFx
  const u = r.usage
  const hitRate = cacheHitRate(u)
  const original = estimateCost(r)
  const token = (value: number | undefined) => (value === undefined ? '—' : value.toLocaleString())
  const details: [TranslationKey, string][] = [
    ['inputTokens', u ? token(inputTokens(u)) : '—'],
    ['outputTokens', token(u?.output_tokens)],
    ['uncachedTokens', token(u?.input_tokens)],
    ['cachedTokens', u?.cache_reported === false ? '—' : token(u?.cache_read_input_tokens)],
    ['cacheWriteTokens', u?.cache_reported === false ? '—' : token(u?.cache_creation_input_tokens)],
    ['cacheHitRate', hitRate === undefined ? '—' : `${(hitRate * 100).toFixed(1)}%`],
    ['reasoningTokens', token(u?.reasoning_tokens)],
    ['duration', r.endedAt ? `${((r.endedAt - r.createdAt) / 1000).toFixed(1)} s` : '—'],
  ]
  return (
    <details className={styles.request}>
      <summary aria-label={t('requestDetails', { model: r.model })}>
        <span className={styles.model}>{r.model}</span>
        <strong className={styles.amount}>{formatCost(estimateCnyCost(r))}</strong>
        <span className={styles.meta}>
          {r.connection.name} · {new Date(r.createdAt).toLocaleString()}
        </span>
        <span className={styles.status} data-status={r.status}>
          {t(STATUS_KEYS[r.status])}
        </span>
        <span className={styles.tokens}>
          <IconTokensOutline16 />
          {u ? `${totalTokens(u).toLocaleString()} toks` : t('usageUnknown')}
          {u
            ? ` · ${t('inputTokens')} ${inputTokens(u).toLocaleString()} / ${t('outputTokens')} ${u.output_tokens.toLocaleString()}`
            : ''}
        </span>
        <span className={styles.cache}>
          <IconCacheOutline16 />
          {t('cacheHitRate')} {hitRate === undefined ? '—' : `${(hitRate * 100).toFixed(1)}%`}
        </span>
      </summary>
      <div className={styles.body}>
        <dl className={styles.breakdown}>
          {details.map(([key, value]) => (
            <div key={key}>
              <dt>{t(key)}</dt>
              <dd>{value}</dd>
            </div>
          ))}
          {u?.cache_creation_long_tokens ? (
            <div>
              <dt>{t('cacheLongTokens')}</dt>
              <dd>{token(u.cache_creation_long_tokens)}</dd>
            </div>
          ) : null}
        </dl>
        {!u?.complete ? <p>{t('usageIncomplete')}</p> : null}
        <p>{t('cacheIncludedHint')}</p>
        {u?.cache_reported === false ? <p>{t('cacheNotReported')}</p> : null}
        <p>
          {t('priceSource')}:{' '}
          {t(
            r.priceSource === 'custom'
              ? 'priceCustom'
              : r.price?.sourceKind === 'official'
                ? 'priceOfficial'
                : 'priceReference'
          )}
          {r.price?.verifiedAt ? ` · ${r.price.verifiedAt}` : ''}
          {r.price?.peak ? ` · ${t('priceTimeBased')}` : ''}
        </p>
        {original?.currency === 'USD' ? (
          <p>
            {t('originalCost')}: {formatCost(original)} · 1 USD = {fx.usdToCny.toFixed(4)} CNY (
            {fx.date}) · {t(r.exchangeRate ? 'fxSnapshot' : 'fxLegacy')}
          </p>
        ) : null}
        <p>
          {t('effort')}: {r.parameters.effort} · {t('temperature')}:{' '}
          {r.parameters.temperature ?? t('defaultValue')} · Top P:{' '}
          {r.parameters.topP ?? t('defaultValue')}
        </p>
      </div>
    </details>
  )
}
