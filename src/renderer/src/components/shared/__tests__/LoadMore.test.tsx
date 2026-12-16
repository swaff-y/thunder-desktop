import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import LoadMore from "../LoadMore";

function renderLoadMore(props: Partial<React.ComponentProps<typeof LoadMore>> = {}) {
  return render(
    <LoadMore
      hasNextPage={false}
      isFetchingNextPage={false}
      fetchNextPage={() => {}}
      hasItems
      {...props}
    />
  );
}

describe("LoadMore", () => {
  it("styles the end caption once the list has ended", () => {
    renderLoadMore();

    expect(getComputedStyle(screen.getByText("End of results")).textAlign).toBe("center");
  });

  it("shows no end caption under an empty list", () => {
    renderLoadMore({ hasItems: false });

    expect(screen.queryByText("End of results")).not.toBeInTheDocument();
  });

  it("offers Load More while another page exists", async () => {
    const fetchNextPage = vi.fn();
    renderLoadMore({ hasNextPage: true, fetchNextPage });

    await userEvent.click(screen.getByRole("button", { name: "Load More" }));

    expect(fetchNextPage).toHaveBeenCalledOnce();
    expect(screen.queryByText("End of results")).not.toBeInTheDocument();
  });

  it("offers Load More under an empty list when another page exists", () => {
    renderLoadMore({ hasItems: false, hasNextPage: true });

    expect(screen.getByRole("button", { name: "Load More" })).toBeInTheDocument();
  });

  it("announces the spinner while fetching", () => {
    renderLoadMore({ hasNextPage: true, isFetchingNextPage: true });

    expect(screen.getByRole("status")).toHaveTextContent("Loading more");
    expect(screen.queryByRole("button", { name: "Load More" })).not.toBeInTheDocument();
  });
});
