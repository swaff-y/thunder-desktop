import { describe, expect, it } from "vitest";
import {
  initialTrack,
  shownIndex,
  swipeStep,
  trackReducer,
  type Direction,
  type TrackAction,
  type TrackState,
} from "../carouselTrack";

const COUNT = 3;

function show(index: number, via: Direction = 1, count = COUNT, animate = true): TrackAction {
  return { type: "show", index, count, via, animate };
}

function run(actions: TrackAction[], from: TrackState = initialTrack(0)): TrackState {
  return actions.reduce(trackReducer, from);
}

describe("trackReducer", () => {
  it("slides forward from the last image onto the first's clone, then settles on the real first", () => {
    const onClone = run([show(1), show(2), show(0)]);

    expect(onClone).toMatchObject({ pos: COUNT + 1, animate: true });
    expect(shownIndex(onClone.pos, COUNT)).toBe(0);

    const settled = trackReducer(onClone, { type: "settle", count: COUNT });
    expect(settled).toEqual({ pos: 1, animate: false, dragPx: null });
  });

  it("slides back from the first image onto the last's clone", () => {
    const state = run([show(COUNT - 1, -1)]);

    expect(state.pos).toBe(0);
    expect(trackReducer(state, { type: "settle", count: COUNT }).pos).toBe(COUNT);
  });

  it("goes straight to a slide that is not a neighbour", () => {
    const fiveImages = { ...show(3), count: 5 } as TrackAction;
    expect(run([fiveImages])).toMatchObject({ pos: 4, animate: true });
  });

  it("takes the way the step asked when two images make both ways a neighbour", () => {
    expect(run([show(1, 1, 2)]).pos).toBe(2);
    expect(run([show(1, -1, 2)]).pos).toBe(0);
  });

  // A second click inside the 1s slide arrives while the track still sits
  // on a clone; it must move on, not sweep back across every slide.
  it("cuts on from a clone that has not settled rather than sliding backwards", () => {
    const onClone = run([show(1), show(2), show(0)]);

    expect(trackReducer(onClone, show(1))).toEqual({ pos: 2, animate: false, dragPx: null });
  });

  it("cuts straight to the real slide when it may not animate", () => {
    expect(trackReducer(initialTrack(COUNT - 1), show(0, 1, COUNT, false))).toEqual({
      pos: 1,
      animate: false,
      dragPx: null,
    });
  });

  it("always lands a show on the slide it names", () => {
    for (let pos = 0; pos <= COUNT + 1; pos++) {
      for (const via of [1, -1] as const) {
        for (let index = 0; index < COUNT; index++) {
          const state = trackReducer({ pos, animate: false, dragPx: null }, show(index, via));
          expect(shownIndex(state.pos, COUNT)).toBe(index);
        }
      }
    }
  });

  it("follows the drag without animating, and springs back on release", () => {
    const dragged = run([
      { type: "grab", count: COUNT },
      { type: "drag", px: -40 },
    ]);
    expect(dragged).toEqual({ pos: 1, animate: false, dragPx: -40 });

    expect(trackReducer(dragged, { type: "release" })).toEqual({ pos: 1, animate: true, dragPx: null });
  });

  it("snaps a grab on a clone to the real slide so the drag starts from it", () => {
    const onClone: TrackState = { pos: COUNT + 1, animate: true, dragPx: null };
    expect(trackReducer(onClone, { type: "grab", count: COUNT })).toEqual({
      pos: 1,
      animate: false,
      dragPx: 0,
    });
  });
});

describe("swipeStep", () => {
  it("pages one image on a swipe past 20% of the width and springs back otherwise", () => {
    expect(swipeStep(-61, 300)).toBe(1);
    expect(swipeStep(61, 300)).toBe(-1);
    expect(swipeStep(-60, 300)).toBe(0);
    expect(swipeStep(30, 300)).toBe(0);
  });
});
