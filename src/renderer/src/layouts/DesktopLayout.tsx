import { useEffect, useRef, useState } from "react";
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
  // TD-158: no chat on the player, where the drawer would cover the video.
  const chatOffered = chatEnabled && !isWatch;
  // Turning the chat off in Settings, or arriving at the player, closes the
  // drawer for good — turning it back on, or leaving, must not spring it open
  // again.
  if (chatOpen && !chatOffered) setChatOpen(false);

  // The button the drawer hands the focus back to is not on the player, so
  // the focus would be left on the body. This cleanup runs after the drawer's.
  const playerStartRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (!chatOpen) return;
    return () => {
      if (document.activeElement === document.body) playerStartRef.current?.focus();
    };
  }, [chatOpen]);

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
        <TopBar onLogout={logout} onAskCatalogue={chatOffered ? openChat : undefined} />
        {/* Where the focus lands when the player closes the chat: here before
            the record loads, and one Tab from the player's first control. */}
        {isWatch && (
          <p ref={playerStartRef} tabIndex={-1} className="visually-hidden">
            Player
          </p>
        )}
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
