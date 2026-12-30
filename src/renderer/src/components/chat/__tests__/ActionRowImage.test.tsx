import { describe, expect, it, vi } from "vitest";
import { fireEvent, render } from "@testing-library/react";
import type { ListRow } from "@swaff-y/thunder-core";
import ActionRowImage from "../ActionRowImage";

vi.mock("../useActionImages", () => ({
  useActionImages: () => ({
    slides: [{ url: "https://halo.test/rec-1_0.jpg", imageKey: "rec-1_0" }],
    isLoading: false,
    isError: false,
  }),
}));

const ROW: ListRow = {
  key: "rec-1",
  id: "rec-1",
  name: "Nightjar Sessions",
  metric: null,
  image: { kind: "record", id: "rec-1" },
};

describe("ActionRowImage", () => {
  it("draws the row's thumbnail", () => {
    const { container } = render(<ActionRowImage row={ROW} />);

    expect(container.querySelector("img")).toHaveAttribute("src", "https://halo.test/rec-1_0.jpg");
  });

  it("leaves the slot empty when the thumbnail's url has expired", () => {
    const { container } = render(<ActionRowImage row={ROW} />);

    fireEvent.error(container.querySelector("img") as HTMLImageElement);

    expect(container.querySelector("img")).not.toBeInTheDocument();
  });
});
