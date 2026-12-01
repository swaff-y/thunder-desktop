import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import IafdPersonOverlay from '../IafdPersonOverlay'
import type { IafdPerson, IafdUrl } from '../iafdPerson'
import type { IafdViewState } from '../useIafdPersonView'

const TITLE_URL = 'https://www.iafd.com/title.rme/id=1111' as IafdUrl
const PARTNER_URL = 'https://www.iafd.com/person.rme/id=2222' as IafdUrl
const SCRIPT_TEXT = '<script>alert(1)</script>'
const IMG_TEXT = '<img src=x onerror=alert(1)>'

function link(text: string, href: IafdUrl | null = null): { text: string; href: IafdUrl | null } {
  return { text, href }
}

const PERSON: IafdPerson = {
  name: 'Jay Rock',
  headshot: {
    src: 'https://www.iafd.com/graphics/headshots/jay.jpg' as IafdUrl,
    caption: 'Courtesy of nubiles.net'
  },
  vitals: [
    { label: 'AKA', value: 'Jason\nJay' },
    { label: 'Birthday', value: 'No data' }
  ],
  credits: [
    {
      title: link('Real Title', TITLE_URL),
      year: '2026',
      distributor: link('familystrokes.com'),
      notes: '',
      rev: link(''),
      formats: link('O')
    },
    {
      title: link(SCRIPT_TEXT),
      year: '2020',
      distributor: link(IMG_TEXT),
      notes: IMG_TEXT,
      rev: link(''),
      formats: link('')
    }
  ],
  pairings: [{ name: 'Abby Lee Brazil', person: PARTNER_URL, headshot: null, aka: 'Camile' }]
}

function ready(
  overrides: Partial<{ showOriginal: boolean; toggle: () => void }> = {}
): IafdViewState {
  return { kind: 'ready', person: PERSON, showOriginal: false, toggle: vi.fn(), ...overrides }
}

describe('IafdPersonOverlay', () => {
  it('shows the four sections and nothing else', () => {
    render(<IafdPersonOverlay view={ready()} loadURL={vi.fn()} />)

    expect(screen.getByRole('heading', { level: 1, name: 'Jay Rock' })).toBeVisible()
    expect(screen.getByAltText('Photo of Jay Rock')).toHaveAttribute(
      'src',
      'https://www.iafd.com/graphics/headshots/jay.jpg'
    )
    expect(screen.getByText('Courtesy of nubiles.net')).toBeVisible()
    expect(screen.getByText('Birthday').nextElementSibling).toHaveTextContent('No data')
    expect(screen.getByRole('table', { name: 'Performer credits' })).toBeVisible()
    expect(screen.getAllByRole('row')).toHaveLength(3)
    expect(screen.getByRole('link', { name: 'Abby Lee Brazil' })).toBeVisible()
    expect(screen.getByText('AKA: Camile')).toBeVisible()
  })

  it('renders hostile cell text as text', () => {
    const { container } = render(<IafdPersonOverlay view={ready()} loadURL={vi.fn()} />)

    expect(screen.getByRole('rowheader', { name: SCRIPT_TEXT })).toBeVisible()
    expect(screen.getAllByText(IMG_TEXT)).toHaveLength(2)
    expect(container.querySelector('script')).toBeNull()
    expect(container.querySelector('[onerror]')).toBeNull()
    expect(container.querySelector('img[src="x"]')).toBeNull()
  })

  it('opens a clicked title and partner in the embedded browser', async () => {
    const loadURL = vi.fn().mockReturnValue(true)
    render(<IafdPersonOverlay view={ready()} loadURL={loadURL} />)

    await userEvent.click(screen.getByRole('link', { name: 'Real Title' }))
    expect(loadURL).toHaveBeenLastCalledWith(TITLE_URL)

    await userEvent.click(screen.getByRole('link', { name: 'Abby Lee Brazil' }))
    expect(loadURL).toHaveBeenLastCalledWith(PARTNER_URL)
  })

  it('renders a cell with no usable link as plain text', () => {
    render(<IafdPersonOverlay view={ready()} loadURL={vi.fn()} />)

    expect(screen.getByText('familystrokes.com').closest('a')).toBeNull()
  })

  it('offers the original page, and a way back from it', async () => {
    const toggle = vi.fn()
    const { rerender } = render(<IafdPersonOverlay view={ready({ toggle })} loadURL={vi.fn()} />)

    await userEvent.click(screen.getByRole('button', { name: 'Show original page' }))
    expect(toggle).toHaveBeenCalledTimes(1)

    rerender(<IafdPersonOverlay view={ready({ toggle, showOriginal: true })} loadURL={vi.fn()} />)
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Show filtered view' }))
    expect(toggle).toHaveBeenCalledTimes(2)
  })

  it('announces loading while the page is fetched', () => {
    render(<IafdPersonOverlay view={{ kind: 'loading' }} loadURL={vi.fn()} />)

    expect(screen.getByRole('status')).toHaveTextContent('Loading filtered view…')
  })
})
