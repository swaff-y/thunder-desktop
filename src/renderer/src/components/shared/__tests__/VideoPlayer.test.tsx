import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StrictMode, createRef, type Ref } from "react";
import { act, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import VideoPlayer, { type VideoPlayerHandle } from "../VideoPlayer";
import { FRAME_HOLD_MAX_MS } from "../../../hooks/useLeasedVideoSource";
import { MIN_SWAP_INTERVAL_MS } from "../../../hooks/leasedVideoSource";

const fetchMediaUrl = vi.fn();

vi.mock("../../../api/halo", () => ({
  fetchMediaUrl: (...args: unknown[]) => fetchMediaUrl(...args),
}));

vi.mock("../../../hooks/useAuth", () => ({
  useAuth: () => ({ isAuthenticated: true }),
}));

function response(
  url: string,
  lifetimeMs = 15 * 60_000
): { data: { url: string; expiresAt: string }; date: null } {
  return { data: { url, expiresAt: new Date(Date.now() + lifetimeMs).toISOString() }, date: null };
}

function newClient(): QueryClient {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } });
}

function renderPlayer(ref?: Ref<VideoPlayerHandle>): {
  video: HTMLVideoElement;
  frame: HTMLCanvasElement;
  client: QueryClient;
} {
  const client = newClient();
  const { container } = render(
    <QueryClientProvider client={client}>
      <VideoPlayer recordId="rec-1" ref={ref} />
    </QueryClientProvider>
  );
  return {
    video: container.querySelector("video") as HTMLVideoElement,
    frame: container.querySelector("canvas") as HTMLCanvasElement,
    client,
  };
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

async function refresh(client: QueryClient, recordId = "rec-1"): Promise<void> {
  await act(() => client.refetchQueries({ queryKey: ["media", recordId] }));
}

/** Needs fake timers: the caller installs them. */
function stallPastTimeout(video: HTMLVideoElement): void {
  act(() => {
    video.dispatchEvent(new Event("stalled"));
    vi.advanceTimersByTime(5000);
  });
}

function fakeSwapClock(): void {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
}

function passSwapInterval(): void {
  act(() => {
    vi.advanceTimersByTime(MIN_SWAP_INTERVAL_MS);
  });
}

function drawableFrames(video: HTMLVideoElement): void {
  vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue({
    drawImage: vi.fn(),
  } as unknown as CanvasRenderingContext2D);
  Object.defineProperty(video, "videoWidth", { configurable: true, value: 1280 });
  Object.defineProperty(video, "videoHeight", { configurable: true, value: 720 });
}

const ERROR_TEXT = "This video could not be loaded.";

describe("VideoPlayer", () => {
  beforeEach(() => {
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
    vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => {});
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    fetchMediaUrl.mockReset();
  });

  it("plays the leased URL", async () => {
    const warn = vi.spyOn(console, "warn");
    fetchMediaUrl.mockResolvedValue(response("https://s3.test/a"));
    const { video } = renderPlayer();
    await vi.waitFor(() => expect(video.src).toBe("https://s3.test/a"));
    expect(video.autoplay).toBe(true);
    expect(fetchMediaUrl).toHaveBeenCalledWith("rec-1");
    expect(warn).not.toHaveBeenCalled();
  });

  it("plays a lease that was already cached after StrictMode's rehearsal unmount", async () => {
    const client = newClient();
    const now = Date.now();
    client.setQueryData(["media", "rec-1"], {
      url: "https://s3.test/a",
      issuedAt: now,
      expiresAt: now + 15 * 60_000,
    });
    const { container } = render(
      <StrictMode>
        <QueryClientProvider client={client}>
          <VideoPlayer recordId="rec-1" />
        </QueryClientProvider>
      </StrictMode>
    );

    const video = container.querySelector("video");
    expect(video?.getAttribute("src")).toBe("https://s3.test/a");
    expect(video?.autoplay).toBe(true);

    // Were the rehearsal's load remembered, the real load would count as a swap
    // and hold this refresh back for the swap interval.
    fetchMediaUrl.mockResolvedValue(response("https://s3.test/b"));
    await refresh(client);
    await vi.waitFor(() => expect(video?.getAttribute("src")).toBe("https://s3.test/b"));
  });

  it("warns with its lifetime when a lease is shorter than the refresh lead", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    fetchMediaUrl.mockResolvedValue(response("https://s3.test/a", 30_000));
    const { video } = renderPlayer();
    await vi.waitFor(() => expect(video.src).toBe("https://s3.test/a"));

    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toBe("Media lease for rec-1 lasts 30 s, under the refresh lead");
  });

  it("holds the last frame over a refresh swap until the new source can play", async () => {
    const drawImage = vi.fn();
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue({
      drawImage,
    } as unknown as CanvasRenderingContext2D);
    fetchMediaUrl
      .mockResolvedValueOnce(response("https://s3.test/a"))
      .mockResolvedValueOnce(response("https://s3.test/b"));
    const { video, frame, client } = renderPlayer();
    await vi.waitFor(() => expect(video.src).toBe("https://s3.test/a"));
    expect(frame.hidden).toBe(true);
    playbackAt(video, { time: 42, paused: false, readyState: HTMLMediaElement.HAVE_ENOUGH_DATA });
    Object.defineProperty(video, "videoWidth", { configurable: true, value: 1280 });
    Object.defineProperty(video, "videoHeight", { configurable: true, value: 720 });

    await refresh(client);
    await vi.waitFor(() => expect(video.src).toBe("https://s3.test/b"));
    expect(frame.hidden).toBe(false);
    expect(drawImage).toHaveBeenCalledWith(video, 0, 0);
    expect([frame.width, frame.height]).toEqual([1280, 720]);

    fire(video, "loadedmetadata");
    expect(frame.hidden).toBe(false);
    fire(video, "canplay");
    expect(frame.hidden).toBe(true);
    expect(frame.width).toBe(0);
  });

  it("releases the held frame after the hold cap when the new source never settles", async () => {
    fakeSwapClock();
    fetchMediaUrl
      .mockResolvedValueOnce(response("https://s3.test/a"))
      .mockResolvedValueOnce(response("https://s3.test/b"));
    const { video, frame, client } = renderPlayer();
    await vi.waitFor(() => expect(video.src).toBe("https://s3.test/a"));
    playbackAt(video, { time: 42, paused: false, readyState: HTMLMediaElement.HAVE_ENOUGH_DATA });
    drawableFrames(video);

    await refresh(client);
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(video.src).toBe("https://s3.test/b");
    act(() => {
      vi.advanceTimersByTime(FRAME_HOLD_MAX_MS - 1);
    });
    expect(frame.hidden).toBe(false);
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(frame.hidden).toBe(true);
    expect(frame.width).toBe(0);
  });

  it("settles a paused resume once its seek lands, without waiting for canplay", async () => {
    fakeSwapClock();
    fetchMediaUrl
      .mockResolvedValueOnce(response("https://s3.test/a"))
      .mockResolvedValueOnce(response("https://s3.test/b"))
      .mockResolvedValueOnce(response("https://s3.test/c"));
    const { video, frame, client } = renderPlayer();
    await vi.waitFor(() => expect(video.src).toBe("https://s3.test/a"));
    playbackAt(video, { time: 42, paused: true, readyState: HTMLMediaElement.HAVE_ENOUGH_DATA });
    drawableFrames(video);

    await refresh(client);
    await vi.waitFor(() => expect(video.src).toBe("https://s3.test/b"));
    fire(video, "loadedmetadata");
    expect(frame.hidden).toBe(false);
    fire(video, "seeked");
    expect(frame.hidden).toBe(true);

    video.currentTime = 60;
    await refresh(client);
    passSwapInterval();
    await vi.waitFor(() => expect(video.src).toBe("https://s3.test/c"));
    video.currentTime = 0;
    fire(video, "loadedmetadata");

    expect(video.currentTime).toBe(60);
    expect(video.autoplay).toBe(false);
  });

  it("releases the held frame when the player is stopped", async () => {
    fetchMediaUrl
      .mockResolvedValueOnce(response("https://s3.test/a"))
      .mockResolvedValueOnce(response("https://s3.test/b"));
    const handle = createRef<VideoPlayerHandle>();
    const { video, frame, client } = renderPlayer(handle);
    await vi.waitFor(() => expect(video.src).toBe("https://s3.test/a"));
    playbackAt(video, { time: 42, paused: false, readyState: HTMLMediaElement.HAVE_ENOUGH_DATA });
    drawableFrames(video);

    await refresh(client);
    await vi.waitFor(() => expect(video.src).toBe("https://s3.test/b"));
    expect(frame.hidden).toBe(false);
    act(() => handle.current?.stop());

    expect(frame.hidden).toBe(true);
    expect(frame.width).toBe(0);
    expect(video.getAttribute("src")).toBeNull();
  });

  it("applies a burst of refreshes as one swap to the latest URL once the interval passes", async () => {
    fakeSwapClock();
    fetchMediaUrl
      .mockResolvedValueOnce(response("https://s3.test/a"))
      .mockResolvedValueOnce(response("https://s3.test/b"))
      .mockResolvedValueOnce(response("https://s3.test/c"))
      .mockResolvedValueOnce(response("https://s3.test/d"));
    const { video, client } = renderPlayer();
    await vi.waitFor(() => expect(video.src).toBe("https://s3.test/a"));
    const swaps: MutationRecord[] = [];
    const observer = new MutationObserver((records) => swaps.push(...records));
    observer.observe(video, { attributeFilter: ["src"], attributeOldValue: true });

    await refresh(client);
    await vi.waitFor(() => expect(video.src).toBe("https://s3.test/b"));
    await refresh(client);
    await refresh(client);
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(video.src).toBe("https://s3.test/b");

    passSwapInterval();
    expect(video.src).toBe("https://s3.test/d");
    swaps.push(...observer.takeRecords());
    observer.disconnect();
    expect(swaps.map((swap) => swap.oldValue)).toEqual(["https://s3.test/a", "https://s3.test/b"]);
  });

  it("swaps a fault re-resolve in at once when it lands within the interval after a refresh swap", async () => {
    fakeSwapClock();
    fetchMediaUrl
      .mockResolvedValueOnce(response("https://s3.test/a"))
      .mockResolvedValueOnce(response("https://s3.test/b"))
      .mockResolvedValueOnce(response("https://s3.test/c"));
    const { video, client } = renderPlayer();
    await vi.waitFor(() => expect(video.src).toBe("https://s3.test/a"));
    playbackAt(video, { time: 30, paused: false, readyState: HTMLMediaElement.HAVE_ENOUGH_DATA });
    fire(video, "canplay");

    await refresh(client);
    await vi.waitFor(() => expect(video.src).toBe("https://s3.test/b"));
    fire(video, "canplay");
    fire(video, "error");
    await act(() => vi.advanceTimersByTimeAsync(0));

    expect(video.src).toBe("https://s3.test/c");
    expect(screen.queryByText(ERROR_TEXT)).toBeNull();
  });

  it("applies a waiting swap at once when the old URL faults", async () => {
    fakeSwapClock();
    fetchMediaUrl
      .mockResolvedValueOnce(response("https://s3.test/a"))
      .mockResolvedValueOnce(response("https://s3.test/b"))
      .mockResolvedValueOnce(response("https://s3.test/c"));
    const { video, client } = renderPlayer();
    await vi.waitFor(() => expect(video.src).toBe("https://s3.test/a"));
    playbackAt(video, { time: 30, paused: false, readyState: HTMLMediaElement.HAVE_ENOUGH_DATA });

    await refresh(client);
    await vi.waitFor(() => expect(video.src).toBe("https://s3.test/b"));
    await refresh(client);
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(video.src).toBe("https://s3.test/b");

    fire(video, "error");
    await act(() => vi.advanceTimersByTimeAsync(0));

    expect(video.src).toBe("https://s3.test/c");
    expect(fetchMediaUrl).toHaveBeenCalledTimes(3);
    expect(screen.queryByText(ERROR_TEXT)).toBeNull();
  });

  it("resumes each of several players at its own position through two refreshes", async () => {
    fakeSwapClock();
    const leases = new Map<string, number>();
    fetchMediaUrl.mockImplementation(async (recordId: string) => {
      const lease = (leases.get(recordId) ?? 0) + 1;
      leases.set(recordId, lease);
      return response(`https://s3.test/${recordId}/${lease}`);
    });
    const client = newClient();
    const { container } = render(
      <QueryClientProvider client={client}>
        <VideoPlayer recordId="rec-1" />
        <VideoPlayer recordId="rec-2" />
      </QueryClientProvider>
    );
    const [first, second] = Array.from(container.querySelectorAll("video"));
    await vi.waitFor(() => {
      expect(first.src).toBe("https://s3.test/rec-1/1");
      expect(second.src).toBe("https://s3.test/rec-2/1");
    });
    const players = [
      { video: first, recordId: "rec-1", positions: [42, 80] },
      { video: second, recordId: "rec-2", positions: [17, 33] },
    ];
    for (const { video, positions } of players) {
      playbackAt(video, { time: positions[0], paused: false, readyState: HTMLMediaElement.HAVE_ENOUGH_DATA });
    }

    for (const lease of [2, 3]) {
      for (const { recordId } of players) await refresh(client, recordId);
      await act(() => vi.advanceTimersByTimeAsync(0));
      for (const { video, recordId, positions } of players) {
        expect(video.src).toBe(`https://s3.test/${recordId}/${lease}`);
        video.currentTime = 0;
        fire(video, "loadedmetadata");
        fire(video, "canplay");
        expect(video.currentTime).toBe(positions[lease - 2]);
        expect(video.autoplay).toBe(true);
        if (lease === 2) video.currentTime = positions[1];
      }
      passSwapInterval();
    }
    expect(HTMLMediaElement.prototype.pause).not.toHaveBeenCalled();
  });

  it("refetches the lease after a stall instead of reloading the old URL", async () => {
    fetchMediaUrl
      .mockResolvedValueOnce(response("https://s3.test/a"))
      .mockResolvedValueOnce(response("https://s3.test/b"));
    const { video } = renderPlayer();
    await vi.waitFor(() => expect(video.src).toBe("https://s3.test/a"));

    fakeSwapClock();
    stallPastTimeout(video);

    await vi.waitFor(() => expect(video.src).toBe("https://s3.test/b"));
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
