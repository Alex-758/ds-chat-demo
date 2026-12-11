import { useTranslate } from '../../i18n/index.js'
import type { AssistantMessage } from '../../services/chat/types.js'
import { inputTokens, useUsage, usageTotals } from '../../services/usage.js'
import { useExchangeRate } from '../../services/exchangeRate.js'
import { RequestUsage } from '../usage/RequestUsage.js'
import styles from './UsageDetails.module.css'

export const UsageDetails = ({ message }: { message: AssistantMessage }) => {
  const t = useTranslate()
  useExchangeRate((s) => s.rate)
  const records = useUsage((s) => s.records)
  const requests = records.filter((r) => message.requestIds?.includes(r.id))
  const totals = usageTotals(requests)
  const u = message.usage
  if (!requests.length && !u) {
    return null
  }
  return (
    <details className={styles.details}>
      <summary>
        {t('inputTokens')} {(requests.length ? totals.input : inputTokens(u)).toLocaleString()} ·{' '}
        {t('outputTokens')}{' '}
        {(requests.length ? totals.output : (u?.output_tokens ?? 0)).toLocaleString()} ·{' '}
        {totals.costs !== '—' ? `≈ ${totals.costs}` : t('costUnknown')}
        {totals.costs !== '—' && totals.unpriced ? ` · ${t('costIncomplete')}` : ''}
        {(requests.length ? totals.missing > 0 : !u?.complete) ? ` · ${t('usageIncomplete')}` : ''}
      </summary>
      <div className={styles.content}>
        <div>
          {message.connection?.name} · {message.model}
        </div>
        {requests.map((r) => (
          <RequestUsage key={r.id} record={r} />
        ))}
      </div>
    </details>
  )
}
