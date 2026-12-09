/**
 * TD-110: `openInHaloBrowser` hands an http(s) URL to halo-browser and
 * falls back to the OS default browser. `electron` is mocked at the module
 * boundary, as in dialog.test.ts.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest'

const openExternalMock = vi.fn()
const ipcHandlers = new Map<
  string,
  (event: unknown, ...args: unknown[]) => unknown | Promise<unknown>
>()

vi.mock('electron', () => ({
  ipcMain: {
    handle: (
      channel: string,
      handler: (event: unknown, ...args: unknown[]) => unknown | Promise<unknown>
    ): void => {
      ipcHandlers.set(channel, handler)
    }
  },
  shell: {
    openExternal: (...args: unknown[]) => openExternalMock(...args)
  }
}))

import { THUNDER_IPC_CHANNELS } from '../../../preload/thunder-api'
import { openInHaloBrowser, registerShellHandlers } from '../shell'

const PAGE = 'https://example.test/pic.gif?a=1&b=2'

beforeEach(() => {
  openExternalMock.mockReset()
  openExternalMock.mockResolvedValue(undefined)
  vi.spyOn(console, 'warn').mockImplementation(() => undefined)
})

describe('openInHaloBrowser', () => {
  it.each(['https://example.test/pic.gif?a=1&b=2', 'http://example.test/x'])(
    'opens %s through the halo-browser scheme exactly once',
    async (url) => {
      await expect(openInHaloBrowser(url)).resolves.toBe(true)

      expect(openExternalMock).toHaveBeenCalledTimes(1)
      expect(openExternalMock).toHaveBeenCalledWith(
        `halo-browser://open?url=${encodeURIComponent(url)}`
      )
    }
  )

  it('falls back to the original URL when halo-browser is not installed', async () => {
    openExternalMock.mockRejectedValueOnce(new Error('no handler'))

    await expect(openInHaloBrowser(PAGE)).resolves.toBe(true)

    expect(openExternalMock).toHaveBeenCalledTimes(2)
    expect(openExternalMock).toHaveBeenNthCalledWith(
      1,
      `halo-browser://open?url=${encodeURIComponent(PAGE)}`
    )
    expect(openExternalMock).toHaveBeenLastCalledWith(PAGE)
  })

  it.each([
    'javascript:alert(1)',
    'file:///etc/passwd',
    'halo-browser://open?url=x',
    'mailto:a@example.test',
    'not a url'
  ])('opens nothing for %s', async (url) => {
    await expect(openInHaloBrowser(url)).resolves.toBe(false)

    expect(openExternalMock).not.toHaveBeenCalled()
  })
})

describe('open-in-halo-browser IPC handler', () => {
  function handler(): (event: unknown, ...args: unknown[]) => unknown {
    registerShellHandlers()
    const registered = ipcHandlers.get(THUNDER_IPC_CHANNELS.shellOpenInHaloBrowser)
    if (registered === undefined) throw new Error('handler not registered')
    return registered
  }

  it.each([undefined, null, 42, {}, ''])('rejects %j', async (value) => {
    await expect(handler()({}, value)).rejects.toThrow(/non-empty string URL/)
    expect(openExternalMock).not.toHaveBeenCalled()
  })

  it('opens a valid URL', async () => {
    await expect(handler()({}, PAGE)).resolves.toBe(true)
    expect(openExternalMock).toHaveBeenCalledTimes(1)
  })
})
