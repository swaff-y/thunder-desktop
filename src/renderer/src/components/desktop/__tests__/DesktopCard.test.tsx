import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import DesktopCard from "../DesktopCard";
import { CartProvider } from "../../../hooks/useCart";
import type { ContentRecord } from "../../../types";

const fetchEntity = vi.fn();

vi.mock("../../../api/halo", () => ({
  fetchEntity: (...args: unknown[]) => fetchEntity(...args),
}));

vi.mock("../../../hooks/useAuth", () => ({
  useAuth: () => ({ isAuthenticated: true }),
}));

const record: ContentRecord = {
  id: "r-1",
  name: "Harbour Chase",
  actors: [{ id: "a1", name: "Anna" }],
  tags: [],
  images: [],
};

function renderCard(card: ContentRecord = record) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tree = (shown: ContentRecord) => (
    <QueryClientProvider client={client}>
      <CartProvider>
        <MemoryRouter initialEntries={["/"]}>
          <Routes>
            <Route path="/" element={<DesktopCard record={shown} />} />
            <Route path="/watch/:id" element={<div>watch page</div>} />
          </Routes>
        </MemoryRouter>
      </CartProvider>
    </QueryClientProvider>
  );
  const view = render(tree(card));
  return { ...view, rerenderCard: (next: ContentRecord) => view.rerender(tree(next)) };
}

beforeEach(() => {
  sessionStorage.clear();
  fetchEntity.mockReset();
  fetchEntity.mockImplementation(async (type: string) =>
    type === "franchise"
      ? { id: "f-1", name: "Harbour Saga", status: "processing", url: null }
      : {
          id: "a1",
          name: "Anna",
          gender: "female",
          nationality: { code: "AU", displayName: "Australian" },
        }
  );
});

afterEach(() => {
  sessionStorage.clear();
});

describe("DesktopCard nationality flags", () => {
  it("shows the flag of a female actor's nationality", async () => {
    renderCard();

    expect(await screen.findByRole("img", { name: "Australian: Anna" })).toBeInTheDocument();
  });

  it("opens the record when the flag is clicked", async () => {
    renderCard();

    await userEvent.click(await screen.findByRole("img", { name: "Australian: Anna" }));

    expect(screen.getByText("watch page")).toBeInTheDocument();
  });

  it("toggles the queue button without opening the record", async () => {
    renderCard();

    await userEvent.click(screen.getByTitle("Add to queue"));

    expect(screen.getByTitle("Remove from queue")).toBeInTheDocument();
    expect(screen.queryByText("watch page")).not.toBeInTheDocument();
  });

  it("renders a record whose actors are null without reading an entity", () => {
    const legacy = { ...record, actors: null as unknown as ContentRecord["actors"] };

    renderCard(legacy);

    expect(screen.getByText("Harbour Chase")).toBeInTheDocument();
    expect(fetchEntity).not.toHaveBeenCalled();
  });
});

describe("DesktopCard franchise chip", () => {
  const franchised = { ...record, franchise: { id: "f-1", name: "Harbour Saga" } };

  it("shows the franchise in the footer in place of the series name", () => {
    renderCard({ ...franchised, series: { id: "s-1", name: "Night Shift" } });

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

  it("leaves the series name and reads no franchise when the record has none", () => {
    renderCard({ ...record, franchise: null, series: { id: "s-1", name: "Night Shift" } });

    expect(screen.getByText("Night Shift")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Franchise:/ })).not.toBeInTheDocument();
    expect(fetchEntity).not.toHaveBeenCalledWith("franchise", expect.anything());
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
