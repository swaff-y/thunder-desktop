import { beforeEach, describe, expect, it, vi } from 'vitest'

const { ipcRenderer } = await vi.hoisted(async () => {
  const { EventEmitter } = await import('node:events')
  return { ipcRenderer: new EventEmitter() }
})

vi.mock('electron', () => ({ ipcRenderer }))

import { THUNDER_IPC_CHANNELS, thunderApi } from '../thunder-api'

// The preload passes payloads through untouched, so these only need to be
// distinguishable, not real `ChatStatus` / `TurnUsage` shapes.
const PUSH_CHANNELS = [
  ['onStatus', THUNDER_IPC_CHANNELS.chatStatus, { state: 'thinking' }],
  ['onUsage', THUNDER_IPC_CHANNELS.chatUsage, { model: 'm' }],
  ['onConversation', THUNDER_IPC_CHANNELS.chatConversation, { id: 'c', baseUrl: 'u' }],
  ['onTurnId', THUNDER_IPC_CHANNELS.chatTurnId, 'turn-1']
] as const

type PushKey = (typeof PUSH_CHANNELS)[number][0]

// The four subscribers take differently typed callbacks; a pass-through
// test only needs one that accepts anything.
type Subscriber = (callback: (value: unknown) => void) => () => void
const subscriberFor = (key: PushKey): Subscriber => thunderApi.chat[key] as Subscriber

beforeEach(() => {
  ipcRenderer.removeAllListeners()
})

describe('thunderApi.chat push subscriptions', () => {
  it.each(PUSH_CHANNELS)(
    '%s delivers its channel payload without the event',
    (key, channel, payload) => {
      const callback = vi.fn()
      subscriberFor(key)(callback)

      ipcRenderer.emit(channel, { sender: 'event' }, payload)

      expect(callback).toHaveBeenCalledExactlyOnceWith(payload)
    }
  )

  it.each(PUSH_CHANNELS)(
    '%s unsubscribe removes only its own listener',
    (key, channel, payload) => {
      const subscribe = subscriberFor(key)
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
