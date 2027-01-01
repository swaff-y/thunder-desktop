/**
 * TD-157: the player is an ordinary route, so every way out of it has to stop
 * the video. Rendered under StrictMode, as the app is, because its rehearsal
 * unmount runs the same teardown on an element that then has to play.
 */

import { StrictMode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Link, MemoryRouter, useLocation } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AppRoutes } from '../App'
import { TabHistoryProvider } from '../hooks/useTabHistory'

vi.mock('../hooks/useAuth', () => ({
  useAuth: () => ({ isAuthenticated: true, isLoading: false, logout: vi.fn() })
}))

vi.mock('../hooks/useSettings', () => ({ useChatEnabled: () => true }))
vi.mock('../components/desktop/TopBar', () => ({ default: () => null }))
vi.mock('../components/chat/ChatDrawer', () => ({ default: () => null }))
vi.mock('../pages/Home', () => ({ default: () => <h2>Home page</h2> }))
vi.mock('../pages/CategoryList', () => ({ default: () => <h2>Category page</h2> }))
vi.mock('../pages/CategoryDetail', () => ({ default: () => <h2>Detail page</h2> }))

vi.mock('../api/halo', () => ({
  fetchRecord: async (id: string) => ({
    id,
    name: `Video ${id}`,
    actors: [],
    tags: [],
    images: []
  }),
  watchRecord: async () => {},
  likeRecord: async () => {},
  fetchMediaUrl: async (id: string) => ({
    data: {
      url: `https://media.test/${id}`,
      expiresAt: new Date(Date.now() + 15 * 60_000).toISOString()
    },
    date: null
  })
}))

// Stands in for the links that other surfaces, such as a chat card, hold.
function Links(): React.JSX.Element {
  return (
    <>
      <Link to="/watch/a">Open a</Link>
      <Link to="/watch/b">Open b</Link>
      <Link to="/movies/9">Chat link</Link>
      <p data-testid="path">{useLocation().pathname}</p>
    </>
  )
}

function renderAt(path: string): HTMLElement {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const { container } = render(
    <StrictMode>
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={[path]}>
          <TabHistoryProvider>
            <Links />
            <AppRoutes />
          </TabHistoryProvider>
        </MemoryRouter>
      </QueryClientProvider>
    </StrictMode>
  )
  return container
}

async function playing(container: HTMLElement, id: string): Promise<HTMLVideoElement> {
  return waitFor(() => {
    const videos = container.querySelectorAll('video')
    expect(videos).toHaveLength(1)
    expect(videos[0].getAttribute('src')).toBe(`https://media.test/${id}`)
    return videos[0]
  })
}

/** The media calls made on an element, each with the `src` it held at the time. */
let mediaCalls: Array<{ video: HTMLMediaElement; call: 'pause' | 'load'; src: string | null }>

function expectStopped(video: HTMLVideoElement): void {
  expect(video).not.toBeInTheDocument()
  expect(video.getAttribute('src')).toBeNull()
  const calls = mediaCalls.filter((entry) => entry.video === video)
  expect(calls.some(({ call }) => call === 'pause')).toBe(true)
  // Only a load() with no src makes Chromium close the open media request.
  expect(calls.at(-1)).toMatchObject({ call: 'load', src: null })
}

describe('the watch route', () => {
  beforeEach(() => {
    mediaCalls = []
    for (const call of ['pause', 'load'] as const) {
      vi.spyOn(HTMLMediaElement.prototype, call).mockImplementation(function (
        this: HTMLMediaElement
      ) {
        mediaCalls.push({ video: this, call, src: this.getAttribute('src') })
      })
    }
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it.each([
    { route: 'the sidebar', role: 'button', name: 'Actors', heading: 'Category page' },
    { route: 'a chat link', role: 'link', name: 'Chat link', heading: 'Detail page' },
    { route: 'Back', role: 'button', name: /back/i, heading: 'Home page' }
  ])('stops the video and its download when left by $route', async ({ role, name, heading }) => {
    const user = userEvent.setup()
    const container = renderAt('/')
    await user.click(screen.getByRole('link', { name: 'Open a' }))
    const video = await playing(container, 'a')

    await user.click(screen.getByRole(role, { name }))

    expect(await screen.findByRole('heading', { name: heading })).toBeInTheDocument()
    expectStopped(video)
  })

  it('plays only the second video when one is opened from another', async () => {
    const user = userEvent.setup()
    // b's record is cached by this first visit, so no loading state comes
    // between the two players to unmount the first.
    const container = renderAt('/watch/b')
    await playing(container, 'b')
    await user.click(screen.getByRole('link', { name: 'Open a' }))
    const first = await playing(container, 'a')

    await user.click(screen.getByRole('link', { name: 'Open b' }))

    const second = await playing(container, 'b')
    expect(second).not.toBe(first)
    expectStopped(first)
  })

  it.each(['/', '/actors', '/actors/7'])('goes Back to %s when opened from there', async (from) => {
    const user = userEvent.setup()
    const container = renderAt(from)
    await user.click(screen.getByRole('link', { name: 'Open a' }))
    await playing(container, 'a')

    await user.click(screen.getByRole('button', { name: /back/i }))

    expect(screen.getByTestId('path').textContent).toBe(from)
  })

  it('opens at the top when the page before it was scrolled', async () => {
    const user = userEvent.setup()
    const container = renderAt('/')
    const pane = (): Element => container.querySelector('.desktop-content') as Element
    pane().scrollTop = 400

    await user.click(screen.getByRole('link', { name: 'Open a' }))
    await playing(container, 'a')

    expect(pane().scrollTop).toBe(0)
  })
})
