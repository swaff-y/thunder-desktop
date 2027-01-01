import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StrictMode, createRef } from "react";
import { act, render } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import VideoPlayer, { type VideoPlayerHandle } from "../VideoPlayer";
import { POSITION_SAVE_INTERVAL_MS } from "../../../hooks/useLeasedVideoSource";
import { playbackPositions, startPlaybackHistory } from "../../../api/playbackPositions";

const fetchMediaUrl = vi.fn();

vi.mock("../../../api/halo", () => ({
  fetchMediaUrl: (...args: unknown[]) => fetchMediaUrl(...args),
}));

vi.mock("../../../hooks/useAuth", () => ({
  useAuth: () => ({ isAuthenticated: true }),
}));

const URL_A = "https://s3.test/a";
const DURATION = 600;

function lease(url: string) {
  return {
    data: { url, expiresAt: new Date(Date.now() + 15 * 60_000).toISOString() },
    date: null,
  };
}

function mount(options: { resumable?: boolean; id?: string; strict?: boolean } = {}) {
  const { resumable = true, id = "rec-1", strict = false } = options;
  const ref = createRef<VideoPlayerHandle>();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tree = (
    <QueryClientProvider client={client}>
      <VideoPlayer recordId={id} ref={ref} resumable={resumable} />
    </QueryClientProvider>
  );
  const view = render(strict ? <StrictMode>{tree}</StrictMode> : tree);
  const video = view.container.querySelector("video") as HTMLVideoElement;
  const state = { time: 0 };
  Object.defineProperty(video, "currentTime", {
    configurable: true,
    get: () => state.time,
    set: (value: number) => {
      state.time = value;
    },
  });
  // As in Chromium: tearing the element down resets its position.
  video.load = () => {
    state.time = 0;
  };
  Object.defineProperty(video, "duration", { configurable: true, value: DURATION });
  Object.defineProperty(video, "readyState", { configurable: true, value: 4 });
  return { video, state, ref, view };
}

function fire(target: EventTarget, type: string): void {
  act(() => {
    target.dispatchEvent(new Event(type));
  });
}

function savedAt(id = "rec-1"): Promise<number | null> {
  return playbackPositions.resumeAt(id);
}

async function loaded(video: HTMLVideoElement): Promise<void> {
  await vi.waitFor(() => expect(video.src).toBe(URL_A));
}

describe("VideoPlayer resuming", () => {
  let play: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    localStorage.clear();
    startPlaybackHistory("user-1");
    play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
    vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => {});
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    fetchMediaUrl.mockResolvedValue(lease(URL_A));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    fetchMediaUrl.mockReset();
  });

  it("starts at the saved position without calling play", async () => {
    await playbackPositions.save("rec-1", { position: 120, duration: DURATION });
    const { video, state } = mount();
    await loaded(video);
    expect(video.autoplay).toBe(true);
    fire(video, "loadedmetadata");
    expect(state.time).toBe(120);
    expect(play).not.toHaveBeenCalled();
  });

  it("starts at the beginning with nothing saved", async () => {
    const { video, state } = mount();
    await loaded(video);
    fire(video, "loadedmetadata");
    expect(state.time).toBe(0);
  });

  it("does not load before the saved position has been read", async () => {
    let release: (time: number | null) => void = () => {};
    vi.spyOn(playbackPositions, "resumeAt").mockReturnValue(
      new Promise((resolve) => {
        release = resolve;
      })
    );
    const { video, state } = mount();
    await vi.waitFor(() => expect(fetchMediaUrl).toHaveBeenCalled());
    await act(async () => {});
    expect(video.getAttribute("src")).toBeNull();
    await act(async () => release(45));
    await loaded(video);
    fire(video, "loadedmetadata");
    expect(state.time).toBe(45);
  });

  it("keeps a resuming player working under StrictMode", async () => {
    await playbackPositions.save("rec-1", { position: 120, duration: DURATION });
    const { video, state } = mount({ strict: true });
    await loaded(video);
    fire(video, "loadedmetadata");
    expect(state.time).toBe(120);
  });

  it("keeps separate positions for two records", async () => {
    const first = mount({ id: "rec-1" });
    await loaded(first.video);
    first.state.time = 100;
    fire(first.video, "pause");
    first.view.unmount();
    const second = mount({ id: "rec-2" });
    await loaded(second.video);
    second.state.time = 300;
    fire(second.video, "pause");
    await vi.waitFor(async () => expect(await savedAt("rec-2")).toBe(300));
    expect(await savedAt("rec-1")).toBe(100);
  });

  it("saves while playing at most every few seconds", async () => {
    let now = 1_000_000;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    const { video, state } = mount();
    await loaded(video);
    state.time = 50;
    fire(video, "timeupdate");
    expect(await savedAt()).toBe(50);
    now += POSITION_SAVE_INTERVAL_MS - 1;
    state.time = 54;
    fire(video, "timeupdate");
    expect(await savedAt()).toBe(50);
    now += 1;
    state.time = 55;
    fire(video, "timeupdate");
    expect(await savedAt()).toBe(55);
  });

  it("saves on pause", async () => {
    const { video, state } = mount();
    await loaded(video);
    state.time = 80;
    fire(video, "pause");
    expect(await savedAt()).toBe(80);
  });

  it("saves on pagehide, which is how a quit looks", async () => {
    const { video, state } = mount();
    await loaded(video);
    state.time = 90;
    fire(window, "pagehide");
    expect(await savedAt()).toBe(90);
  });

  it("saves before Back tears the element down", async () => {
    const { video, state, ref } = mount();
    await loaded(video);
    state.time = 200;
    act(() => ref.current?.stop());
    expect(video.hasAttribute("src")).toBe(false);
    expect(await savedAt()).toBe(200);
  });

  it("saves when the player unmounts", async () => {
    const { video, state, view } = mount();
    await loaded(video);
    state.time = 250;
    view.unmount();
    expect(await savedAt()).toBe(250);
  });

  it("does not let the 0 a torn-down element reports erase the position", async () => {
    const { video, state, ref, view } = mount();
    await loaded(video);
    state.time = 200;
    act(() => ref.current?.stop());
    state.time = 0;
    fire(video, "pause");
    view.unmount();
    expect(await savedAt()).toBe(200);
  });

  it("saves nothing for a user who signed in while it was open", async () => {
    const { video, state, view } = mount();
    await loaded(video);
    state.time = 200;
    startPlaybackHistory("user-2");
    fire(video, "pause");
    view.unmount();
    expect(await savedAt()).toBeNull();
  });

  it("starts a video watched to the end from the beginning", async () => {
    await playbackPositions.save("rec-1", { position: 300, duration: DURATION });
    const { video, state } = mount();
    await loaded(video);
    state.time = DURATION - 10;
    fire(video, "pause");
    expect(await savedAt()).toBeNull();
  });

  it("saves and reads nothing without the prop", async () => {
    await playbackPositions.save("rec-1", { position: 120, duration: DURATION });
    const { video, state } = mount({ resumable: false });
    await loaded(video);
    fire(video, "loadedmetadata");
    expect(state.time).toBe(0);
    state.time = 300;
    fire(video, "pause");
    fire(window, "pagehide");
    expect(await savedAt()).toBe(120);
  });

  describe("with storage unavailable", () => {
    const original = Object.getOwnPropertyDescriptor(window, "localStorage") as PropertyDescriptor;

    beforeEach(() => {
      Object.defineProperty(window, "localStorage", {
        configurable: true,
        get: () => {
          throw new DOMException("blocked", "SecurityError");
        },
      });
    });

    afterEach(() => {
      Object.defineProperty(window, "localStorage", original);
    });

    it("plays from the beginning", async () => {
      const { video, state } = mount();
      await loaded(video);
      fire(video, "loadedmetadata");
      expect(state.time).toBe(0);
      expect(video.autoplay).toBe(true);
      state.time = 60;
      expect(() => fire(video, "pause")).not.toThrow();
    });
  });
});
