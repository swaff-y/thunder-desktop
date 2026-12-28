/**
 * TD-129: the carousel's track, ported from web-thunder's WT-009.
 *
 * `pos` indexes the padded track `[last, ...images, first]`, so the real
 * slides are 1..count and 0 / count + 1 are the clones that let the last
 * image slide on to the first. When a slide onto a clone finishes,
 * `settle` snaps to the real slide it copies without animating.
 *
 * Desktop adds `show` on top of web's `move`: the slide on screen can be
 * named from outside (TD-069's controlled `index`, a dot), and `direction`
 * remembers which way the last step asked to go, so a step that wraps
 * still travels through the clone rather than sliding back across them all.
 */
export type Direction = 1 | -1;

export interface TrackState {
  pos: number;
  animate: boolean;
  dragPx: number | null;
  direction: Direction;
}

export type TrackAction =
  | { type: "move"; delta: number; count: number }
  | { type: "aim"; direction: Direction }
  | { type: "show"; index: number; count: number }
  | { type: "settle"; count: number }
  | { type: "grab"; count: number }
  | { type: "drag"; px: number };

export const INITIAL_TRACK: TrackState = { pos: 1, animate: false, dragPx: null, direction: 1 };

/** The real slide (1..count) a track position shows. */
export function realPos(pos: number, count: number): number {
  if (pos === 0) return count;
  if (pos === count + 1) return 1;
  return pos;
}

/** The 0-based image index a track position shows. */
export function shownIndex(pos: number, count: number): number {
  return realPos(pos, count) - 1;
}

export function wrapIndex(index: number, count: number): number {
  return (((index % count) + count) % count);
}

function clampPos(pos: number, count: number): number {
  return Math.min(Math.max(pos, 0), count + 1);
}

function showIndex(state: TrackState, index: number, count: number): TrackState {
  const target = index + 1;
  const neighbour = state.pos + state.direction;
  // Every `show` must land on a position whose real slide is `index`, or a
  // render-time sync that dispatches it would never stop.
  const pos =
    neighbour >= 0 && neighbour <= count + 1 && realPos(neighbour, count) === target
      ? neighbour
      : realPos(state.pos, count) === target
        ? state.pos
        : target;
  return { ...state, pos, animate: true, dragPx: null };
}

export function trackReducer(state: TrackState, action: TrackAction): TrackState {
  switch (action.type) {
    case "move":
      return {
        pos: clampPos(state.pos + action.delta, action.count),
        animate: true,
        dragPx: null,
        direction: action.delta < 0 ? -1 : 1,
      };
    case "aim":
      // A controlled carousel releases a drag back to where it was and
      // waits for its owner to name the next slide.
      return { ...state, animate: true, dragPx: null, direction: action.direction };
    case "show":
      return showIndex(state, action.index, action.count);
    case "settle":
    case "grab":
      return {
        ...state,
        pos: realPos(state.pos, action.count),
        animate: false,
        dragPx: action.type === "grab" ? 0 : null,
      };
    case "drag":
      return { ...state, animate: false, dragPx: action.px };
  }
}

/** A drag past this fraction of the width pages one image; less springs back. */
const SWIPE_FRACTION = 0.2;

/** The step a released drag of `dx` pixels over a `width`-wide viewport makes. */
export function swipeStep(dx: number, width: number): -1 | 0 | 1 {
  if (Math.abs(dx) <= width * SWIPE_FRACTION) return 0;
  return dx < 0 ? 1 : -1;
}
