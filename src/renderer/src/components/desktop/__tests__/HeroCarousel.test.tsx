import { describe, expect, it } from "vitest";
import { fireEvent, render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import HeroCarousel from "../HeroCarousel";
import type { ContentRecord, ImageSlot } from "../../../types";

function record(images: ImageSlot[]): ContentRecord {
  return { id: "r-1", name: "Harbour Night", images } as ContentRecord;
}

function renderHero(images: ImageSlot[]) {
  const { container } = render(
    <MemoryRouter>
      <HeroCarousel records={[record(images)]} />
    </MemoryRouter>
  );
  return () => container.querySelector<HTMLImageElement>("img.hero-backdrop");
}

describe("HeroCarousel", () => {
  it("shows the first processed slot when slot 0 is still processing", () => {
    const backdrop = renderHero([
      { url: null, status: "processing" },
      { url: "https://cdn.example/slot-1.jpg", status: "processed" },
    ]);

    expect(backdrop()).toHaveAttribute("src", "https://cdn.example/slot-1.jpg");
  });

  it("shows no image when no slot is processed", () => {
    const backdrop = renderHero([{ url: null, status: "processing" }]);

    expect(backdrop()).toBeNull();
  });

  it("shows no image when the backdrop url has expired", () => {
    const backdrop = renderHero([{ url: "https://cdn.example/expired.jpg", status: "processed" }]);

    fireEvent.error(backdrop() as HTMLImageElement);

    expect(backdrop()).toBeNull();
  });
});
