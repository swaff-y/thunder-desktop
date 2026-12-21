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

function renderPlayer(): { video: HTMLVideoElement; client: QueryClient } {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { container } = render(
    <QueryClientProvider client={client}>
      <VideoPlayer recordId="rec-1" />
    </QueryClientProvider>
  );
  return { video: container.querySelector("video") as HTMLVideoElement, client };
}

type Playback = { time: number; paused: boolean; readyState: number };

function playbackAt(video: HTMLVideoElement, state: Playback): void {
  let time = state.time;
  Object.defineProperty(video, "currentTime", {
    configurable: true,
    get: () => time,
    set: (value: number) => {
      time = value;
    },
  });
  Object.defineProperty(video, "paused", { configurable: true, get: () => state.paused });
  Object.defineProperty(video, "readyState", { configurable: true, get: () => state.readyState });
}

function fire(video: HTMLVideoElement, type: string): void {
  act(() => {
    video.dispatchEvent(new Event(type));
  });
}

async function refresh(client: QueryClient): Promise<void> {
  await act(() => client.refetchQueries({ queryKey: ["media", "rec-1"] }));
}

function stallPastTimeout(video: HTMLVideoElement): void {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  act(() => {
    video.dispatchEvent(new Event("stalled"));
    vi.advanceTimersByTime(5000);
  });
  vi.useRealTimers();
}

const ERROR_TEXT = "This video could not be loaded.";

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
    const { video } = renderPlayer();
    await vi.waitFor(() => expect(video.src).toBe("https://s3.test/a"));
    expect(video.autoplay).toBe(true);
    expect(fetchMediaUrl).toHaveBeenCalledWith("rec-1");
  });

  it("swaps to a refreshed URL and keeps a paused video paused at its position", async () => {
    fetchMediaUrl
      .mockResolvedValueOnce(response("https://s3.test/a"))
      .mockResolvedValueOnce(response("https://s3.test/b"));
    const { video, client } = renderPlayer();
    await vi.waitFor(() => expect(video.src).toBe("https://s3.test/a"));
    playbackAt(video, { time: 42, paused: true, readyState: HTMLMediaElement.HAVE_ENOUGH_DATA });

    await refresh(client);
    await vi.waitFor(() => expect(video.src).toBe("https://s3.test/b"));
    video.currentTime = 0;
    fire(video, "loadedmetadata");

    expect(video.currentTime).toBe(42);
    expect(video.autoplay).toBe(false);
  });

  it("keeps a playing video playing across a swap", async () => {
    fetchMediaUrl
      .mockResolvedValueOnce(response("https://s3.test/a"))
      .mockResolvedValueOnce(response("https://s3.test/b"));
    const { video, client } = renderPlayer();
    await vi.waitFor(() => expect(video.src).toBe("https://s3.test/a"));
    playbackAt(video, { time: 42, paused: false, readyState: HTMLMediaElement.HAVE_ENOUGH_DATA });

    await refresh(client);
    await vi.waitFor(() => expect(video.src).toBe("https://s3.test/b"));
    video.currentTime = 0;
    fire(video, "loadedmetadata");

    expect(video.currentTime).toBe(42);
    expect(video.autoplay).toBe(true);
    expect(HTMLMediaElement.prototype.pause).not.toHaveBeenCalled();
  });

  it("resumes the position when a refresh lands before the previous load reached metadata", async () => {
    fetchMediaUrl
      .mockResolvedValueOnce(response("https://s3.test/a"))
      .mockResolvedValueOnce(response("https://s3.test/b"))
      .mockResolvedValueOnce(response("https://s3.test/c"));
    const { video, client } = renderPlayer();
    await vi.waitFor(() => expect(video.src).toBe("https://s3.test/a"));
    const playback = { time: 42, paused: false, readyState: HTMLMediaElement.HAVE_ENOUGH_DATA };
    playbackAt(video, playback);

    await refresh(client);
    await vi.waitFor(() => expect(video.src).toBe("https://s3.test/b"));
    Object.assign(playback, { paused: true, readyState: HTMLMediaElement.HAVE_NOTHING });
    video.currentTime = 0;

    await refresh(client);
    await vi.waitFor(() => expect(video.src).toBe("https://s3.test/c"));
    playback.readyState = HTMLMediaElement.HAVE_METADATA;
    fire(video, "loadedmetadata");

    expect(video.currentTime).toBe(42);
    expect(video.autoplay).toBe(true);
  });

  it("keeps a playing video playing when a refresh lands before autoplay resumed", async () => {
    fetchMediaUrl
      .mockResolvedValueOnce(response("https://s3.test/a"))
      .mockResolvedValueOnce(response("https://s3.test/b"))
      .mockResolvedValueOnce(response("https://s3.test/c"));
    const { video, client } = renderPlayer();
    await vi.waitFor(() => expect(video.src).toBe("https://s3.test/a"));
    const playback = { time: 42, paused: false, readyState: HTMLMediaElement.HAVE_ENOUGH_DATA };
    playbackAt(video, playback);

    await refresh(client);
    await vi.waitFor(() => expect(video.src).toBe("https://s3.test/b"));
    Object.assign(playback, { paused: true, readyState: HTMLMediaElement.HAVE_METADATA });
    video.currentTime = 0;
    fire(video, "loadedmetadata");
    expect(video.currentTime).toBe(42);

    await refresh(client);
    await vi.waitFor(() => expect(video.src).toBe("https://s3.test/c"));
    video.currentTime = 0;
    fire(video, "loadedmetadata");

    expect(video.currentTime).toBe(42);
    expect(video.autoplay).toBe(true);
  });

  it("refetches the lease after a stall instead of reloading the old URL", async () => {
    fetchMediaUrl
      .mockResolvedValueOnce(response("https://s3.test/a"))
      .mockResolvedValueOnce(response("https://s3.test/b"));
    const { video } = renderPlayer();
    await vi.waitFor(() => expect(video.src).toBe("https://s3.test/a"));

    stallPastTimeout(video);

    await vi.waitFor(() => expect(video.src).toBe("https://s3.test/b"));
  });

  it("still starts playing when a stall retry lands before first play", async () => {
    fetchMediaUrl
      .mockResolvedValueOnce(response("https://s3.test/a"))
      .mockResolvedValueOnce(response("https://s3.test/b"));
    const { video } = renderPlayer();
    await vi.waitFor(() => expect(video.src).toBe("https://s3.test/a"));
    playbackAt(video, { time: 0, paused: true, readyState: HTMLMediaElement.HAVE_NOTHING });

    stallPastTimeout(video);
    await vi.waitFor(() => expect(video.src).toBe("https://s3.test/b"));
    fire(video, "loadedmetadata");

    expect(video.autoplay).toBe(true);
    expect(video.currentTime).toBe(0);
    expect(HTMLMediaElement.prototype.pause).not.toHaveBeenCalled();
  });

  it("re-resolves once when a URL that played starts failing", async () => {
    fetchMediaUrl
      .mockResolvedValueOnce(response("https://s3.test/a"))
      .mockResolvedValueOnce(response("https://s3.test/b"));
    const { video } = renderPlayer();
    await vi.waitFor(() => expect(video.src).toBe("https://s3.test/a"));
    playbackAt(video, { time: 30, paused: false, readyState: HTMLMediaElement.HAVE_ENOUGH_DATA });
    fire(video, "canplay");

    fire(video, "error");

    await vi.waitFor(() => expect(video.src).toBe("https://s3.test/b"));
    expect(fetchMediaUrl).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(ERROR_TEXT)).toBeNull();
  });

  it("shows the error state when a URL fails before it ever played", async () => {
    fetchMediaUrl.mockResolvedValue(response("https://s3.test/a"));
    const { video } = renderPlayer();
    await vi.waitFor(() => expect(video.src).toBe("https://s3.test/a"));

    fire(video, "error");

    expect(await screen.findByText(ERROR_TEXT)).toBeTruthy();
    expect(fetchMediaUrl).toHaveBeenCalledTimes(1);
  });

  it("shows the error state when the lease is refused", async () => {
    fetchMediaUrl.mockRejectedValue(Object.assign(new Error("Not found"), { status: 404 }));
    const { video } = renderPlayer();
    expect(await screen.findByText(ERROR_TEXT)).toBeTruthy();
    expect(video.getAttribute("src")).toBeNull();
  });
});
