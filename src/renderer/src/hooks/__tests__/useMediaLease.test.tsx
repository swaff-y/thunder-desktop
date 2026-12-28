import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useMediaLease } from "../useMediaLease";

const fetchMediaUrl = vi.fn();

vi.mock("../../api/halo", () => ({
  fetchMediaUrl: (...args: unknown[]) => fetchMediaUrl(...args),
}));

vi.mock("../useAuth", () => ({
  useAuth: () => ({ isAuthenticated: true }),
}));

function leaseFor(lifetimeMs: number) {
  return () =>
    Promise.resolve({
      data: { url: "https://s3.test/a", expiresAt: new Date(Date.now() + lifetimeMs).toISOString() },
      date: null,
    });
}

function holdLease(): void {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  renderHook(() => useMediaLease("rec-1"), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
}

async function advance(ms: number): Promise<void> {
  await act(() => vi.advanceTimersByTimeAsync(ms));
}

// The timings come from thunder-core; a failure after a thunder-core bump may be
// its retuning, not a break in how this hook wires them.
describe("useMediaLease refresh timing", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    fetchMediaUrl.mockReset();
  });

  it("refetches a 2 s lease no earlier than 15 s after it was issued", async () => {
    fetchMediaUrl.mockImplementation(leaseFor(2_000));
    holdLease();
    await advance(0);
    expect(fetchMediaUrl).toHaveBeenCalledTimes(1);

    await advance(14_999);
    expect(fetchMediaUrl).toHaveBeenCalledTimes(1);

    await advance(1);
    expect(fetchMediaUrl).toHaveBeenCalledTimes(2);
  });

  it("sends at most one request per 15 s while a 2 s lease is held", async () => {
    fetchMediaUrl.mockImplementation(leaseFor(2_000));
    holdLease();
    await advance(120_000);

    expect(fetchMediaUrl).toHaveBeenCalledTimes(9);
  });

  it("refreshes a 15-minute lease one minute before it expires", async () => {
    fetchMediaUrl.mockImplementation(leaseFor(15 * 60_000));
    holdLease();
    await advance(14 * 60_000 - 1);
    expect(fetchMediaUrl).toHaveBeenCalledTimes(1);

    await advance(1);
    expect(fetchMediaUrl).toHaveBeenCalledTimes(2);
  });
});
