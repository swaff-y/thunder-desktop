import type { EventEmitter } from 'node:events'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('electron', async () => {
  const { EventEmitter } = await import('node:events')
  return { ipcRenderer: new EventEmitter() }
})

import { ipcRenderer as electronIpcRenderer } from 'electron'
import { THUNDER_IPC_CHANNELS, thunderApi } from '../thunder-api'

const ipcRenderer = electronIpcRenderer as unknown as EventEmitter

const PUSH_CHANNELS = [
  ['onStatus', THUNDER_IPC_CHANNELS.chatStatus, { state: 'thinking' }],
  ['onUsage', THUNDER_IPC_CHANNELS.chatUsage, { model: 'm' }],
  ['onConversation', THUNDER_IPC_CHANNELS.chatConversation, { id: 'c', baseUrl: 'u' }],
  ['onTurnId', THUNDER_IPC_CHANNELS.chatTurnId, 'turn-1']
] as const

beforeEach(() => {
  ipcRenderer.removeAllListeners()
})

describe('thunderApi.chat push subscriptions', () => {
  it.each(PUSH_CHANNELS)(
    '%s delivers its channel payload without the event',
    (key, channel, payload) => {
      const callback = vi.fn()
      ;(thunderApi.chat[key] as (cb: (value: unknown) => void) => () => void)(callback)

      ipcRenderer.emit(channel, { sender: 'event' }, payload)

      expect(callback).toHaveBeenCalledExactlyOnceWith(payload)
    }
  )

  it.each(PUSH_CHANNELS)(
    '%s unsubscribe removes only its own listener',
    (key, channel, payload) => {
      const subscribe = thunderApi.chat[key] as (cb: (value: unknown) => void) => () => void
      const first = vi.fn()
      const second = vi.fn()
      const unsubscribeFirst = subscribe(first)
      subscribe(second)

      unsubscribeFirst()
      ipcRenderer.emit(channel, {}, payload)

      expect(first).not.toHaveBeenCalled()
      expect(second).toHaveBeenCalledExactlyOnceWith(payload)
      expect(ipcRenderer.listenerCount(channel)).toBe(1)
    }
  )
})
