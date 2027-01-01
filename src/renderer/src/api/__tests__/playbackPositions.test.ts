import { beforeEach, describe, expect, it, vi } from "vitest";

type Api = typeof import("../playbackPositions");

/** Each window has its own module state and shares `localStorage`. */
async function openWindow(): Promise<Api> {
  vi.resetModules();
  return import("../playbackPositions");
}

const at = (position: number): { position: number; duration: number } => ({
  position,
  duration: 600,
});

describe("playback positions across windows and users", () => {
  let a: Api;
  let b: Api;

  beforeEach(async () => {
    localStorage.clear();
    a = await openWindow();
    b = await openWindow();
    a.startPlaybackHistory("user-1");
    b.startPlaybackHistory("user-1");
  });

  it("shares a user's positions between windows", async () => {
    await a.playbackPositions.save("rec-1", at(120));
    expect(await b.playbackPositions.resumeAt("rec-1")).toBe(120);
  });

  it("refuses a save from another window once the user signs out in one", async () => {
    await b.playbackPositions.save("rec-1", at(120));
    await a.endPlaybackHistory();
    await b.playbackPositions.save("rec-1", at(200));

    expect(localStorage).toHaveLength(0);
  });

  it("keeps a stale window's saves away from the next user", async () => {
    await a.endPlaybackHistory();
    a.startPlaybackHistory("user-2");
    await b.playbackPositions.save("rec-1", at(200));

    expect(await a.playbackPositions.resumeAt("rec-1")).toBeNull();
  });

  it("erases positions left by another user when someone else signs in", async () => {
    await a.playbackPositions.save("rec-1", at(120));
    const restarted = await openWindow();
    restarted.startPlaybackHistory("user-2");

    expect(await restarted.playbackPositions.resumeAt("rec-1")).toBeNull();
  });

  it("keeps them when the same user signs in again without having signed out", async () => {
    await a.playbackPositions.save("rec-1", at(120));
    const restarted = await openWindow();
    restarted.startPlaybackHistory("user-1");

    expect(await restarted.playbackPositions.resumeAt("rec-1")).toBe(120);
  });
});
