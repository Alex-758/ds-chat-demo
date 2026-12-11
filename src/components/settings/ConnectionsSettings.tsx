import clsx from 'clsx'
import { useEffect, useId, useRef, useState } from 'react'
import { useTranslate } from '../../i18n/index.js'
import {
  useConnections,
  newConnection,
  PRESETS,
  saveConnection,
  removeConnection,
  selectConnection,
  validateBaseUrl,
} from '../../services/connections/store.js'
import type { Connection, Protocol } from '../../services/connections/types.js'
import { fetchModels } from '../../services/api/providers.js'
import { Button } from '../base/Button.js'
import { Select } from '../base/Select.js'
import { IconChevronDownOutline14, IconLinkOutline16, IconTrashOutline16 } from '../base/icons.js'
import { showToast } from '../base/toastState.js'
import fields from './ClientSettings.module.css'
import styles from './ConnectionsSettings.module.css'

export const PROTOCOLS: { value: Protocol; label: string }[] = [
  { value: 'openai-chat', label: 'OpenAI Chat Completions' },
  { value: 'openai-responses', label: 'OpenAI Responses' },
  { value: 'deepseek', label: 'DeepSeek（Messages）' },
  { value: 'anthropic', label: 'Claude Messages' },
  { value: 'gemini', label: 'Gemini' },
]

type EditorDraft = { value: Connection; models: string; presetId: string }
const createDraft = (connection: Connection): EditorDraft => ({
  value: structuredClone(connection),
  models: connection.models.join('\n'),
  presetId:
    PRESETS.find((p) => p.baseUrl === connection.baseUrl && p.protocol === connection.protocol)
      ?.id ?? 'custom',
})
const modelIds = (models: string) => [
  ...new Set(
    models
      .split(/[\n,]/)
      .map((v) => v.trim())
      .filter(Boolean)
  ),
]
const changed = (draft: EditorDraft | undefined, connection: Connection) =>
  !!draft &&
  (JSON.stringify(draft.value) !== JSON.stringify(connection) ||
    draft.models !== connection.models.join('\n'))
const host = (baseUrl: string) => {
  try {
    return new URL(baseUrl).host
  } catch {
    return ''
  }
}

export const ConnectionsSettings = () => {
  const t = useTranslate()
  const { connections, activeId } = useConnections()
  const [selectedId, setSelectedId] = useState(activeId)
  const [added, setAdded] = useState<Connection | null>(null)
  const [drafts, setDrafts] = useState<Record<string, EditorDraft>>({})
  const selectedButton = useRef<HTMLButtonElement>(null)
  const connection =
    (added?.id === selectedId ? added : connections.find((c) => c.id === selectedId)) ??
    connections[0]
  const draft = drafts[connection.id] ?? createDraft(connection)
  const creating = connection.id === added?.id
  useEffect(() => {
    selectedButton.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [connection.id])
  const updateDraft = (next: EditorDraft) =>
    setDrafts((previous) => ({ ...previous, [connection.id]: next }))
  const clearDraft = (id: string) =>
    setDrafts((previous) =>
      Object.fromEntries(Object.entries(previous).filter(([key]) => key !== id))
    )
  return (
    <div className={styles.workspace}>
      <aside className={styles.connections} aria-label={t('savedConnections')}>
        <div className={styles.listHeading}>
          <span>{t('savedConnections')}</span>
          <span className={styles.count}>{connections.length}</span>
        </div>
        <div className={styles.connectionList}>
          {[...connections, ...(added ? [added] : [])].map((c) => (
            <button
              key={c.id}
              ref={c.id === connection.id ? selectedButton : undefined}
              type="button"
              className={clsx(styles.connection, c.id === connection.id && styles.selected)}
              aria-pressed={c.id === connection.id}
              onClick={() => setSelectedId(c.id)}
            >
              <span className={styles.connectionTitle}>
                <span>{drafts[c.id]?.value.name.trim() || c.name}</span>
                {changed(drafts[c.id], c) || c.id === added?.id ? (
                  <span className={styles.unsavedDot} title={t('unsavedChanges')} />
                ) : null}
              </span>
              <span className={styles.connectionHost}>
                {c.id === added?.id
                  ? t('newConnectionDraft')
                  : host(c.baseUrl) || t('notConfigured')}
              </span>
              {c.id === activeId ? (
                <span className={styles.activeTag}>{t('connectionInUse')}</span>
              ) : null}
            </button>
          ))}
        </div>
        <Button
          variant="outlined"
          size="m"
          className={styles.addButton}
          disabled={creating}
          onClick={() => {
            const next = added ?? newConnection()
            setAdded(next)
            setSelectedId(next.id)
          }}
        >
          <span aria-hidden="true">＋</span>
          {t('addConnection')}
        </Button>
      </aside>
      <ConnectionEditor
        key={connection.id}
        connection={connection}
        state={draft}
        onChange={updateDraft}
        creating={creating}
        dirty={creating || changed(drafts[connection.id], connection)}
        active={connection.id === activeId}
        removable={!creating && connections.length > 1}
        onCancel={() => {
          clearDraft(connection.id)
          if (creating) {
            setAdded(null)
            setSelectedId(activeId)
          }
        }}
        onDelete={() => {
          removeConnection(connection.id)
          clearDraft(connection.id)
          setSelectedId(useConnections.getState().activeId)
        }}
        onSaved={() => {
          clearDraft(connection.id)
          if (creating) {
            setAdded(null)
          }
        }}
      />
    </div>
  )
}

const ConnectionEditor = ({
  connection,
  state,
  onChange,
  creating,
  dirty,
  active,
  removable,
  onCancel,
  onDelete,
  onSaved,
}: {
  connection: Connection
  state: EditorDraft
  onChange: (state: EditorDraft) => void
  creating: boolean
  dirty: boolean
  active: boolean
  removable: boolean
  onCancel: () => void
  onDelete: () => void
  onSaved: () => void
}) => {
  const t = useTranslate()
  const formId = useId()
  const { value: draft, models, presetId } = state
  const [visible, setVisible] = useState(false)
  const [manualModel, setManualModel] = useState(!modelIds(models).includes(draft.model))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [confirm, setConfirm] = useState(false)
  const [editModels, setEditModels] = useState(false)
  const [advanced, setAdvanced] = useState(false)
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])
  const patch = (value: Partial<Connection>) =>
    onChange({ ...state, value: { ...draft, ...value } })
  const preset = PRESETS.find((p) => p.id === presetId)
  const docs = PRESETS.find(
    (p) => p.baseUrl === draft.baseUrl && p.protocol === draft.protocol
  )?.docs
  const available = modelIds(models)
  const choosePreset = (id: string) => {
    const next = PRESETS.find((p) => p.id === id)
    if (!next) {
      return
    }
    request.current?.abort()
    onChange({
      value: {
        ...draft,
        name: !draft.name.trim() || draft.name === preset?.name ? next.name : draft.name,
        protocol: next.protocol,
        baseUrl: next.baseUrl,
        model: next.models[0] ?? '',
        ...(next.baseUrl !== draft.baseUrl ? { apiKey: '', prices: {}, priceModels: {} } : {}),
      },
      models: next.models.join('\n'),
      presetId: id,
    })
    setManualModel(!next.models.length)
    setError('')
  }
  const fetch = async () => {
    if (!validateBaseUrl(draft.baseUrl) || !draft.apiKey.trim()) {
      setError(t('connectionCredentialsRequired'))
      return
    }
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    setError('')
    try {
      const ids = await fetchModels(
        draft,
        AbortSignal.any([controller.signal, AbortSignal.timeout(20000)])
      )
      if (controller.signal.aborted) {
        return
      }
      if (!ids.length) {
        setError(t('connectionModelsEmpty'))
        return
      }
      onChange({
        ...state,
        value: { ...draft, model: ids.includes(draft.model) ? draft.model : ids[0] },
        models: ids.join('\n'),
      })
      setManualModel(false)
      showToast({ key: 'modelsFetched', params: { count: ids.length } })
    } catch (e) {
      if (!controller.signal.aborted) {
        setError(t('connectionFailed', { message: e instanceof Error ? e.message : String(e) }))
      }
    } finally {
      if (!controller.signal.aborted) {
        setBusy(false)
      }
    }
  }
  const save = () => {
    const model = draft.model.trim()
    if (!validateBaseUrl(draft.baseUrl) || !draft.apiKey.trim() || !model) {
      setError(t('connectionRequired'))
      return
    }
    saveConnection(
      {
        ...draft,
        name: draft.name.trim() || preset?.name || connection.name,
        baseUrl: draft.baseUrl.trim().replace(/\/+$/, ''),
        apiKey: draft.apiKey.trim(),
        model,
        models: [...new Set([...available, model])],
      },
      creating || active
    )
    onSaved()
    setError('')
    showToast({ key: 'connectionSaved' })
  }
  return (
    <section className={styles.editor} aria-label={t('connectionConfiguration')}>
      <header className={styles.editorHeader}>
        <div className={styles.editorIdentity}>
          <span className={styles.connectionIcon} aria-hidden="true">
            <IconLinkOutline16 />
          </span>
          <div>
            <h2>{t(creating ? 'addConnection' : 'connectionConfiguration')}</h2>
            <p>{t(creating ? 'connectionCreateHint' : 'connectionEditHint')}</p>
          </div>
        </div>
        {!creating && !active ? (
          <Button
            variant="outlined"
            size="s"
            disabled={dirty || busy}
            onClick={() => selectConnection(connection.id)}
          >
            {t('useConnection')}
          </Button>
        ) : null}
      </header>
      <form
        id={formId}
        className={styles.form}
        onSubmit={(event) => {
          event.preventDefault()
          save()
        }}
      >
        {creating ? (
          <div className={styles.group}>
            <div className={fields.field}>
              <span>{t('providerPreset')}</span>
              <Select
                value={presetId}
                options={PRESETS.map((p) => ({
                  value: p.id,
                  label: p.id === 'custom' ? t('customProvider') : p.name,
                }))}
                onChange={choosePreset}
                ariaLabel={t('providerPreset')}
                disabled={busy}
              />
              <span className={fields.hint}>{t('connectionProviderHint')}</span>
            </div>
          </div>
        ) : null}
        <fieldset className={styles.group} disabled={busy}>
          <div className={styles.groupHeading}>
            <h3>{t('connectionAccess')}</h3>
            {docs ? (
              <a className={fields.sourceLink} href={docs} target="_blank" rel="noreferrer">
                {t('providerDocs')} ↗
              </a>
            ) : null}
          </div>
          <label className={fields.field}>
            <span>{t('apiBaseUrl')}</span>
            <input
              className={fields.input}
              type="url"
              value={draft.baseUrl}
              placeholder="https://api.example.com/v1"
              spellCheck={false}
              onChange={(event) => patch({ baseUrl: event.target.value })}
            />
          </label>
          <div className={fields.field}>
            <label htmlFor={`${formId}-key`}>{t('apiKeyLabel')}</label>
            <div className={styles.keyInput}>
              <input
                id={`${formId}-key`}
                type={visible ? 'text' : 'password'}
                value={draft.apiKey}
                autoComplete="off"
                spellCheck={false}
                placeholder={t('connectionKeyPlaceholder')}
                onChange={(event) => patch({ apiKey: event.target.value })}
              />
              <button type="button" aria-pressed={visible} onClick={() => setVisible(!visible)}>
                {t(visible ? 'hideKey' : 'showKey')}
              </button>
            </div>
          </div>
        </fieldset>
        <fieldset className={styles.group} disabled={busy}>
          <div className={styles.groupHeading}>
            <h3>{t('connectionModelSettings')}</h3>
            <Button variant="outlined" size="s" disabled={busy} onClick={() => void fetch()}>
              {t(busy ? 'fetchingModels' : 'fetchModels')}
            </Button>
          </div>
          <div className={fields.field}>
            <div className={styles.labelRow}>
              <label htmlFor={manualModel || !available.length ? `${formId}-model` : undefined}>
                {t('defaultModel')}
              </label>
              {available.length ? (
                <button
                  type="button"
                  className={styles.textButton}
                  onClick={() => setManualModel(!manualModel)}
                >
                  {t(manualModel ? 'chooseListedModel' : 'manualModel')}
                </button>
              ) : null}
            </div>
            {manualModel || !available.length ? (
              <input
                id={`${formId}-model`}
                className={fields.input}
                value={draft.model}
                placeholder={t('connectionModelPlaceholder')}
                spellCheck={false}
                onChange={(event) => patch({ model: event.target.value })}
              />
            ) : (
              <Select
                ariaLabel={t('defaultModel')}
                value={draft.model}
                options={[...new Set([...available, ...(draft.model ? [draft.model] : [])])].map(
                  (id) => ({ value: id, label: id })
                )}
                onChange={(model) => patch({ model })}
                disabled={busy}
              />
            )}
            <span className={fields.hint}>{t('connectionDefaultModelHint')}</span>
          </div>
          <button
            type="button"
            className={styles.disclosure}
            aria-expanded={editModels}
            aria-controls={`${formId}-models`}
            onClick={() => setEditModels(!editModels)}
          >
            <span>
              {t('manageModels')}
              <span className={styles.count}>{available.length}</span>
            </span>
            <IconChevronDownOutline14 />
          </button>
          {editModels ? (
            <label className={fields.field} id={`${formId}-models`}>
              <span className={styles.srOnly}>{t('modelsLabel')}</span>
              <textarea
                className={fields.textarea}
                value={models}
                spellCheck={false}
                onChange={(event) => onChange({ ...state, models: event.target.value })}
              />
              <span className={fields.hint}>{t('modelListHint')}</span>
            </label>
          ) : null}
        </fieldset>
        <fieldset className={clsx(styles.group, styles.advanced)} disabled={busy}>
          <button
            type="button"
            className={styles.disclosure}
            aria-expanded={advanced}
            aria-controls={`${formId}-advanced`}
            onClick={() => setAdvanced(!advanced)}
          >
            <span>{t('connectionAdvanced')}</span>
            <IconChevronDownOutline14 />
          </button>
          {advanced ? (
            <div className={styles.advancedFields} id={`${formId}-advanced`}>
              <label className={fields.field}>
                <span>{t('connectionName')}</span>
                <input
                  className={fields.input}
                  value={draft.name}
                  placeholder={preset?.name ?? connection.name}
                  onChange={(event) => patch({ name: event.target.value })}
                />
                <span className={fields.hint}>{t('connectionNameHint')}</span>
              </label>
              <div className={fields.field}>
                <span>{t('apiProtocol')}</span>
                <Select
                  ariaLabel={t('apiProtocol')}
                  value={draft.protocol}
                  options={PROTOCOLS}
                  disabled={busy}
                  onChange={(protocol) => patch({ protocol })}
                />
              </div>
              {draft.protocol === 'openai-chat' ? (
                <label className={styles.checkbox}>
                  <input
                    type="checkbox"
                    checked={draft.includeUsage}
                    onChange={(event) => patch({ includeUsage: event.target.checked })}
                  />
                  <span>{t('requestUsage')}</span>
                </label>
              ) : null}
            </div>
          ) : null}
        </fieldset>
        <p className={fields.hint}>{t('connectionLocal')}</p>
      </form>
      <footer className={styles.footer}>
        {error ? (
          <div className={fields.error} role="alert">
            {error}
          </div>
        ) : null}
        <div className={styles.actions}>
          {removable ? (
            <button
              type="button"
              className={clsx(styles.deleteButton, confirm && styles.confirmDelete)}
              disabled={busy}
              onClick={() => (confirm ? onDelete() : setConfirm(true))}
            >
              <IconTrashOutline16 />
              <span>{t(confirm ? 'confirmRemoveConnection' : 'removeConnection')}</span>
            </button>
          ) : null}
          <div className={styles.primaryActions}>
            {creating || dirty ? (
              <Button variant="outlined" size="m" disabled={busy} onClick={onCancel}>
                {t(creating ? 'cancel' : 'discardConnectionChanges')}
              </Button>
            ) : null}
            <Button type="submit" form={formId} size="m" disabled={busy || !dirty}>
              {t(creating ? 'createAndUseConnection' : 'saveConnection')}
            </Button>
          </div>
        </div>
      </footer>
    </section>
  )
}
