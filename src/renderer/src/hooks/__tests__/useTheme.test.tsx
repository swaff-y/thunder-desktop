/**
 * TD-112: the theme the user sees is the preference resolved against the OS
 * appearance, written to `<html data-theme>`.
 */

import { act, render, renderHook, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ThemeProvider } from "../../components/ThemeProvider";
import { bootstrapTheme, useTheme } from "../useTheme";

type Listener = () => void;

let systemIsDark: boolean;
let listeners: Set<Listener>;
const originalMatchMedia = window.matchMedia;

function setSystemDark(next: boolean): void {
  systemIsDark = next;
  act(() => listeners.forEach((listener) => listener()));
}

const appliedTheme = (): string | undefined => document.documentElement.dataset.theme;

beforeEach(() => {
  systemIsDark = false;
  listeners = new Set();
  delete document.documentElement.dataset.theme;
  window.matchMedia = ((query: string) => ({
    get matches() {
      return query === "(prefers-color-scheme: dark)" && systemIsDark;
    },
    media: query,
    addEventListener: (_type: string, listener: Listener) => listeners.add(listener),
    removeEventListener: (_type: string, listener: Listener) => listeners.delete(listener),
  })) as unknown as typeof window.matchMedia;
});

afterEach(() => {
  window.matchMedia = originalMatchMedia;
  window.thunder = {} as typeof window.thunder;
});

describe("ThemeProvider", () => {
  it.each(["original", "light", "dark"] as const)("applies the %s palette", (preference) => {
    render(<ThemeProvider initialPreference={preference}>{null}</ThemeProvider>);

    expect(appliedTheme()).toBe(preference);
  });

  it("follows the OS appearance under System, live", () => {
    function Probe(): React.JSX.Element {
      const { preference, theme } = useTheme();
      return <p>{`${preference}:${theme}`}</p>;
    }
    render(
      <ThemeProvider initialPreference="system">
        <Probe />
      </ThemeProvider>,
    );
    expect(appliedTheme()).toBe("light");
    expect(screen.getByText("system:light")).toBeInTheDocument();

    setSystemDark(true);

    expect(appliedTheme()).toBe("dark");
    expect(screen.getByText("system:dark")).toBeInTheDocument();
  });

  it("ignores the OS appearance under a fixed theme", () => {
    render(<ThemeProvider initialPreference="original">{null}</ThemeProvider>);

    setSystemDark(true);

    expect(appliedTheme()).toBe("original");
  });

  it("previews a new preference without touching the settings file", () => {
    const set = vi.fn();
    window.thunder = { settings: { set } } as unknown as typeof window.thunder;
    const { result } = renderHook(() => useTheme(), {
      wrapper: ({ children }) => <ThemeProvider initialPreference="original">{children}</ThemeProvider>,
    });

    act(() => result.current.setPreference("light"));

    expect(appliedTheme()).toBe("light");
    expect(result.current.preference).toBe("light");
    expect(set).not.toHaveBeenCalled();
  });
});

describe("bootstrapTheme", () => {
  it("applies the saved theme before anything mounts", async () => {
    window.thunder = {
      settings: { get: vi.fn(async () => "dark") },
    } as unknown as typeof window.thunder;

    await expect(bootstrapTheme()).resolves.toBe("dark");
    expect(appliedTheme()).toBe("dark");
  });

  it("resolves a saved System preference against the OS", async () => {
    systemIsDark = true;
    window.thunder = {
      settings: { get: vi.fn(async () => "system") },
    } as unknown as typeof window.thunder;

    await expect(bootstrapTheme()).resolves.toBe("system");
    expect(appliedTheme()).toBe("dark");
  });

  it.each([["bogus"], [undefined]])("falls back to Original for a saved %j", async (saved) => {
    window.thunder = {
      settings: { get: vi.fn(async () => saved) },
    } as unknown as typeof window.thunder;

    await expect(bootstrapTheme()).resolves.toBe("original");
    expect(appliedTheme()).toBe("original");
  });

  it("falls back to Original when the settings bridge is unavailable", async () => {
    window.thunder = {
      settings: { get: vi.fn(async () => Promise.reject(new Error("no ipc"))) },
    } as unknown as typeof window.thunder;

    await expect(bootstrapTheme()).resolves.toBe("original");
    expect(appliedTheme()).toBe("original");
  });
});
