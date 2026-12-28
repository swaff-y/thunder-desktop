/**
 * TD-129: the carousel's track, ported from web-thunder's WT-009.
 *
 * `pos` indexes the padded track `[last, ...images, first]`, so the real
 * slides are 1..count and 0 / count + 1 are the clones that let the last
 * image slide on to the first. When a slide onto a clone finishes,
 * `settle` snaps to the real slide it copies without animating.
 *
 * The track does not own the index. Desktop's carousel can be driven from
 * outside (TD-069), so the index lives with the component or its owner and
 * the track follows it with `show`.
 */
export type Direction = 1 | -1;

export interface TrackState {
  pos: number;
  animate: boolean;
  dragPx: number | null;
}

export type TrackAction =
  /**
   * Slide to image `index`. A neighbour is reached through the clone when
   * that is the short way round; with two images both ways are, so `via`
   * names the one the step asked for. Without `animate` (reduced motion)
   * it cuts straight to the real slide, since no `transitionend` will come
   * to settle a clone.
   */
  | { type: "show"; index: number; count: number; via: Direction; animate: boolean }
  /** End a drag where it started, animating back. */
  | { type: "release" }
  | { type: "settle"; count: number }
  | { type: "grab"; count: number }
  | { type: "drag"; px: number };

export function initialTrack(index: number): TrackState {
  return { pos: index + 1, animate: false, dragPx: null };
}

/** The real slide (1..count) a track position shows. */
function realPos(pos: number, count: number): number {
  if (pos === 0) return count;
  if (pos === count + 1) return 1;
  return pos;
}

/** The 0-based image index a track position shows. */
export function shownIndex(pos: number, count: number): number {
  return realPos(pos, count) - 1;
}

export function wrapIndex(index: number, count: number): number {
  return ((index % count) + count) % count;
}

function stepTowards(from: number, index: number, count: number, via: Direction): Direction | 0 {
  const forward = wrapIndex(from + 1, count) === index;
  const back = wrapIndex(from - 1, count) === index;
  if (forward && back) return via;
  if (forward) return 1;
  if (back) return -1;
  return 0;
}

/**
 * Every `show` lands on a position whose real slide is `index`: the
 * component dispatches it during render until the two agree.
 */
function show(
  state: TrackState,
  { index, count, via, animate }: Extract<TrackAction, { type: "show" }>
): TrackState {
  const target = index + 1;
  if (!animate) return { pos: target, animate: false, dragPx: null };
  const from = shownIndex(state.pos, count);
  if (from === index) return { ...state, animate: true, dragPx: null };

  const delta = stepTowards(from, index, count, via);
  if (delta === 0) return { pos: target, animate: true, dragPx: null };

  const neighbour = state.pos + delta;
  if (neighbour >= 0 && neighbour <= count + 1) return { pos: neighbour, animate: true, dragPx: null };
  // Stepping on past a clone that has not settled yet (a second click
  // inside the slide): there is no slide beyond it, and sliding back
  // across the whole track would run the wrong way, so cut instead.
  return { pos: realPos(state.pos, count) + delta, animate: false, dragPx: null };
}

export function trackReducer(state: TrackState, action: TrackAction): TrackState {
  switch (action.type) {
    case "show":
      return show(state, action);
    case "release":
      return { ...state, animate: true, dragPx: null };
    case "settle":
      return { pos: realPos(state.pos, action.count), animate: false, dragPx: null };
    case "grab":
      return { pos: realPos(state.pos, action.count), animate: false, dragPx: 0 };
    case "drag":
      return { ...state, animate: false, dragPx: action.px };
  }
}

/** A drag past this fraction of the width pages one image; less springs back. */
const SWIPE_FRACTION = 0.2;

/** The step a released drag of `dx` pixels over a `width`-wide viewport makes. */
export function swipeStep(dx: number, width: number): Direction | 0 {
  if (Math.abs(dx) <= width * SWIPE_FRACTION) return 0;
  return dx < 0 ? 1 : -1;
}
