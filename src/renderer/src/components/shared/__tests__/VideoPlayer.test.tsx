import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import VideoPlayer from "../VideoPlayer";

const fetchMediaUrl = vi.fn();

vi.mock("../../../api/halo", () => ({
  fetchMediaUrl: (...args: unknown[]) => fetchMediaUrl(...args),
}));

vi.mock("../../../hooks/useAuth", () => ({
  useAuth: () => ({ isAuthenticated: true }),
}));

function response(url: string): { data: { url: string; expiresAt: string }; date: null } {
  return { data: { url, expiresAt: new Date(Date.now() + 15 * 60_000).toISOString() }, date: null };
}

function renderPlayer(recordId = "rec-1"): HTMLVideoElement {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { container } = render(
    <QueryClientProvider client={client}>
      <VideoPlayer recordId={recordId} />
    </QueryClientProvider>
  );
  return container.querySelector("video") as HTMLVideoElement;
}

function playbackAt(video: HTMLVideoElement, state: { time: number; paused: boolean }): void {
  let time = state.time;
  Object.defineProperty(video, "currentTime", {
    configurable: true,
    get: () => time,
    set: (value: number) => {
      time = value;
    },
  });
  Object.defineProperty(video, "paused", { configurable: true, get: () => state.paused });
}

describe("VideoPlayer", () => {
  beforeEach(() => {
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
    vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    fetchMediaUrl.mockReset();
  });

  it("plays the leased URL", async () => {
    fetchMediaUrl.mockResolvedValue(response("https://s3.test/a"));
    const video = renderPlayer();
    await vi.waitFor(() => expect(video.src).toBe("https://s3.test/a"));
    expect(fetchMediaUrl).toHaveBeenCalledWith("rec-1");
  });

  it("swaps to a refreshed URL and restores the position of a paused video", async () => {
    fetchMediaUrl
      .mockResolvedValueOnce(response("https://s3.test/a"))
      .mockResolvedValueOnce(response("https://s3.test/b"));
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { container } = render(
      <QueryClientProvider client={client}>
        <VideoPlayer recordId="rec-1" />
      </QueryClientProvider>
    );
    const video = container.querySelector("video") as HTMLVideoElement;
    await vi.waitFor(() => expect(video.src).toBe("https://s3.test/a"));
    playbackAt(video, { time: 42, paused: true });

    await act(() => client.refetchQueries({ queryKey: ["media", "rec-1"] }));
    await vi.waitFor(() => expect(video.src).toBe("https://s3.test/b"));
    video.currentTime = 0;
    act(() => {
      video.dispatchEvent(new Event("loadedmetadata"));
    });

    expect(video.currentTime).toBe(42);
    expect(video.autoplay).toBe(true);
    expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled();
  });

  it("refetches the lease after a stall instead of reloading the old URL", async () => {
    fetchMediaUrl
      .mockResolvedValueOnce(response("https://s3.test/a"))
      .mockResolvedValueOnce(response("https://s3.test/b"));
    const video = renderPlayer();
    await vi.waitFor(() => expect(video.src).toBe("https://s3.test/a"));

    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    act(() => {
      video.dispatchEvent(new Event("stalled"));
      vi.advanceTimersByTime(5000);
    });
    vi.useRealTimers();

    await vi.waitFor(() => expect(video.src).toBe("https://s3.test/b"));
    expect(HTMLMediaElement.prototype.load).not.toHaveBeenCalled();
  });

  it("shows the error state when the lease is refused", async () => {
    fetchMediaUrl.mockRejectedValue(Object.assign(new Error("Not found"), { status: 404 }));
    const video = renderPlayer();
    expect(await screen.findByText("This video could not be loaded.")).toBeTruthy();
    expect(video.getAttribute("src")).toBeNull();
  });
});
