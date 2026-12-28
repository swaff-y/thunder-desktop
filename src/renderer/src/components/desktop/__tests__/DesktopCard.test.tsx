import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import DesktopCard from "../DesktopCard";
import { CartProvider } from "../../../hooks/useCart";
import type { ContentRecord } from "../../../types";
import { actorRef, avatarRef } from "../../../types/__tests__/fixtures";

const record: ContentRecord = {
  id: "r-1",
  name: "Harbour Chase",
  actors: [actorRef("a1", "Anna", { gender: "female", nationality: { code: "AU", displayName: "Australian" } })],
  tags: [],
  images: [],
};

function ActorsPage() {
  return <div>actors page {useLocation().search}</div>;
}

function renderCard(card: ContentRecord = record) {
  const tree = (shown: ContentRecord) => (
    <CartProvider>
      <MemoryRouter initialEntries={["/"]}>
        <Routes>
          <Route path="/" element={<DesktopCard record={shown} />} />
          <Route path="/watch/:id" element={<div>watch page</div>} />
          <Route path="/actors" element={<ActorsPage />} />
        </Routes>
      </MemoryRouter>
    </CartProvider>
  );
  const view = render(tree(card));
  return { ...view, rerenderCard: (next: ContentRecord) => view.rerender(tree(next)) };
}

beforeEach(() => {
  sessionStorage.clear();
});

afterEach(() => {
  sessionStorage.clear();
});

describe("DesktopCard nationality flags", () => {
  it("shows the flag of a female actor's nationality", async () => {
    renderCard();

    expect(await screen.findByRole("img", { name: "Australian: Anna" })).toBeInTheDocument();
  });

  it("opens Actors filtered by the flag's nationality, not the record", async () => {
    renderCard();

    await userEvent.click(await screen.findByRole("link", { name: "Australian: Anna" }));

    expect(screen.getByText("actors page ?nationality=AU")).toBeInTheDocument();
    expect(screen.queryByText("watch page")).not.toBeInTheDocument();
  });

  it("keeps the actor names in the flag's title", async () => {
    renderCard();

    expect(await screen.findByTitle("Australian: Anna")).toBeInTheDocument();
  });

  it("toggles the queue button without opening the record", async () => {
    renderCard();

    await userEvent.click(screen.getByTitle("Add to queue"));

    expect(screen.getByTitle("Remove from queue")).toBeInTheDocument();
    expect(screen.queryByText("watch page")).not.toBeInTheDocument();
  });
});

describe("DesktopCard franchise chip", () => {
  const franchised: ContentRecord = {
    ...record,
    franchise: avatarRef("franchise", "f-1", "Harbour Saga"),
  };

  it("shows the franchise in the footer in place of the series name", () => {
    renderCard({ ...franchised, series: avatarRef("series", "s-1", "Night Shift") });

    expect(screen.getByRole("link", { name: "Franchise: Harbour Saga" })).toHaveAttribute(
      "href",
      "/franchises/f-1"
    );
    expect(screen.queryByText("Night Shift")).not.toBeInTheDocument();
  });

  it("keeps the queue button clickable beside the chip", async () => {
    renderCard(franchised);

    await userEvent.click(screen.getByTitle("Add to queue"));

    expect(screen.getByTitle("Remove from queue")).toBeInTheDocument();
    expect(screen.queryByText("watch page")).not.toBeInTheDocument();
  });

  it("leaves the series name and shows no franchise chip when the record has none", () => {
    renderCard({ ...record, franchise: null, series: avatarRef("series", "s-1", "Night Shift") });

    expect(screen.getByText("Night Shift")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Franchise:/ })).not.toBeInTheDocument();
  });
});

describe("DesktopCard images", () => {
  const cardImages = () => screen.queryAllByRole("img", { name: record.name });

  it("requests no image for a slot that is still processing", () => {
    renderCard({
      ...record,
      images: [{ url: null, imageKey: "r-1_0", status: "processing" }],
    });

    expect(cardImages()).toHaveLength(0);
    expect(screen.getByText("No Image")).toBeInTheDocument();
  });

  it("shows only the slots that have a url", () => {
    renderCard({
      ...record,
      images: [
        { url: null, imageKey: "r-1_0", status: "awaiting" },
        { url: "https://halo.test/r-1_1.jpg", imageKey: "r-1_1", status: "processed" },
      ],
    });

    expect(cardImages().map((img) => img.getAttribute("src"))).toEqual(["https://halo.test/r-1_1.jpg"]);
  });

  it("shows the placeholder in place of an image whose url has expired", () => {
    renderCard({
      ...record,
      images: [{ url: "https://halo.test/r-1_0.jpg", imageKey: "r-1_0", status: "processed" }],
    });

    fireEvent.error(cardImages()[0]);

    expect(cardImages()).toHaveLength(0);
    expect(screen.getByText("No Image")).toBeInTheDocument();
  });

  it("tries a fresh url after the expired one failed", () => {
    const slot = (url: string) => ({ url, imageKey: "r-1_0", status: "processed" as const });
    const { rerenderCard } = renderCard({ ...record, images: [slot("https://halo.test/expired.jpg")] });
    fireEvent.error(cardImages()[0]);

    rerenderCard({ ...record, images: [slot("https://halo.test/fresh.jpg")] });

    expect(cardImages().map((img) => img.getAttribute("src"))).toEqual(["https://halo.test/fresh.jpg"]);
  });

  it("keeps an image showing when a refetch leaves fewer slots with a url", () => {
    vi.useFakeTimers();
    try {
      const processed = (n: number) => ({
        url: `https://halo.test/r-1_${n}.jpg`,
        imageKey: `r-1_${n}`,
        status: "processed" as const,
      });
      const { rerenderCard } = renderCard({ ...record, images: [processed(0), processed(1)] });
      act(() => vi.advanceTimersByTime(3000));

      rerenderCard({
        ...record,
        images: [{ url: null, imageKey: "r-1_0", status: "processing" }, processed(1)],
      });

      expect(cardImages().filter((img) => img.classList.contains("active"))).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
