import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import CartDropdown from "../CartDropdown";
import { CartProvider, useCart } from "../../../hooks/useCart";
import type { ContentRecord, ImageSlot } from "../../../types";

const fetchRecord = vi.fn();

vi.mock("../../../api/halo", () => ({
  fetchRecord: (...args: unknown[]) => fetchRecord(...args),
}));

vi.mock("../../../hooks/useAuth", () => ({
  useAuth: () => ({ isAuthenticated: true }),
}));

function record(images: ImageSlot[]): ContentRecord {
  return { id: "r-1", name: "Harbour Night", images } as ContentRecord;
}

function queue(images: ImageSlot[]) {
  sessionStorage.setItem("thunder_cart", JSON.stringify([record(images)]));
}

function renderQueue(children: React.ReactNode = <CartDropdown />) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <CartProvider>{children}</CartProvider>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

async function openQueue() {
  renderQueue();
  await userEvent.click(screen.getByRole("button", { name: "Watch queue" }));
  expect(screen.getByText("Harbour Night")).toBeInTheDocument();
}

function thumbSrc() {
  return screen.getByRole("listitem").querySelector("img")?.getAttribute("src");
}

beforeEach(() => {
  sessionStorage.clear();
  fetchRecord.mockReset();
  fetchRecord.mockReturnValue(new Promise(() => {}));
});

describe("CartDropdown", () => {
  it("shows the first processed slot when slot 0 is still processing", async () => {
    queue([
      { url: null, status: "processing" },
      { url: "https://cdn.example/slot-1.jpg", status: "processed" },
    ]);
    await openQueue();
    expect(thumbSrc()).toBe("https://cdn.example/slot-1.jpg");
  });

  it("shows the placeholder when no slot is processed", async () => {
    queue([{ url: null, status: "processing" }]);
    await openQueue();
    expect(thumbSrc()).toBeUndefined();
    expect(screen.getByRole("listitem").querySelector(".cart-item-no-img")).not.toBeNull();
  });

  it("shows the placeholder when the thumbnail url has expired", async () => {
    queue([{ url: "https://cdn.example/expired.jpg", status: "processed" }]);
    await openQueue();

    fireEvent.error(screen.getByRole("listitem").querySelector("img") as HTMLImageElement);

    expect(thumbSrc()).toBeUndefined();
    expect(screen.getByRole("listitem").querySelector(".cart-item-no-img")).not.toBeNull();
  });

  it("shows the processed image once a refetch returns it, without re-adding", async () => {
    queue([{ url: null, status: "processing" }]);
    let respond: (current: ContentRecord) => void = () => {};
    fetchRecord.mockReturnValue(new Promise((resolve) => (respond = resolve)));
    await openQueue();
    expect(thumbSrc()).toBeUndefined();

    respond(record([{ url: "https://cdn.example/fresh.jpg", status: "processed" }]));

    await waitFor(() => expect(thumbSrc()).toBe("https://cdn.example/fresh.jpg"));
  });

  it("replaces an expired saved url with the current one", async () => {
    queue([{ url: "https://cdn.example/expired.jpg", status: "processed" }]);
    fetchRecord.mockResolvedValue(
      record([{ url: "https://cdn.example/current.jpg", status: "processed" }])
    );
    await openQueue();

    await waitFor(() => expect(thumbSrc()).toBe("https://cdn.example/current.jpg"));
  });

  it("keeps a queued record across a remount", async () => {
    function AddButton() {
      const { add } = useCart();
      return (
        <button onClick={() => add(record([{ url: "https://cdn.example/slot-0.jpg", status: "processed" }]))}>
          Queue it
        </button>
      );
    }
    const first = renderQueue(<AddButton />);
    await userEvent.click(screen.getByRole("button", { name: "Queue it" }));
    first.unmount();

    await openQueue();

    expect(thumbSrc()).toBe("https://cdn.example/slot-0.jpg");
  });
});
