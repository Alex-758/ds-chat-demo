import { useState } from 'react'
import { useTranslate } from '../../i18n/index.js'
import { useUsage, clearUsage, usageTotals } from '../../services/usage.js'
import { useChatStore } from '../../services/chat/store.js'
import { Button } from '../base/Button.js'
import { Select } from '../base/Select.js'
import { showToast } from '../base/toastState.js'
import { useExchangeRate } from '../../services/exchangeRate.js'
import {
  IconChartOutline16,
  IconTokensOutline16,
  IconMoneyOutline16,
  IconCacheOutline16,
  IconDownloadOutline16,
} from '../base/icons.js'
import { RequestUsage } from '../usage/RequestUsage.js'
import { ExchangeRateStatus } from './ExchangeRateStatus.js'
import styles from './ClientSettings.module.css'

export function downloadJson(name: string, value: unknown) {
  const blob = new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}
export const UsageSettings = () => {
  const t = useTranslate()
  const { records, error, ready } = useUsage()
  const busy = useChatStore((s) => Object.keys(s.streaming).length > 0)
  useExchangeRate((s) => s.rate)
  const [page, setPage] = useState(0)
  const [period, setPeriod] = useState('month')
  const [connection, setConnection] = useState('')
  const [model, setModel] = useState('')
  const [confirm, setConfirm] = useState(false)
  const now = new Date()
  const start =
    period === 'today'
      ? new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
      : period === 'month'
        ? new Date(now.getFullYear(), now.getMonth(), 1).getTime()
        : 0
  const filtered = records.filter(
    (r) =>
      r.createdAt >= start &&
      (!connection || r.connection.id === connection) &&
      (!model || r.model === model)
  )
  const currentPage = Math.min(page, Math.max(0, Math.ceil(filtered.length / 20) - 1))
  const totals = usageTotals(filtered)
  const connections = [
    ...new Map(records.map((r) => [r.connection.id, r.connection.name])).entries(),
  ]
  return (
    <div className={styles.section}>
      <div className={styles.row}>
        <Select
          ariaLabel={t('usageTitle')}
          value={period}
          options={[
            { value: 'today', label: t('today') },
            { value: 'month', label: t('thisMonth') },
            { value: 'all', label: t('allTime') },
          ]}
          onChange={(v) => {
            setPeriod(v)
            setPage(0)
          }}
        />
        <Select
          ariaLabel={t('connections')}
          value={connection}
          options={[
            { value: '', label: t('allConnections') },
            ...connections.map(([value, label]) => ({ value, label })),
          ]}
          onChange={(v) => {
            setConnection(v)
            setPage(0)
          }}
        />
        <Select
          ariaLabel={t('modelLabel')}
          value={model}
          options={[
            { value: '', label: t('allModels') },
            ...[...new Set(records.map((r) => r.model))].map((value) => ({ value, label: value })),
          ]}
          onChange={(v) => {
            setModel(v)
            setPage(0)
          }}
        />
      </div>
      <div className={styles.metrics}>
        <div className={styles.metric}>
          <span>
            <IconChartOutline16 />
            {t('requestCount')}
          </span>
          <strong>{filtered.length.toLocaleString()}</strong>
        </div>
        <div className={styles.metric}>
          <span>
            <IconTokensOutline16 />
            {t('totalTokens')}
          </span>
          <strong>{(totals.input + totals.output).toLocaleString()}</strong>
        </div>
        <div className={styles.metric}>
          <span>
            <IconMoneyOutline16 />
            {t('estimatedCost')}
          </span>
          <strong>{totals.costs}</strong>
        </div>
        <div className={styles.metric}>
          <span>
            <IconCacheOutline16 />
            {t('cacheHitRate')}
          </span>
          <strong>
            {totals.hitRate === undefined ? '—' : `${(totals.hitRate * 100).toFixed(1)}%`}
          </strong>
        </div>
      </div>
      <p className={styles.hint}>
        {t('inputTokens')} {totals.input.toLocaleString()} · {t('outputTokens')}{' '}
        {totals.output.toLocaleString()}
        <br />
        {t('usageMissingCount', { count: totals.missing })} ·{' '}
        {t('priceMissingCount', { count: totals.unpriced })}
      </p>
      <p className={styles.hint}>
        {t('cachedTokens')} {totals.cacheRead.toLocaleString()} · {t('cacheWriteTokens')}{' '}
        {totals.cacheWrite.toLocaleString()}
      </p>
      <p className={styles.hint}>{t('usageScope')}</p>
      <ExchangeRateStatus />
      {error ? (
        <p className={styles.error} role="alert">
          {t('usagePersistenceError')}
        </p>
      ) : null}
      {!ready ? (
        <p className={styles.hint}>{t('sessionLoading')}</p>
      ) : !filtered.length ? (
        <p className={styles.hint}>{t('noUsage')}</p>
      ) : (
        <div className={styles.requests}>
          <p className={styles.hint}>{t('requestListHint')}</p>
          {filtered.slice(currentPage * 20, currentPage * 20 + 20).map((r) => (
            <RequestUsage key={r.id} record={r} />
          ))}
          <div className={styles.row}>
            <Button
              variant="outlined"
              size="s"
              disabled={!currentPage}
              onClick={() => setPage(currentPage - 1)}
            >
              {t('pricePrevious')}
            </Button>
            <span className={styles.hint}>
              {currentPage + 1} / {Math.max(1, Math.ceil(filtered.length / 20))} · {filtered.length}{' '}
              {t('requestCount')}
            </span>
            <Button
              variant="outlined"
              size="s"
              disabled={(currentPage + 1) * 20 >= filtered.length}
              onClick={() => setPage(currentPage + 1)}
            >
              {t('priceNext')}
            </Button>
          </div>
        </div>
      )}
      <div className={styles.row}>
        <Button
          variant="outlined"
          size="m"
          onClick={() =>
            downloadJson(`ds-chat-usage-${new Date().toISOString().slice(0, 10)}.json`, {
              exchangeRate: useExchangeRate.getState().rate,
              records: filtered,
            })
          }
        >
          <IconDownloadOutline16 />
          {t('usageExport')}
        </Button>
        <Button
          variant="dangerOutlined"
          size="m"
          disabled={busy || !records.length}
          onClick={() => {
            if (!confirm) {
              setConfirm(true)
              return
            }
            void clearUsage()
              .then(() => setConfirm(false))
              .catch(() => showToast({ key: 'saveFailedLocal', type: 'error' }))
          }}
        >
          {t(confirm ? 'confirmClearUsage' : 'clearUsage')}
        </Button>
      </div>
    </div>
  )
}
