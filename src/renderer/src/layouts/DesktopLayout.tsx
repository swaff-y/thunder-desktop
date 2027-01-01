import { useState } from "react";
import { useLocation, useMatch } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { useChatEnabled } from "../hooks/useSettings";
import Sidebar from "../components/desktop/Sidebar";
import TopBar from "../components/desktop/TopBar";
import ChatDrawer from "../components/chat/ChatDrawer";

interface DesktopLayoutProps {
  children: React.ReactNode;
}

export default function DesktopLayout({ children }: DesktopLayoutProps): React.JSX.Element {
  const { logout } = useAuth();
  const location = useLocation();
  const isLogin = location.pathname === "/login";
  const isWatch = useMatch("/watch/:id") !== null;

  // The drawer is mounted beside the page column so the conversation
  // outlives navigation.
  const [chatOpen, setChatOpen] = useState(false);
  const chatEnabled = useChatEnabled();
  // Turning the chat off in Settings closes the drawer for good — turning it
  // back on must not spring it open again.
  if (chatOpen && !chatEnabled) setChatOpen(false);

  function openChat(): void {
    setChatOpen(true);
  }

  function closeChat(): void {
    setChatOpen(false);
  }

  if (isLogin) {
    return <div className="desktop-login-wrapper">{children}</div>;
  }

  return (
    <div className="desktop-layout">
      <Sidebar />
      <div className="desktop-main">
        <TopBar onLogout={logout} onAskCatalogue={openChat} />
        {/* Keyed so the player gets its own scroll position: opened from a
            scrolled page, it would otherwise start with the video off screen. */}
        <div key={isWatch ? "watch" : "page"} className="desktop-content">
          {children}
        </div>
      </div>
      <ChatDrawer open={chatOpen} onClose={closeChat} />

      <style>{`
        .desktop-login-wrapper {
          min-height: 100vh;
        }
        .desktop-layout {
          display: flex;
          height: 100vh;
          background: var(--color-bg);
        }
        .desktop-main {
          flex: 1;
          display: flex;
          flex-direction: column;
          min-width: 0;
        }
        .desktop-content {
          flex: 1;
          padding: var(--space-lg);
          overflow-y: auto;
          overflow-x: hidden;
          min-width: 0;
        }
      `}</style>
    </div>
  );
}
