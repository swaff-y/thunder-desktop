import { describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import IafdPersonFilter from '../IafdPersonFilter'
import type { IafdPersonNav } from '../useIafdPersonView'

const PERSON_URL = 'https://www.iafd.com/person.rme/id=1111'
const TITLE_URL = 'https://www.iafd.com/title.rme/id=2222'
const PARTNER_URL = 'https://www.iafd.com/person.rme/id=3333'
const SCRIPT_TEXT = '<script>alert(1)</script>'
const IMG_TEXT = '<img src=x onerror=alert(1)>'
const HEADSHOT = 'data:image/jpeg;base64,/9j/4AAQSkZJRg=='

function escape(text: string): string {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}

const PERSON_HTML = `
  <h1>Jay Rock</h1>
  <p class="headshotcaption">Courtesy of nubiles.net</p>
  <p class="bioheading">AKA</p><p class="biodata">Jason<br>Jay</p>
  <p class="bioheading">Birthday</p><p class="biodata">No data</p>
  <table id="personal"><tbody>
    <tr>
      <td><a href="${TITLE_URL}">Real Title</a></td><td>2026</td>
      <td>familystrokes.com</td><td></td><td></td><td>O</td>
    </tr>
    <tr>
      <td>${escape(SCRIPT_TEXT)}</td><td>2020</td>
      <td>${escape(IMG_TEXT)}</td><td>${escape(IMG_TEXT)}</td><td></td><td></td>
    </tr>
  </tbody></table>`

const MATCHUPS_HTML = `
  <div class="row memlight">
    <h3 class="matchuph3"><a href="${PARTNER_URL}">Abby Lee Brazil</a></h3>
    <div class="matchupaka">AKA: Camile</div>
  </div>`

const CAPTURE = {
  href: PERSON_URL,
  person: PERSON_HTML,
  matchups: MATCHUPS_HTML,
  headshot: HEADSHOT
}

function navFor(
  overrides: Partial<IafdPersonNav & { loadURL: (url: string) => boolean }> = {}
): IafdPersonNav & { loadURL: (url: string) => boolean } {
  return {
    url: PERSON_URL,
    readyUrl: PERSON_URL,
    loading: false,
    loadError: null,
    runInPage: vi.fn().mockResolvedValue(CAPTURE),
    loadURL: vi.fn().mockReturnValue(true),
    ...overrides
  }
}

async function renderFiltered(nav = navFor()): Promise<ReturnType<typeof render>> {
  const result = render(
    <IafdPersonFilter nav={nav}>
      <div data-testid="guest" />
    </IafdPersonFilter>
  )
  await act(async () => {})
  return result
}

const guestWrapper = (): HTMLElement => screen.getByTestId('guest').parentElement!

describe('IafdPersonFilter', () => {
  it('shows the four sections and nothing else', async () => {
    await renderFiltered()

    expect(screen.getByRole('heading', { level: 1, name: 'Jay Rock' })).toBeVisible()
    expect(screen.getByRole('article', { name: 'Jay Rock' })).toBeVisible()
    expect(screen.getByAltText('Photo of Jay Rock')).toHaveAttribute('src', HEADSHOT)
    expect(screen.getByText('Courtesy of nubiles.net')).toBeVisible()
    expect(screen.getByRole('region', { name: 'Vital stats' })).toBeVisible()
    expect(screen.getByText('Birthday').nextElementSibling).toHaveTextContent('No data')
    expect(screen.getByRole('table', { name: 'Performer credits (2)' })).toBeVisible()
    expect(screen.getAllByRole('row')).toHaveLength(3)
    expect(screen.getByRole('region', { name: 'Scene pairings (1)' })).toBeVisible()
    expect(screen.getByRole('link', { name: 'Abby Lee Brazil' })).toBeVisible()
    expect(screen.getByText('AKA: Camile')).toBeVisible()
  })

  it('renders hostile cell text as text', async () => {
    const { container } = await renderFiltered()

    expect(screen.getByRole('rowheader', { name: SCRIPT_TEXT })).toBeVisible()
    expect(screen.getAllByText(IMG_TEXT)).toHaveLength(2)
    expect(container.querySelector('script')).toBeNull()
    expect(container.querySelector('[onerror]')).toBeNull()
    expect(container.querySelector('img[src="x"]')).toBeNull()
  })

  it('opens a clicked title and partner in the embedded browser', async () => {
    const nav = navFor()
    await renderFiltered(nav)

    await userEvent.click(screen.getByRole('link', { name: 'Real Title' }))
    expect(nav.loadURL).toHaveBeenLastCalledWith(TITLE_URL)

    await userEvent.click(screen.getByRole('link', { name: 'Abby Lee Brazil' }))
    expect(nav.loadURL).toHaveBeenLastCalledWith(PARTNER_URL)
  })

  it('swallows a middle-click so no app window opens', async () => {
    const nav = navFor()
    await renderFiltered(nav)

    const notPrevented = fireEvent(
      screen.getByRole('link', { name: 'Real Title' }),
      new MouseEvent('auxclick', { bubbles: true, cancelable: true, button: 1 })
    )

    expect(notPrevented).toBe(false)
    expect(nav.loadURL).not.toHaveBeenCalled()
  })

  it('renders a cell with no usable link as plain text', async () => {
    await renderFiltered()

    expect(screen.getByText('familystrokes.com').closest('a')).toBeNull()
  })

  it('offers the original page, and a way back, moving focus to the new toggle', async () => {
    await renderFiltered()

    await userEvent.click(screen.getByRole('button', { name: 'Show original page' }))
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull()
    expect(screen.getByRole('button', { name: 'Show filtered view' })).toHaveFocus()

    await userEvent.click(screen.getByRole('button', { name: 'Show filtered view' }))
    expect(screen.getByRole('button', { name: 'Show original page' })).toHaveFocus()
  })

  it('keeps the guest out of reach while the overlay covers it, without remounting it', async () => {
    await renderFiltered()
    const guest = screen.getByTestId('guest')
    expect(guestWrapper()).toHaveAttribute('inert')

    await userEvent.click(screen.getByRole('button', { name: 'Show original page' }))
    expect(screen.getByTestId('guest')).toBe(guest)
    expect(guestWrapper()).not.toHaveAttribute('inert')
  })

  it('announces loading and still offers the original page', async () => {
    const nav = navFor({ runInPage: vi.fn().mockReturnValue(new Promise(() => {})) })
    await renderFiltered(nav)

    expect(screen.getByRole('status')).toHaveTextContent('Loading filtered view…')
    expect(guestWrapper()).toHaveAttribute('inert')

    await userEvent.click(screen.getByRole('button', { name: 'Show original page' }))
    expect(screen.getByRole('button', { name: 'Show filtered view' })).toHaveFocus()
  })

  it('leaves any other page untouched', async () => {
    const nav = navFor({ url: TITLE_URL, readyUrl: TITLE_URL })
    await renderFiltered(nav)

    expect(screen.queryByRole('article')).toBeNull()
    expect(screen.queryByRole('status')).toBeNull()
    expect(guestWrapper()).not.toHaveAttribute('inert')
    expect(nav.runInPage).not.toHaveBeenCalled()
  })
})
