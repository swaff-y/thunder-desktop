/**
 * TD-111: the embedded Browser tab moved to halo-browser, so a stale
 * `#/browser` hash — a bookmark, a restored window — must land on Home
 * rather than fall through to the `/:category` route.
 */

import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../hooks/useAuth", () => ({
  AuthProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  useAuth: () => ({ isAuthenticated: true, isLoading: false, isLocked: false }),
}));

vi.mock("../hooks/useChatBridge", () => ({
  useChatBridge: () => ({}),
}));

vi.mock("@swaff-y/thunder-core", () => ({
  ChatProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock("../layouts/DesktopLayout", () => ({
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock("../components/chat/ChatWriteTracker", () => ({ default: () => null }));
vi.mock("../components/chat/ChatCapabilitiesTracker", () => ({ default: () => null }));
vi.mock("../pages/Home", () => ({ default: () => <h1>Home page</h1> }));
vi.mock("../pages/CategoryList", () => ({ default: () => <h1>Category page</h1> }));

const App = (await import("../App")).default;

afterEach(() => {
  window.location.hash = "";
});

describe("App routing", () => {
  it("sends a stale #/browser hash to Home", async () => {
    window.location.hash = "#/browser";

    render(<App />);

    expect(await screen.findByRole("heading", { name: "Home page" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Category page" })).not.toBeInTheDocument();
    expect(window.location.hash).toBe("#/");
  });
});
