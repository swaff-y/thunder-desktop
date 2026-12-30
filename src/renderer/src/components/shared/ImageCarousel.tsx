import { useEffect, useEffectEvent, useReducer, useRef, useState, type ReactNode } from "react";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import SignedImage from "./SignedImage";
import {
  initialTrack,
  shownIndex,
  swipeStep,
  trackReducer,
  wrapIndex,
  type Direction,
} from "./carouselTrack";

/**
 * A slide is not always a picture: TD-058 draws a record's unprocessed
 * image slots in place so the dot count still matches the record. A slide
 * without a `url` renders its `label` instead of a broken image.
 *
 * An `ImageSlot` with a url satisfies this shape (`hasUrl`).
 */
export interface CarouselImage {
  url?: string;
  imageKey?: string;
  label?: string;
}

interface ImageCarouselProps {
  images: CarouselImage[];
  height?: number | string;
  /**
   * Default `true` so the pages that had no say in this keep the 3s
   * rotation they were written against; a chat transcript opts out.
   * `prefers-reduced-motion` turns it off regardless.
   */
  autoAdvance?: boolean;
  showControls?: boolean;
  /**
   * TD-069: the slide on screen, when something outside is driving it —
   * the expanded record's thumbnail rail. Supply both or neither: with no
   * `index` the carousel keeps its own, which is what every page using it
   * already relies on.
   */
  index?: number;
  onIndexChange?: (index: number) => void;
}

const SLIDE_MS = 1000;
const AUTOPLAY_MS = 3000;

function toCssLength(height: number | string): string {
  return typeof height === "number" ? `${height}px` : height;
}

/** A slot placeholder has neither key nor URL, so position is the tiebreak. */
function slideKey(image: CarouselImage, index: number): string {
  return image.imageKey ?? image.url ?? `slide-${index}`;
}

/** A slot with no url, or one whose signed url has expired (TD-151), shows its label. */
function SlideContent({ image }: { image: CarouselImage }): React.ReactNode {
  return (
    <SignedImage
      src={image.url}
      alt=""
      className="carousel-image"
      draggable={false}
      fallback={<span className="carousel-image carousel-slot">{image.label ?? "No image"}</span>}
    />
  );
}

function Slide({
  label,
  isCurrent,
  children,
}: {
  label: string;
  isCurrent: boolean;
  children: ReactNode;
}): React.JSX.Element {
  return (
    <div
      className="carousel-slide"
      role="group"
      aria-roledescription="slide"
      aria-label={label}
      aria-hidden={isCurrent ? undefined : true}
    >
      {children}
    </div>
  );
}

type TrackProps = Required<Pick<ImageCarouselProps, "images" | "autoAdvance" | "showControls">> &
  Pick<ImageCarouselProps, "index" | "onIndexChange">;

/**
 * The looping track for two or more images. The index is the owner's when
 * `index` is given (TD-069) and this component's own otherwise; either way
 * the track follows it during render.
 */
function LoopingTrack({
  images,
  autoAdvance,
  showControls,
  index,
  onIndexChange,
}: TrackProps): React.JSX.Element {
  const count = images.length;
  const [ownIndex, setOwnIndex] = useState(0);
  const isControlled = index !== undefined;
  // `index` can outlive a shorter `images` — clamp during render. A value
  // no slide answers to (negative, NaN) would leave the render-time sync
  // below dispatching forever, so it reads as the first slide.
  const requested = Math.trunc(isControlled ? index : ownIndex) || 0;
  const activeIndex = Math.min(Math.max(requested, 0), count - 1);
  // With two images both neighbours are the same slide; this is the way the
  // last step asked to travel.
  const [via, setVia] = useState<Direction>(1);
  const [{ pos, animate, dragPx }, dispatch] = useReducer(trackReducer, activeIndex, initialTrack);
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const dragStart = useRef<{ x: number; width: number } | null>(null);
  const dragging = dragPx !== null;

  if (shownIndex(pos, count) !== activeIndex) {
    dispatch({ type: "show", index: activeIndex, count, via, animate: !reducedMotion });
  }

  function goTo(next: number): void {
    if (!isControlled) setOwnIndex(next);
    onIndexChange?.(next);
  }

  function step(delta: Direction): void {
    setVia(delta);
    goTo(wrapIndex(activeIndex + delta, count));
  }

  /** Spring a drag back; a step that follows moves on from there. */
  function release(): void {
    dragStart.current = null;
    dispatch({ type: "release" });
  }

  const shouldAutoplay = autoAdvance && !reducedMotion && !dragging;
  const autoplayStep = useEffectEvent(() => step(1));
  // Restarted on every index change, so any move — a click, a swipe — buys
  // the new slide a full 3s.
  useEffect(() => {
    if (!shouldAutoplay) return;
    const timer = setTimeout(autoplayStep, AUTOPLAY_MS);
    return () => clearTimeout(timer);
  }, [activeIndex, shouldAutoplay]);

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>): void {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStart.current = { x: e.clientX, width: e.currentTarget.getBoundingClientRect().width };
    dispatch({ type: "grab", count });
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>): void {
    if (!dragStart.current) return;
    dispatch({ type: "drag", px: e.clientX - dragStart.current.x });
  }

  function handlePointerUp(e: React.PointerEvent<HTMLDivElement>): void {
    const start = dragStart.current;
    if (!start) return;
    release();
    const delta = swipeStep(e.clientX - start.x, start.width);
    if (delta !== 0) step(delta);
  }

  function handlePointerCancel(): void {
    if (dragStart.current) release();
  }

  function handleTransitionEnd(e: React.TransitionEvent<HTMLDivElement>): void {
    if (e.target !== e.currentTarget) return;
    if (pos === 0 || pos === count + 1) dispatch({ type: "settle", count });
  }

  function handlePrevious(): void {
    step(-1);
  }

  function handleNext(): void {
    step(1);
  }

  const slides = [
    { key: "clone-last", image: images[count - 1], real: count - 1 },
    ...images.map((image, i) => ({ key: slideKey(image, i), image, real: i })),
    { key: "clone-first", image: images[0], real: 0 },
  ];

  return (
    <>
      <div
        className="carousel-viewport"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
      >
        <div
          className="carousel-track"
          style={{
            transform: `translateX(calc(${-pos * 100}% + ${dragPx ?? 0}px))`,
            transition: animate ? `transform ${SLIDE_MS}ms ease` : "none",
          }}
          onTransitionEnd={handleTransitionEnd}
        >
          {slides.map(({ key, image, real }, i) => (
            <Slide key={key} label={`${real + 1} of ${count}`} isCurrent={i === pos}>
              <SlideContent image={image} />
            </Slide>
          ))}
        </div>
      </div>

      {showControls && (
        <>
          <button type="button" className="carousel-arrow carousel-arrow--prev" onClick={handlePrevious}>
            <span aria-hidden="true">‹</span>
            <span className="visually-hidden">Previous image</span>
          </button>
          <button type="button" className="carousel-arrow carousel-arrow--next" onClick={handleNext}>
            <span aria-hidden="true">›</span>
            <span className="visually-hidden">Next image</span>
          </button>
          <div className="carousel-dots">
            {images.map((img, i) => (
              <button
                key={slideKey(img, i)}
                type="button"
                className={`carousel-dot ${i === activeIndex ? "active" : ""}`}
                aria-current={i === activeIndex}
                onClick={() => goTo(i)}
              >
                <span className="visually-hidden">
                  Image {i + 1} of {count}
                  {img.label === undefined ? "" : `: ${img.label}`}
                </span>
              </button>
            ))}
          </div>
        </>
      )}
    </>
  );
}

export default function ImageCarousel({
  images,
  height = 240,
  autoAdvance = true,
  showControls = false,
  index,
  onIndexChange,
}: ImageCarouselProps): React.JSX.Element {
  const cssHeight = toCssLength(height);

  if (!images.length) {
    return (
      <div className="carousel-placeholder" style={{ height: cssHeight }}>
        <span>No Image</span>
        <style>{CAROUSEL_CSS}</style>
      </div>
    );
  }

  return (
    <div
      className="image-carousel"
      style={{ height: cssHeight }}
      role="region"
      aria-roledescription="carousel"
      aria-label="Images"
    >
      {images.length === 1 ? (
        <div className="carousel-track">
          <Slide label="1 of 1" isCurrent>
            <SlideContent image={images[0]} />
          </Slide>
        </div>
      ) : (
        // A new length rebuilds the padded track rather than leaving `pos`
        // pointing past it.
        <LoopingTrack
          key={images.length}
          images={images}
          autoAdvance={autoAdvance}
          showControls={showControls}
          index={index}
          onIndexChange={onIndexChange}
        />
      )}
      <style>{CAROUSEL_CSS}</style>
    </div>
  );
}

const CAROUSEL_CSS = `
  .image-carousel {
    position: relative;
    overflow: hidden;
    border-radius: var(--radius-md);
    background: var(--color-bg-alt);
  }
  .carousel-viewport {
    height: 100%;
    touch-action: pan-y;
    user-select: none;
  }
  .carousel-track {
    display: flex;
    height: 100%;
  }
  .carousel-slide {
    flex: 0 0 100%;
    height: 100%;
  }
  .carousel-image {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .carousel-slot {
    align-items: center;
    color: var(--color-text-faint);
    display: flex;
    font-size: var(--text-body-sm);
    justify-content: center;
  }
  .carousel-placeholder {
    display: flex;
    align-items: center;
    justify-content: center;
    background: var(--color-bg-alt);
    border-radius: var(--radius-md);
    color: var(--color-text-faint);
    font-size: var(--text-body-sm);
  }
  .carousel-arrow {
    align-items: center;
    background: var(--color-scrim);
    border: none;
    border-radius: var(--radius-full);
    color: var(--color-on-media);
    cursor: pointer;
    display: flex;
    font-size: var(--text-body);
    height: 32px;
    justify-content: center;
    position: absolute;
    top: 50%;
    transform: translateY(-50%);
    width: 32px;
  }
  .carousel-arrow--prev { left: var(--space-sm); }
  .carousel-arrow--next { right: var(--space-sm); }
  .carousel-dots {
    bottom: var(--space-sm);
    display: flex;
    gap: var(--space-xs);
    justify-content: center;
    left: 0;
    position: absolute;
    right: 0;
  }
  .carousel-dot {
    background: color-mix(in srgb, var(--color-on-media) 45%, transparent);
    border: none;
    border-radius: var(--radius-full);
    cursor: pointer;
    height: 8px;
    padding: 0;
    width: 8px;
  }
  .carousel-dot.active {
    background: var(--color-on-media);
  }
`;
