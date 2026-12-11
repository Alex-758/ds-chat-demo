import { create } from 'zustand'
import { getChatConnection, useChatStore } from '../../services/chat/store.js'

/** 设置弹窗的分组；数据备份与危险操作并入通用设置。 */
export type SettingsSection = 'general' | 'connections' | 'usage' | 'prices'

/** 设置弹窗：侧边栏底部、没有 API Key 时的操作与 401 提示都可以打开；section 为打开时选中的分组 */
export const useSettingsDialog = create(() => ({
  open: false,
  section: 'general' as SettingsSection,
}))

export const openSettings = (section: SettingsSection) =>
  useSettingsDialog.setState({ open: true, section })

export const closeSettings = () => useSettingsDialog.setState({ open: false })

/** 没有 API Key 时打开「连接与模型」，返回是否已有 Key。 */
export const ensureApiKey = () => {
  if (getChatConnection(useChatStore.getState().activeId)?.apiKey) {
    return true
  }
  openSettings('connections')
  return false
}
