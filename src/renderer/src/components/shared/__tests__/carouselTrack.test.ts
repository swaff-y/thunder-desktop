import { describe, expect, it } from "vitest";
import {
  INITIAL_TRACK,
  shownIndex,
  swipeStep,
  trackReducer,
  type TrackAction,
  type TrackState,
} from "../carouselTrack";

const COUNT = 3;

function run(actions: TrackAction[], from: TrackState = INITIAL_TRACK): TrackState {
  return actions.reduce(trackReducer, from);
}

describe("trackReducer", () => {
  it("slides forward from the last image onto the first's clone, then settles on the real first", () => {
    const onClone = run([
      { type: "move", delta: 1, count: COUNT },
      { type: "move", delta: 1, count: COUNT },
      { type: "move", delta: 1, count: COUNT },
    ]);

    expect(onClone).toMatchObject({ pos: COUNT + 1, animate: true });
    expect(shownIndex(onClone.pos, COUNT)).toBe(0);

    const settled = trackReducer(onClone, { type: "settle", count: COUNT });
    expect(settled).toMatchObject({ pos: 1, animate: false, dragPx: null });
  });

  it("slides back from the first image onto the last's clone", () => {
    const state = run([{ type: "move", delta: -1, count: COUNT }]);

    expect(state.pos).toBe(0);
    expect(shownIndex(state.pos, COUNT)).toBe(COUNT - 1);
    expect(trackReducer(state, { type: "settle", count: COUNT }).pos).toBe(COUNT);
  });

  it("never moves past a clone", () => {
    const state = run([{ type: "move", delta: -1, count: COUNT }, { type: "move", delta: -1, count: COUNT }]);
    expect(state.pos).toBe(0);
  });

  it("follows the drag without animating, and springs back on a zero move", () => {
    const dragged = run([
      { type: "grab", count: COUNT },
      { type: "drag", px: -40 },
    ]);
    expect(dragged).toMatchObject({ pos: 1, animate: false, dragPx: -40 });

    expect(trackReducer(dragged, { type: "move", delta: 0, count: COUNT })).toMatchObject({
      pos: 1,
      animate: true,
      dragPx: null,
    });
  });

  it("snaps a grab on a clone to the real slide so the drag starts from it", () => {
    const onClone: TrackState = { ...INITIAL_TRACK, pos: COUNT + 1, animate: true };
    expect(trackReducer(onClone, { type: "grab", count: COUNT })).toMatchObject({
      pos: 1,
      animate: false,
      dragPx: 0,
    });
  });

  // TD-069: a controlled carousel learns its next slide from the owner, so
  // a wrapping step still has to travel through the clone.
  it("shows a named slide through the clone when it is the neighbour in the aimed direction", () => {
    const atLast: TrackState = { ...INITIAL_TRACK, pos: COUNT };
    const forward = run([{ type: "aim", direction: 1 }, { type: "show", index: 0, count: COUNT }], atLast);
    expect(forward.pos).toBe(COUNT + 1);

    const back = run([{ type: "aim", direction: -1 }, { type: "show", index: COUNT - 1, count: COUNT }]);
    expect(back.pos).toBe(0);
  });

  it("goes straight to a named slide that is not a neighbour", () => {
    expect(run([{ type: "show", index: 2, count: COUNT }])).toMatchObject({ pos: 3, animate: true });
  });

  it("always lands a show on the slide it names", () => {
    for (let pos = 0; pos <= COUNT + 1; pos++) {
      for (const direction of [1, -1] as const) {
        for (let index = 0; index < COUNT; index++) {
          const state = trackReducer(
            { ...INITIAL_TRACK, pos, direction },
            { type: "show", index, count: COUNT }
          );
          expect(shownIndex(state.pos, COUNT)).toBe(index);
        }
      }
    }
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
