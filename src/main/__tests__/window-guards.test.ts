import { beforeEach, describe, expect, it, vi } from 'vitest'

const openExternalMock = vi.fn()

vi.mock('electron', () => ({
  ipcMain: { handle: vi.fn() },
  shell: {
    openExternal: (...args: unknown[]) => openExternalMock(...args)
  }
}))

import type { WebContents } from 'electron'
import { guardAppWindow } from '../window-guards'

type OpenHandler = (details: { url: string }) => { action: string }
type NavigateListener = (event: { preventDefault: () => void }, url: string) => void

function guardedWindow(appUrl: string): {
  open: (url: string) => { action: string }
  navigate: (url: string) => boolean
} {
  let openHandler: OpenHandler | undefined
  let navigateListener: NavigateListener | undefined
  const contents = {
    setWindowOpenHandler: (handler: OpenHandler): void => {
      openHandler = handler
    },
    on: (channel: string, listener: NavigateListener): void => {
      if (channel === 'will-navigate') navigateListener = listener
    }
  } as unknown as WebContents

  guardAppWindow(contents, appUrl)
  if (!openHandler || !navigateListener) throw new Error('guardAppWindow registered no handlers')
  const handleOpen = openHandler
  const handleNavigate = navigateListener

  return {
    open: (url) => handleOpen({ url }),
    navigate: (url) => {
      const preventDefault = vi.fn()
      handleNavigate({ preventDefault }, url)
      return preventDefault.mock.calls.length > 0
    }
  }
}

const FILE_APP =
  'file:///Applications/Thunder.app/Contents/Resources/app.asar/out/renderer/index.html'
const DEV_APP = 'http://localhost:5173/'

beforeEach(() => {
  openExternalMock.mockReset()
  openExternalMock.mockResolvedValue(undefined)
  vi.spyOn(console, 'warn').mockImplementation(() => undefined)
})

describe('window open handler', () => {
  it.each([
    'https://example.test/page',
    'http://example.test/page',
    'javascript:alert(1)',
    'file:///etc/passwd',
    'not a url'
  ])('denies a new window for %s', (url) => {
    const { open } = guardedWindow(FILE_APP)

    expect(open(url)).toEqual({ action: 'deny' })
  })

  it.each(['https://example.test/page', 'http://example.test/page', 'mailto:a@example.test'])(
    'hands %s to the OS',
    (url) => {
      guardedWindow(FILE_APP).open(url)

      expect(openExternalMock).toHaveBeenCalledExactlyOnceWith(url)
    }
  )

  it.each(['javascript:alert(1)', 'file:///etc/passwd', 'not a url'])(
    'does not hand %s to the system',
    (url) => {
      guardedWindow(FILE_APP).open(url)

      expect(openExternalMock).not.toHaveBeenCalled()
    }
  )
})

describe('will-navigate', () => {
  it.each([
    ['a third-party URL', 'https://example.test/'],
    ['a different file path', 'file:///etc/passwd'],
    ['the app path on another file host', FILE_APP.replace('file:///', 'file://evil.test/')],
    ['a javascript: URL', 'javascript:alert(1)'],
    ['an unparseable target', 'not a url']
  ])('blocks %s from a packaged app', (_label, url) => {
    expect(guardedWindow(FILE_APP).navigate(url)).toBe(true)
  })

  it('allows the app page with a different hash or query', () => {
    const { navigate } = guardedWindow(FILE_APP)

    expect(navigate(`${FILE_APP}#/settings`)).toBe(false)
    expect(navigate(`${FILE_APP}?a=1`)).toBe(false)
  })

  it('blocks a third-party URL from the dev server', () => {
    expect(guardedWindow(DEV_APP).navigate('https://example.test/')).toBe(true)
    expect(guardedWindow(DEV_APP).navigate('http://localhost:9999/')).toBe(true)
  })

  it('allows the dev server origin', () => {
    const { navigate } = guardedWindow(DEV_APP)

    expect(navigate('http://localhost:5173/#/browser')).toBe(false)
    expect(navigate('http://localhost:5173/other')).toBe(false)
  })
})
