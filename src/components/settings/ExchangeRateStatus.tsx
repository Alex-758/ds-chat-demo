import { useTranslate } from '../../i18n/index.js'
import {
  refreshExchangeRate,
  staleExchangeRate,
  useExchangeRate,
} from '../../services/exchangeRate.js'
import { Button } from '../base/Button.js'
import { IconRefreshOutline16 } from '../base/icons.js'
import styles from './ClientSettings.module.css'

export const ExchangeRateStatus = () => {
  const t = useTranslate()
  const { rate, loading, failed } = useExchangeRate()
  return (
    <div className={styles.exchangeRate}>
      <p className={styles.hint}>
        {t('fxRate', { rate: rate.usdToCny.toFixed(4), date: rate.date })}
        {' · '}
        <a href="https://frankfurter.dev/" target="_blank" rel="noreferrer">
          Frankfurter / ECB
        </a>
        <br />
        {t(
          loading
            ? 'fxLoading'
            : failed
              ? !rate.fetchedAt
                ? 'fxFailedBundled'
                : 'fxFailed'
              : !rate.fetchedAt
                ? 'fxBundled'
                : 'fxAuto'
        )}
        {staleExchangeRate(rate) ? ` · ${t('fxStale')}` : ''}
      </p>
      <Button
        variant="outlined"
        size="s"
        disabled={loading}
        onClick={() => void refreshExchangeRate(true)}
      >
        <IconRefreshOutline16 />
        {t('fxRefresh')}
      </Button>
    </div>
  )
}
