import type { Locale } from '../settings.js'
import { formatDate } from '../../utils/format.js'
import { translate } from '../../i18n/index.js'

/** Keep legacy conversation reminders usable without forwarding saved location data. */
export const withoutReminderLocation = (reminder: string | undefined) => {
  if (!reminder) {
    return reminder
  }
  const fields = reminder.split(',')
  return fields.length >= 5 && fields.at(-2) === 'Web'
    ? [...fields.slice(0, 2), '', ...fields.slice(-2)].join(',')
    : reminder
}

/** 模型约定的五项信息；日期与星期使用浏览器本地时区，避免 UTC 日期跨日。 */
export const createLatestReminder = ({ locale }: { locale: Locale }, now = new Date()): string => {
  return [
    formatDate(now),
    new Intl.DateTimeFormat(locale, { weekday: 'long' }).format(now),
    '',
    'Web',
    translate('latestReminderLanguage'),
  ].join(',')
}
