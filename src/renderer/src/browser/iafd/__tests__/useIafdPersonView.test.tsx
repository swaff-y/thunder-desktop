import { describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import type { BrowserNav } from '../../useBrowserNav'
import { useIafdPersonView, type IafdViewState } from '../useIafdPersonView'

const A = 'https://www.iafd.com/person.rme/id=aaaa'
const B = 'https://www.iafd.com/person.rme/id=bbbb'
const TITLE = 'https://www.iafd.com/title.rme/id=cccc'

function personHtml(name: string): string {
  return `<h1>${name}</h1><div id="headshot"><img src="/graphics/headshots/${name}.jpg"></div>`
}

function capture(href: string, name: string): { href: string; person: string; matchups: null } {
  return { href, person: personHtml(name), matchups: null }
}

function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((r) => {
    resolve = r
  })
  return { promise, resolve }
}

function navAt(url: string, runInPage: BrowserNav['runInPage'], ready = true): BrowserNav {
  return { url, readyUrl: ready ? url : null, loadError: null, runInPage } as BrowserNav
}

function readyName(state: IafdViewState | null): string | null {
  return state?.kind === 'ready' ? state.person.name : null
}

describe('useIafdPersonView', () => {
  it('is null on a page that is not a person page, and never runs script there', () => {
    const runInPage = vi.fn()
    const { result } = renderHook(() => useIafdPersonView(navAt(TITLE, runInPage)))

    expect(result.current).toBeNull()
    expect(runInPage).not.toHaveBeenCalled()
  })

  it('loads, then shows the person', async () => {
    const runInPage = vi.fn().mockResolvedValue(capture(A, 'Alice'))
    const { result } = renderHook(() => useIafdPersonView(navAt(A, runInPage)))

    expect(result.current).toEqual({ kind: 'loading' })
    await act(async () => {})
    expect(readyName(result.current)).toBe('Alice')
  })

  it.each([
    ['the page no longer parses', { href: A, person: '<p>gone</p>', matchups: null }],
    ['the result is malformed', { href: 42 }],
    ['the result is not an object', 'nope'],
    ['the page navigated to another person', capture(B, 'Bob')]
  ])('falls back to the original page when %s', async (_label, value) => {
    const runInPage = vi.fn().mockResolvedValue(value)
    const { result } = renderHook(() => useIafdPersonView(navAt(A, runInPage)))

    await act(async () => {})
    expect(result.current).toBeNull()
  })

  it('falls back when the script rejects', async () => {
    const runInPage = vi.fn().mockRejectedValue(new Error('no webview'))
    const { result } = renderHook(() => useIafdPersonView(navAt(A, runInPage)))

    await act(async () => {})
    expect(result.current).toBeNull()
  })

  it('falls back while the page shows a load error', async () => {
    const runInPage = vi.fn().mockResolvedValue(capture(A, 'Alice'))
    const { result } = renderHook(() =>
      useIafdPersonView({ ...navAt(A, runInPage), loadError: 'boom' } as BrowserNav)
    )

    await act(async () => {})
    expect(result.current).toBeNull()
  })

  it('discards a late result for A once B is the page, and keeps the overlay up meanwhile', async () => {
    const forA = deferred<unknown>()
    const forB = deferred<unknown>()
    const runInPage = vi.fn().mockReturnValueOnce(forA.promise).mockReturnValueOnce(forB.promise)
    const { result, rerender } = renderHook(({ nav }) => useIafdPersonView(nav), {
      initialProps: { nav: navAt(A, runInPage) }
    })

    rerender({ nav: navAt(B, runInPage) })
    expect(result.current).toEqual({ kind: 'loading' })

    await act(async () => {
      forA.resolve(capture(A, 'Alice'))
    })
    expect(result.current).toEqual({ kind: 'loading' })

    await act(async () => {
      forB.resolve(capture(B, 'Bob'))
    })
    expect(readyName(result.current)).toBe('Bob')
  })

  it('shows loading, not the previous person, between navigation and dom-ready', async () => {
    const runInPage = vi.fn().mockResolvedValue(capture(A, 'Alice'))
    const { result, rerender } = renderHook(({ nav }) => useIafdPersonView(nav), {
      initialProps: { nav: navAt(A, runInPage) }
    })
    await act(async () => {})

    rerender({ nav: navAt(B, runInPage, false) })

    expect(result.current).toEqual({ kind: 'loading' })
  })

  it('toggles to the original page and back, and resets for a new person', async () => {
    const runInPage = vi.fn((code: string) =>
      Promise.resolve(code.includes('bbbb') ? capture(B, 'Bob') : capture(A, 'Alice'))
    )
    const { result, rerender } = renderHook(({ nav }) => useIafdPersonView(nav), {
      initialProps: { nav: navAt(A, runInPage) }
    })
    await act(async () => {})
    const showOriginal = (): boolean | null =>
      result.current?.kind === 'ready' ? result.current.showOriginal : null

    expect(showOriginal()).toBe(false)
    act(() => {
      if (result.current?.kind === 'ready') result.current.toggle()
    })
    expect(showOriginal()).toBe(true)

    rerender({ nav: navAt(B, runInPage) })
    await act(async () => {})
    expect(readyName(result.current)).toBe('Bob')
    expect(showOriginal()).toBe(false)

    act(() => {
      if (result.current?.kind === 'ready') result.current.toggle()
    })
    act(() => {
      if (result.current?.kind === 'ready') result.current.toggle()
    })
    expect(showOriginal()).toBe(false)
  })
})
