/**
 * TD-111: the embedded Browser tab moved to halo-browser, so a stale
 * `#/browser` hash — a bookmark, a restored window — must land on Home
 * rather than fall through to the `/:category` route.
 */

import { render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

vi.mock("../hooks/useAuth", () => ({
  useAuth: () => ({ isAuthenticated: true, isLoading: false }),
}));

vi.mock("../layouts/DesktopLayout", () => ({
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock("../pages/Home", () => ({ default: () => <h1>Home page</h1> }));
vi.mock("../pages/CategoryList", () => ({ default: () => <h1>Category page</h1> }));

const { AppRoutes } = await import("../App");

function CurrentPath(): React.JSX.Element {
  return <p data-testid="path">{useLocation().pathname}</p>;
}

describe("AppRoutes", () => {
  it("sends a stale /browser route to Home", async () => {
    render(
      <MemoryRouter initialEntries={["/browser"]}>
        <AppRoutes />
        <CurrentPath />
      </MemoryRouter>,
    );

    expect(await screen.findByRole("heading", { name: "Home page" })).toBeInTheDocument();
    expect(screen.getByTestId("path")).toHaveTextContent(/^\/$/);
  });
});
