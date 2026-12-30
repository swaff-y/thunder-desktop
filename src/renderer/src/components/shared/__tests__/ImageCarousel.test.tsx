import { describe, expect, it, vi, afterEach, beforeEach } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ImageCarousel from "../ImageCarousel";

const IMAGES = [
  { url: "https://example.test/one.jpg", imageKey: "one" },
  { url: "https://example.test/two.jpg", imageKey: "two" },
  { url: "https://example.test/three.jpg", imageKey: "three" },
];

let reducedMotion = false;

/** Only the current slide is exposed; the rest, clones included, are hidden. */
function visibleSlide(): string | null {
  return screen.getByRole("group").getAttribute("aria-label");
}

function track(): HTMLElement {
  return screen.getByRole("region").querySelector<HTMLElement>(".carousel-track")!;
}

/** jsdom runs no CSS transitions, so a test ends the slide itself. */
function settle(): void {
  fireEvent.transitionEnd(track());
}

function tick(ms: number): void {
  act(() => vi.advanceTimersByTime(ms));
}

describe("ImageCarousel", () => {
  beforeEach(() => {
    reducedMotion = false;
    vi.spyOn(window, "matchMedia").mockImplementation(
      (query: string) =>
        ({
          matches: query === "(prefers-reduced-motion: reduce)" ? reducedMotion : false,
          media: query,
          addEventListener: () => {},
          removeEventListener: () => {},
        }) as unknown as MediaQueryList
    );
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("is a labelled carousel region whose slides are groups named by position", () => {
    render(<ImageCarousel images={IMAGES} autoAdvance={false} />);

    expect(screen.getByRole("region", { name: "Images" })).toHaveAttribute(
      "aria-roledescription",
      "carousel"
    );
    expect(screen.getByRole("group")).toHaveAttribute("aria-roledescription", "slide");
    expect(visibleSlide()).toBe("1 of 3");
  });

  it("slides the track rather than fading, and lets a vertical drag scroll the page", () => {
    const { container } = render(<ImageCarousel images={IMAGES} autoAdvance={false} showControls />);

    fireEvent.click(screen.getByRole("button", { name: "Next image" }));

    expect(track().style.transform).toBe("translateX(calc(-200% + 0px))");
    expect(track().style.transition).toContain("transform");
    expect(container.querySelector("style")?.textContent).toMatch(/touch-action:\s*pan-y/);
  });

  it("still auto-advances for callers that pass no autoAdvance prop, and loops from last to first", () => {
    vi.useFakeTimers();
    render(<ImageCarousel images={IMAGES} />);

    tick(3000);
    expect(visibleSlide()).toBe("2 of 3");
    settle();
    tick(3000);
    expect(visibleSlide()).toBe("3 of 3");
    settle();
    tick(3000);
    expect(visibleSlide()).toBe("1 of 3");
    settle();
    expect(track().style.transition).toBe("none");
    tick(3000);
    expect(visibleSlide()).toBe("2 of 3");
  });

  it("stays put when autoAdvance is off", () => {
    vi.useFakeTimers();
    render(<ImageCarousel images={IMAGES} autoAdvance={false} />);

    tick(9000);
    expect(visibleSlide()).toBe("1 of 3");
  });

  it("does not autoplay when the user prefers reduced motion", () => {
    reducedMotion = true;
    vi.useFakeTimers();
    render(<ImageCarousel images={IMAGES} />);

    tick(60_000);
    expect(visibleSlide()).toBe("1 of 3");
  });

  it("cuts rather than slides when the user prefers reduced motion", () => {
    reducedMotion = true;
    render(<ImageCarousel images={IMAGES} autoAdvance={false} showControls />);

    fireEvent.click(screen.getByRole("button", { name: "Previous image" }));

    expect(visibleSlide()).toBe("3 of 3");
    expect(track().style.transition).toBe("none");
    expect(track().style.transform).toBe("translateX(calc(-300% + 0px))");
  });

  it("takes a second click at the wrap before the slide has settled", () => {
    render(<ImageCarousel images={IMAGES} autoAdvance={false} showControls />);
    const next = screen.getByRole("button", { name: "Next image" });

    fireEvent.click(next);
    fireEvent.click(next);
    fireEvent.click(next);
    fireEvent.click(next);

    expect(visibleSlide()).toBe("2 of 3");
  });

  it("reads an index no slide answers to as the first slide", () => {
    render(<ImageCarousel images={IMAGES} index={-1} autoAdvance={false} />);

    expect(visibleSlide()).toBe("1 of 3");
  });

  it("moves with the arrows, the dots and the keyboard, looping both ways", async () => {
    const user = userEvent.setup();
    render(<ImageCarousel images={IMAGES} autoAdvance={false} showControls />);

    await user.click(screen.getByRole("button", { name: "Previous image" }));
    expect(visibleSlide()).toBe("3 of 3");
    settle();

    await user.click(screen.getByRole("button", { name: "Next image" }));
    expect(visibleSlide()).toBe("1 of 3");
    settle();

    await user.click(screen.getByRole("button", { name: "Image 2 of 3" }));
    expect(visibleSlide()).toBe("2 of 3");
    expect(screen.getByRole("button", { name: "Image 2 of 3" })).toHaveAttribute("aria-current", "true");

    screen.getByRole("button", { name: "Next image" }).focus();
    await user.keyboard("{Enter}");
    expect(visibleSlide()).toBe("3 of 3");
  });

  // TD-069: the expanded record's thumbnail rail drives the carousel, so
  // the index has to be somebody else's to hold. Every existing caller
  // passes neither prop and keeps the index it always had.
  it("shows the slide a controlling caller names", () => {
    const { rerender } = render(<ImageCarousel images={IMAGES} index={1} autoAdvance={false} />);

    expect(visibleSlide()).toBe("2 of 3");
    rerender(<ImageCarousel images={IMAGES} index={0} autoAdvance={false} />);
    expect(visibleSlide()).toBe("1 of 3");
  });

  it("reports where its own controls would go rather than going there", async () => {
    const user = userEvent.setup();
    const onIndexChange = vi.fn();
    render(
      <ImageCarousel
        images={IMAGES}
        index={2}
        onIndexChange={onIndexChange}
        autoAdvance={false}
        showControls
      />
    );

    await user.click(screen.getByRole("button", { name: "Next image" }));

    expect(onIndexChange).toHaveBeenCalledWith(0);
    expect(visibleSlide()).toBe("3 of 3");
  });

  it("slides a controlled wrap through the clone once the owner follows", () => {
    const { rerender } = render(
      <ImageCarousel images={IMAGES} index={2} onIndexChange={() => {}} autoAdvance={false} showControls />
    );

    fireEvent.click(screen.getByRole("button", { name: "Next image" }));
    rerender(
      <ImageCarousel images={IMAGES} index={0} onIndexChange={() => {}} autoAdvance={false} showControls />
    );

    expect(visibleSlide()).toBe("1 of 3");
    expect(track().style.transform).toBe("translateX(calc(-400% + 0px))");
  });

  it("draws a slide's label in place of a picture it has no URL for", () => {
    render(<ImageCarousel images={[{ imageKey: "slot-2", label: "Failed" }]} />);

    expect(screen.getByText("Failed")).toBeInTheDocument();
  });

  it("draws a slot in place of a picture whose url has expired", () => {
    const { container } = render(<ImageCarousel images={IMAGES.slice(0, 1)} />);

    fireEvent.error(container.querySelector("img") as HTMLImageElement);

    expect(container.querySelector("img")).not.toBeInTheDocument();
    expect(screen.getByText("No image")).toBeInTheDocument();
  });

  it("never moves a single image", () => {
    vi.useFakeTimers();
    render(<ImageCarousel images={IMAGES.slice(0, 1)} />);

    tick(60_000);
    expect(visibleSlide()).toBe("1 of 1");
  });

  it("shows a placeholder when there are no images", () => {
    render(<ImageCarousel images={[]} />);

    expect(screen.getByText("No Image")).toBeInTheDocument();
  });
});
