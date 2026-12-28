import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import type { AvatarRef } from "../../../types";
import FranchiseChip from "../FranchiseChip";
import { avatarRef } from "../../../types/__tests__/fixtures";

const trackEntityClick = vi.fn();

vi.mock("../../../api/halo", () => ({
  trackEntityClick: (...args: unknown[]) => trackEntityClick(...args),
}));

const processed = avatarRef("franchise", "f-1", "Harbour Saga", {
  url: "https://cdn.test/f-1.jpg",
  imageVersion: 3,
});
const placeholder = avatarRef("franchise", "f-1", "Harbour Saga");

function renderChip(franchise: AvatarRef = processed) {
  return render(
    <MemoryRouter initialEntries={["/"]}>
      <Routes>
        <Route path="/" element={<FranchiseChip franchise={franchise} />} />
        <Route path="/franchises/:id" element={<div>franchise page</div>} />
      </Routes>
    </MemoryRouter>
  );
}

beforeEach(() => {
  trackEntityClick.mockReset();
});

describe("FranchiseChip", () => {
  it("shows the avatar from the ref", () => {
    const { container } = renderChip();

    expect(screen.getByText("Harbour Saga")).toBeInTheDocument();
    expect(container.querySelector("img")).toHaveAttribute("src", "https://cdn.test/f-1.jpg");
    expect(container.querySelector("img")).toHaveAttribute("alt", "");
  });

  it("shows the initial in the same sized avatar while the url is null", () => {
    const { container } = renderChip(placeholder);

    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector(".franchise-chip-avatar")).toHaveTextContent("H");
    expect(screen.getByRole("link", { name: "Franchise: Harbour Saga" })).toBeInTheDocument();
  });

  it("shows the initial when the avatar url has expired", () => {
    const { container } = renderChip();

    fireEvent.error(container.querySelector("img") as HTMLImageElement);

    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector(".franchise-chip-avatar")).toHaveTextContent("H");
  });

  it("links to the franchise page with an accessible name", () => {
    renderChip();

    expect(screen.getByRole("link", { name: "Franchise: Harbour Saga" })).toHaveAttribute(
      "href",
      "/franchises/f-1"
    );
  });

  it("opens the franchise page without tracking a click", async () => {
    renderChip();
    await userEvent.click(screen.getByRole("link", { name: "Franchise: Harbour Saga" }));

    expect(screen.getByText("franchise page")).toBeInTheDocument();
    expect(trackEntityClick).not.toHaveBeenCalled();
  });
});
