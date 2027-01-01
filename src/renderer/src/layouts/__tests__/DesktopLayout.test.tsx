import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import DesktopLayout from '../DesktopLayout'

// The layout's own wiring is what's under test, so everything it mounts
// beside the drawer is stubbed down to the one seam each one provides.
let chatEnabled = true

vi.mock('../../hooks/useAuth', () => ({
  useAuth: () => ({ logout: vi.fn() })
}))

vi.mock('../../hooks/useSettings', () => ({
  useChatEnabled: () => chatEnabled
}))

vi.mock('../../components/desktop/Sidebar', () => ({
  default: () => null
}))

vi.mock('../../components/desktop/TopBar', () => ({
  default: ({ onAskCatalogue }: { onAskCatalogue: () => void }) => (
    <button type="button" onClick={onAskCatalogue}>
      Ask
    </button>
  )
}))

vi.mock('../../components/chat/ChatPanel', () => ({
  COMPOSER_INPUT_ID: 'chat-composer',
  default: () => null
}))

function Layout(): React.JSX.Element {
  return (
    <MemoryRouter initialEntries={['/']}>
      <DesktopLayout>
        <p>Page</p>
      </DesktopLayout>
    </MemoryRouter>
  )
}

describe('DesktopLayout', () => {
  beforeEach(() => {
    chatEnabled = true
  })

  describe('chat drawer', () => {
    it('opens from Ask and closes from Close', async () => {
      const user = userEvent.setup()
      render(<Layout />)
      expect(screen.queryByRole('dialog', { name: 'Catalogue chat' })).not.toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Ask' }))
      expect(screen.getByRole('dialog', { name: 'Catalogue chat' })).toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Close' }))
      expect(screen.queryByRole('dialog', { name: 'Catalogue chat' })).not.toBeInTheDocument()
    })

    it('closes when chat is turned off and stays closed when it is turned back on', async () => {
      const user = userEvent.setup()
      const { rerender } = render(<Layout />)
      await user.click(screen.getByRole('button', { name: 'Ask' }))
      expect(screen.getByRole('dialog', { name: 'Catalogue chat' })).toBeInTheDocument()

      chatEnabled = false
      rerender(<Layout />)
      expect(screen.queryByRole('dialog', { name: 'Catalogue chat' })).not.toBeInTheDocument()

      chatEnabled = true
      rerender(<Layout />)
      expect(screen.queryByRole('dialog', { name: 'Catalogue chat' })).not.toBeInTheDocument()
    })
  })
})
