import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import HeroCarousel from "../HeroCarousel";
import type { ContentRecord, ImageSlot } from "../../../types";

function record(images: ImageSlot[]): ContentRecord {
  return { id: "r-1", name: "Harbour Night", images } as ContentRecord;
}

function backdropImage(images: ImageSlot[]): string {
  const { container } = render(
    <MemoryRouter>
      <HeroCarousel records={[record(images)]} />
    </MemoryRouter>
  );
  return (container.querySelector(".hero-backdrop") as HTMLElement).style.backgroundImage;
}

describe("HeroCarousel", () => {
  it("shows the first processed slot when slot 0 is still processing", () => {
    expect(
      backdropImage([
        { url: null, status: "processing" },
        { url: "https://cdn.example/slot-1.jpg", status: "processed" },
      ])
    ).toBe(
      // jsdom adds these quotes itself, so this checks the slot, not the quoting.
      'url("https://cdn.example/slot-1.jpg")'
    );
  });

  it("shows no image when no slot is processed", () => {
    expect(backdropImage([{ url: null, status: "processing" }])).toBe("none");
  });
});
