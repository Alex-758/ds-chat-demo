import { useState } from 'react'
import { useTranslate, type TranslationKey } from '../../i18n/index.js'
import { useConnections } from '../../services/connections/store.js'
import { findModel, reasoningEnabled, useCatalog } from '../../services/connections/catalog.js'
import {
  DEFAULT_PARAMETERS,
  type Connection,
  type Effort,
  type Parameters,
} from '../../services/connections/types.js'
import {
  getChatConfiguration,
  getChatConnection,
  setChatConfiguration,
  useChatStore,
} from '../../services/chat/store.js'
import { useSettings } from '../../services/settings.js'
import { Select } from '../base/Select.js'
import { IconButton } from '../base/IconButton.js'
import { IconSettingsOutline16 } from '../base/icons.js'
import { Modal } from '../base/Modal.js'
import { Button } from '../base/Button.js'
import { openSettings } from '../settings/settingsDialogState.js'
import form from '../settings/ClientSettings.module.css'
import styles from './ChatControls.module.css'

const EFFORT_LABELS: Record<Effort, TranslationKey> = {
  default: 'defaultValue',
  none: 'effortNone',
  minimal: 'effortMinimal',
  low: 'effortLow',
  medium: 'effortMedium',
  high: 'effortHigh',
  xhigh: 'effortXhigh',
  max: 'effortMax',
}
export const ChatControls = ({
  sessionId,
  disabled,
}: {
  sessionId: string | null
  disabled: boolean
}) => {
  const t = useTranslate()
  const { connections } = useConnections()
  useChatStore((s) => (sessionId ? s.sessionCache[sessionId]?.configuration : undefined))
  const config = getChatConfiguration(sessionId)
  const connection = getChatConnection(sessionId)
  const [parametersOpen, setParametersOpen] = useState(false)
  return (
    <>
      <div className={styles.bar}>
        <Select
          value={config.connectionId}
          ariaLabel={t('connections')}
          disabled={disabled}
          placeholder={t('connectionMissing')}
          options={connections.map((c) => ({ value: c.id, label: c.name }))}
          onChange={(id) => {
            const c = connections.find((c) => c.id === id)
            if (!c) {
              return
            }
            setChatConfiguration(sessionId, {
              connectionId: id,
              model: c.model,
              parameters: { ...c.parameters },
            })
          }}
        />
        <Select
          value={config.model}
          ariaLabel={t('modelLabel')}
          disabled={disabled}
          placeholder={config.model}
          options={[...new Set([...(connection?.models ?? []), config.model])]
            .filter(Boolean)
            .map((m) => ({ value: m, label: m }))}
          onChange={(model) =>
            setChatConfiguration(sessionId, {
              ...config,
              model,
              parameters: { ...config.parameters, effort: 'default' },
            })
          }
        />
        <IconButton
          icon={<IconSettingsOutline16 />}
          tooltip={t('parameters')}
          disabled={disabled}
          onClick={() => (connection ? setParametersOpen(true) : openSettings('connections'))}
        />
      </div>
      {parametersOpen && connection ? (
        <ParameterDialog
          key={`${connection.id}/${config.model}`}
          sessionId={sessionId}
          connection={connection}
          onClose={() => setParametersOpen(false)}
        />
      ) : null}
    </>
  )
}
const ParameterDialog = ({
  sessionId,
  connection,
  onClose,
}: {
  sessionId: string | null
  connection: Connection
  onClose: () => void
}) => {
  const t = useTranslate()
  const config = getChatConfiguration(sessionId)
  useCatalog()
  const info = findModel(config.model, connection)
  const thinking = useSettings((s) => s.thinking)
  const [value, setValue] = useState<Parameters>({ ...config.parameters })
  const [error, setError] = useState(false)
  const enabled = reasoningEnabled(info, value.effort, thinking)
  const canSample =
    info?.temperature !== false &&
    !(
      enabled &&
      (connection.protocol === 'deepseek' ||
        connection.protocol === 'anthropic' ||
        /^deepseek/.test(config.model))
    )
  const numeric = (
    key: 'temperature' | 'topP' | 'maxOutputTokens' | 'contextRounds' | 'thinkingBudget',
    label: TranslationKey,
    min: number,
    max: number,
    step = 1,
    disabled = false
  ) => (
    <label className={form.field}>
      {t(label)}
      <input
        className={form.input}
        type="number"
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        value={value[key] ?? ''}
        placeholder={t('defaultValue')}
        onChange={(e) =>
          setValue((v) => ({
            ...v,
            [key]: e.target.value === '' ? undefined : Number(e.target.value),
          }))
        }
      />
      {disabled ? <span className={form.hint}>{t('parameterUnavailable')}</span> : null}
    </label>
  )
  return (
    <Modal
      title={t('parameters')}
      closable
      className={form.parameterDialog}
      mainClassName={form.parameterBody}
      onClose={onClose}
      footer={
        <>
          <Button variant="outlined" size="m" onClick={() => setValue({ ...DEFAULT_PARAMETERS })}>
            {t('resetParameters')}
          </Button>
          <Button
            size="m"
            onClick={() => {
              if (
                [
                  value.temperature,
                  value.topP,
                  value.maxOutputTokens,
                  value.contextRounds,
                  value.thinkingBudget,
                ].some((v) => v !== undefined && !Number.isFinite(v)) ||
                (value.temperature !== undefined &&
                  (value.temperature < 0 ||
                    value.temperature > (connection.protocol === 'anthropic' ? 1 : 2))) ||
                (value.topP !== undefined && (value.topP < 0 || value.topP > 1)) ||
                (value.maxOutputTokens !== undefined &&
                  (!Number.isInteger(value.maxOutputTokens) ||
                    value.maxOutputTokens < 1 ||
                    (connection.protocol === 'anthropic' &&
                      info?.thinking === 'budget' &&
                      enabled &&
                      value.maxOutputTokens <= 1024) ||
                    value.maxOutputTokens > (info?.maxOutput ?? 1048576))) ||
                (value.contextRounds !== undefined &&
                  (!Number.isInteger(value.contextRounds) ||
                    value.contextRounds < 1 ||
                    value.contextRounds > 1000)) ||
                (value.thinkingBudget !== undefined &&
                  (!Number.isInteger(value.thinkingBudget) ||
                    value.thinkingBudget <
                      (info?.budgetMin ?? (connection.protocol === 'anthropic' ? 1024 : 0)) ||
                    value.thinkingBudget > (info?.budgetMax ?? 1048576) ||
                    value.thinkingBudget >= (value.maxOutputTokens ?? info?.maxOutput ?? 32768)))
              ) {
                setError(true)
                return
              }
              setChatConfiguration(sessionId, { ...config, parameters: { ...value } })
              onClose()
            }}
          >
            {t('applyParameters')}
          </Button>
        </>
      }
    >
      <div className={form.section}>
        <p className={form.hint}>
          {connection.name} · {config.model}
          <br />
          {t('parametersHint')}
        </p>
        <div className={form.field}>
          {t('effort')}
          <Select
            ariaLabel={t('effort')}
            value={value.effort}
            options={(
              info?.efforts ??
              (info && !info.reasoning
                ? ['default' as const]
                : (['default', 'none', 'low', 'medium', 'high'] as Effort[]))
            ).map((e) => ({ value: e, label: t(EFFORT_LABELS[e]) }))}
            onChange={(effort) => setValue((v) => ({ ...v, effort }))}
          />
        </div>
        <div className={form.grid}>
          {numeric(
            'temperature',
            'temperature',
            0,
            connection.protocol === 'anthropic' ? 1 : 2,
            0.1,
            !canSample
          )}
          {numeric('topP', 'topP', 0, 1, 0.05, !canSample)}
          {numeric('maxOutputTokens', 'maxOutput', 1, info?.maxOutput ?? 1048576)}
          {numeric('contextRounds', 'contextRounds', 1, 1000)}
          {info?.thinking === 'budget'
            ? numeric(
                'thinkingBudget',
                'thinkingBudget',
                info.budgetMin ?? (connection.protocol === 'anthropic' ? 1024 : 0),
                info.budgetMax ?? info.maxOutput ?? 32768
              )
            : null}
        </div>
        <label className={form.field}>
          {t('systemPrompt')}
          <textarea
            className={form.textarea}
            rows={4}
            value={value.systemPrompt}
            onChange={(e) => setValue((v) => ({ ...v, systemPrompt: e.target.value }))}
          />
        </label>
        {error ? (
          <div className={form.error} role="alert">
            {t('invalidParameters')}
          </div>
        ) : null}
      </div>
    </Modal>
  )
}
