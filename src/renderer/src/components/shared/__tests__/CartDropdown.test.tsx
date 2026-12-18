import { beforeEach, describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import CartDropdown from "../CartDropdown";
import { CartProvider } from "../../../hooks/useCart";
import type { ContentRecord, ImageSlot } from "../../../types";

function queue(images: ImageSlot[]) {
  const item = { id: "r-1", name: "Harbour Night", images } as ContentRecord;
  sessionStorage.setItem("thunder_cart", JSON.stringify([item]));
}

async function openQueue() {
  const view = render(
    <MemoryRouter>
      <CartProvider>
        <CartDropdown />
      </CartProvider>
    </MemoryRouter>
  );
  await userEvent.click(screen.getByRole("button", { name: "Watch queue" }));
  expect(screen.getByText("Harbour Night")).toBeInTheDocument();
  return view.container.querySelector(".cart-item-thumb") as HTMLElement;
}

beforeEach(() => sessionStorage.clear());

describe("CartDropdown", () => {
  it("shows the first processed slot when slot 0 is still processing", async () => {
    queue([
      { url: null, status: "processing" },
      { url: "https://cdn.example/slot-1.jpg", status: "processed" },
    ]);
    const thumb = await openQueue();
    expect(thumb.querySelector("img")?.getAttribute("src")).toBe("https://cdn.example/slot-1.jpg");
  });

  it("shows the placeholder when no slot is processed", async () => {
    queue([{ url: null, status: "processing" }]);
    const thumb = await openQueue();
    expect(thumb.querySelector("img")).toBeNull();
    expect(thumb.querySelector(".cart-item-no-img")).not.toBeNull();
  });
});
