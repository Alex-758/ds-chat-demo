import { useEffect, useRef, useState } from 'react'
import { useTranslate } from '../../i18n/index.js'
import {
  CATALOG_DATE,
  findModel,
  importCatalog,
  useCatalog,
} from '../../services/connections/catalog.js'
import { saveConnection, useConnections } from '../../services/connections/store.js'
import type { Connection, Price } from '../../services/connections/types.js'
import { Select } from '../base/Select.js'
import { Button } from '../base/Button.js'
import { showToast } from '../base/toastState.js'
import { downloadJson } from './UsageSettings.js'
import { convertAmount, convertPrice, useExchangeRate } from '../../services/exchangeRate.js'
import { ExchangeRateStatus } from './ExchangeRateStatus.js'
import { formatCost, ratesFor } from '../../services/usage.js'
import styles from './ClientSettings.module.css'

export const PricesSettings = () => {
  const t = useTranslate()
  const { models } = useCatalog()
  const fx = useExchangeRate((s) => s.rate)
  const [displayCurrency, setDisplayCurrency] = useState<'CNY' | 'USD'>('CNY')
  const { connections, activeId } = useConnections()
  const [connectionId, setConnectionId] = useState(activeId)
  const connection = connections.find((c) => c.id === connectionId) ?? connections[0]
  const [model, setModel] = useState(connection.model)
  const [catalogSelection, setCatalogSelection] = useState<string>()
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const file = useRef<HTMLInputElement>(null)
  const filtered = models.filter((m) =>
    `${m.provider} ${m.id}`.toLowerCase().includes(search.toLowerCase())
  )
  return (
    <div className={styles.section}>
      <p className={styles.hint}>
        {t('priceCatalogHint', { count: models.length, date: CATALOG_DATE })}
      </p>
      <ExchangeRateStatus />
      <div className={styles.row}>
        <Select
          ariaLabel={t('priceDisplayCurrency')}
          value={displayCurrency}
          options={[
            { value: 'CNY', label: t('currencyCny') },
            { value: 'USD', label: t('currencyUsd') },
          ]}
          onChange={setDisplayCurrency}
        />
        <Button variant="outlined" size="s" onClick={() => file.current?.click()}>
          {t('priceImport')}
        </Button>
        <Button
          variant="outlined"
          size="s"
          onClick={() => downloadJson('ds-chat-models.json', models)}
        >
          {t('priceExport')}
        </Button>
      </div>
      <input
        ref={file}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={(e) => {
          const selected = e.target.files?.[0]
          e.target.value = ''
          if (selected) {
            void selected
              .text()
              .then((text) => {
                const count = importCatalog(JSON.parse(text))
                showToast({ key: 'priceImported', params: { count } })
              })
              .catch(() => showToast({ key: 'priceImportFailed', type: 'error' }))
          }
        }}
      />
      <div className={styles.divider}>
        <div className={styles.row}>
          <Select
            ariaLabel={t('connections')}
            value={connection.id}
            options={connections.map((c) => ({ value: c.id, label: c.name }))}
            onChange={(id) => {
              setConnectionId(id)
              setModel(connections.find((c) => c.id === id)?.model ?? '')
              setCatalogSelection(undefined)
            }}
          />
          <Select
            ariaLabel={t('modelLabel')}
            value={model}
            options={[...new Set([...connection.models, model])].map((value) => ({
              value,
              label: value,
            }))}
            onChange={(value) => {
              setModel(value)
              setCatalogSelection(undefined)
            }}
          />
        </div>
        <PriceEditor
          key={`${connection.id}/${model}/${catalogSelection ?? ''}`}
          connection={connection}
          model={model}
          initialBinding={catalogSelection}
        />
      </div>
      <input
        className={styles.input}
        aria-label={t('priceSearch')}
        placeholder={t('priceSearch')}
        value={search}
        onChange={(e) => {
          setSearch(e.target.value)
          setPage(0)
        }}
      />
      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>{t('modelLabel')}</th>
              <th>{t('inputTokens')}</th>
              <th>{t('outputTokens')}</th>
              <th>{t('cachedTokens')}</th>
            </tr>
          </thead>
          <tbody>
            {filtered.slice(page * 25, page * 25 + 25).map((m) => (
              <tr key={`${m.provider}/${m.id}`}>
                <td>
                  <button
                    onClick={() => {
                      setModel(m.id)
                      setCatalogSelection(`${m.provider}/${m.id}`)
                      setConnectionId(connection.id)
                    }}
                  >
                    {m.id}
                  </button>
                  <div className={styles.hint}>
                    {m.provider}
                    {m.price?.tiers?.length ? ` · ${t('priceTiered')}` : ''}
                    {m.price?.peak ? ` · ${t('priceTimeBased')}` : ''}
                    {m.price ? <PriceSource price={m.price} /> : null}
                  </div>
                </td>
                {(['input', 'output', 'cacheRead'] as const).map((field) => {
                  const rates = m.price ? ratesFor(m.price, 0, Date.now()) : undefined
                  const value = rates?.[field]
                  return (
                    <td key={field}>
                      {value === undefined || !rates
                        ? '—'
                        : formatCost({
                            currency: displayCurrency,
                            amount: convertAmount(value, rates.currency, displayCurrency, fx),
                          })}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className={styles.row}>
        <Button variant="outlined" size="s" disabled={!page} onClick={() => setPage((p) => p - 1)}>
          {t('pricePrevious')}
        </Button>
        <span className={styles.hint}>
          {page + 1} / {Math.max(1, Math.ceil(filtered.length / 25))} · {t('pricePerMillion')}
        </span>
        <Button
          variant="outlined"
          size="s"
          disabled={(page + 1) * 25 >= filtered.length}
          onClick={() => setPage((p) => p + 1)}
        >
          {t('priceNext')}
        </Button>
      </div>
    </div>
  )
}
const PriceEditor = ({
  connection,
  model,
  initialBinding,
}: {
  connection: Connection
  model: string
  initialBinding?: string
}) => {
  const t = useTranslate()
  const fx = useExchangeRate((s) => s.rate)
  const [binding, setBinding] = useState(initialBinding ?? connection.priceModels?.[model] ?? '')
  const reference = findModel(binding || model, binding ? undefined : connection)
  const initial = connection.prices[model] ?? reference?.price
  const dirty = useRef(false)
  const [currency, setCurrency] = useState<'CNY' | 'USD'>('CNY')
  const initialCny = initial ? convertPrice(initial, 'CNY', fx) : undefined
  const [values, setValues] = useState<Record<string, string>>({
    input: initialCny ? numberText(initialCny.input) : '',
    output: initialCny ? numberText(initialCny.output) : '',
    cacheRead: initialCny?.cacheRead === undefined ? '' : numberText(initialCny.cacheRead),
    cacheWrite: initialCny?.cacheWrite === undefined ? '' : numberText(initialCny.cacheWrite),
    cacheWriteLong:
      initialCny?.cacheWriteLong === undefined ? '' : numberText(initialCny.cacheWriteLong),
  })
  const models = useCatalog((s) => s.models)
  const fields = [
    ['input', 'priceInput'],
    ['output', 'priceOutput'],
    ['cacheRead', 'priceCacheRead'],
    ['cacheWrite', 'priceCacheWrite'],
    ['cacheWriteLong', 'priceCacheLong'],
  ] as const
  const [error, setError] = useState(false)
  useEffect(() => {
    if (!dirty.current) {
      const p = initial ? convertPrice(initial, currency, fx) : undefined
      setValues(priceValues(p))
    }
  }, [initial, currency, fx])
  const update = (price: Price | undefined) => {
    const prices = {
      ...Object.fromEntries(Object.entries(connection.prices).filter(([key]) => key !== model)),
      ...(price ? { [model]: price } : {}),
    }
    const priceModels = {
      ...Object.fromEntries(
        Object.entries(connection.priceModels).filter(([key]) => key !== model)
      ),
      ...(binding.trim() ? { [model]: binding.trim() } : {}),
    }
    saveConnection({ ...connection, prices, priceModels }, false)
    const effective = price ?? findModel(model, { ...connection, priceModels })?.price
    dirty.current = false
    setValues(priceValues(effective ? convertPrice(effective, currency, fx) : undefined))
    showToast({ key: 'priceSaved' })
    setError(false)
  }
  return (
    <div className={styles.section}>
      <label className={styles.field}>
        {t('priceBinding')}
        <input
          className={styles.input}
          list="catalog-models"
          value={binding}
          placeholder={model}
          onChange={(e) => {
            setBinding(e.target.value)
            dirty.current = true
            const target = models.find(
              (m) => `${m.provider}/${m.id}` === e.target.value || m.id === e.target.value
            )
            if (target?.price) {
              setValues(priceValues(convertPrice(target.price, currency, fx)))
            }
          }}
        />
        <datalist id="catalog-models">
          {models.map((m) => (
            <option key={`${m.provider}/${m.id}`} value={`${m.provider}/${m.id}`} />
          ))}
        </datalist>
        <span className={styles.hint}>{t('priceMatchHint')}</span>
      </label>
      <div className={styles.row}>
        <span>{t('pricePerMillion')}</span>
        <Select
          ariaLabel={t('priceCurrency')}
          value={currency}
          options={[
            { value: 'CNY', label: t('currencyCny') },
            { value: 'USD', label: t('currencyUsd') },
          ]}
          onChange={(next) => {
            setValues(
              Object.fromEntries(
                Object.entries(values).map(([key, value]) => [
                  key,
                  value === '' ? '' : numberText(convertAmount(Number(value), currency, next, fx)),
                ])
              )
            )
            dirty.current = true
            setCurrency(next)
          }}
        />
      </div>
      <div className={styles.grid}>
        {fields.map(([key, label]) => (
          <label key={key} className={styles.field}>
            {t(label)}
            <input
              type="number"
              min={0}
              step="any"
              className={styles.input}
              value={values[key]}
              placeholder={
                key === 'input' || key === 'output' ? t('priceUnknown') : t('defaultValue')
              }
              onChange={(e) => {
                dirty.current = true
                setValues((v) => ({ ...v, [key]: e.target.value }))
              }}
            />
          </label>
        ))}
      </div>
      {reference?.price ? (
        <div className={styles.hint}>
          <PriceSource price={reference.price} />
          {reference.price.tiers?.length ? ` · ${t('priceTiered')}` : ''}
          {reference.price.peak ? ` · ${t('priceTimeBased')}` : ''}
          <p className={styles.hint}>
            {t(
              reference.price.peak
                ? 'pricePeakHint'
                : reference.price.tiers?.length
                  ? 'priceTiersHint'
                  : 'priceStandardHint'
            )}
          </p>
        </div>
      ) : null}
      <p className={styles.hint}>{t('priceCurrencyHint')}</p>
      {connection.prices[model] ? (
        <p className={styles.hint}>
          {t('priceSource')}: {t('priceCustom')} · {t('originalCurrency')}:{' '}
          {connection.prices[model].currency}
        </p>
      ) : null}
      {error ? (
        <div className={styles.error} role="alert">
          {t('priceInvalid')}
        </div>
      ) : null}
      <div className={styles.row}>
        <Button
          size="m"
          onClick={() => {
            if (
              !values.input ||
              !values.output ||
              Object.values(values).some(
                (v) => v !== '' && (!Number.isFinite(Number(v)) || Number(v) < 0)
              )
            ) {
              setError(true)
              return
            }
            update({
              currency,
              input: Number(values.input),
              output: Number(values.output),
              ...Object.fromEntries(
                ['cacheRead', 'cacheWrite', 'cacheWriteLong']
                  .filter((k) => values[k] !== '')
                  .map((k) => [k, Number(values[k])])
              ),
            })
          }}
        >
          {t('priceSave')}
        </Button>
        <Button variant="outlined" size="m" onClick={() => update(undefined)}>
          {t('priceReset')}
        </Button>
      </div>
    </div>
  )
}

const numberText = (value: number) => String(Number(value.toFixed(8)))
const priceValues = (price?: Price) =>
  Object.fromEntries(
    (['input', 'output', 'cacheRead', 'cacheWrite', 'cacheWriteLong'] as const).map((key) => [
      key,
      price?.[key] === undefined ? '' : numberText(price[key]),
    ])
  )
const sourceUrl = (value?: string) => {
  try {
    const url = new URL(value ?? '')
    return url.protocol === 'https:' ? url.href : undefined
  } catch {
    return undefined
  }
}
const PriceSource = ({ price }: { price: Price }) => {
  const t = useTranslate()
  const source = sourceUrl(price.source)
  const reference = sourceUrl(price.reference)
  return (
    <div className={styles.hint}>
      {source ? (
        <a className={styles.sourceLink} href={source} target="_blank" rel="noreferrer">
          {t(price.sourceKind === 'official' ? 'priceOfficial' : 'priceReference')}
        </a>
      ) : (
        t('priceReference')
      )}
      {reference ? (
        <>
          {' '}
          ·{' '}
          <a className={styles.sourceLink} href={reference} target="_blank" rel="noreferrer">
            {t('priceOfficialPage')}
          </a>
        </>
      ) : null}
      {price.verifiedAt ? ` · ${price.verifiedAt}` : ''}
      <div>
        {t('originalCurrency')}: {price.currency}
      </div>
    </div>
  )
}
