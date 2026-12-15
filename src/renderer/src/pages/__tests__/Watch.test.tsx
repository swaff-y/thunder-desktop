import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ContentRecord } from "../../types";
import Watch from "../Watch";

const fetchRecord = vi.fn();

vi.mock("../../api/halo", () => ({
  fetchRecord: (...args: unknown[]) => fetchRecord(...args),
  fetchCategoryItems: vi.fn(async () => ({ data: [], meta: {} })),
  watchRecord: vi.fn(async () => {}),
  likeRecord: vi.fn(async () => {}),
}));

vi.mock("../../hooks/useMediaLease", () => {
  const refetch = vi.fn();
  return {
    useMediaLease: (id: string) => ({
      data: { url: `https://media.test/${id}`, issuedAt: 0, expiresAt: Number.MAX_SAFE_INTEGER },
      isError: false,
      isEnabled: true,
      refetch,
    }),
  };
});

vi.mock("../../hooks/useAuth", () => ({
  useAuth: () => ({ isAuthenticated: true }),
}));

vi.mock("../../hooks/useTabHistory", () => ({
  useTabHistory: () => ({ resolveWatchBackTarget: () => "/actors" }),
}));

function record(name: string): ContentRecord {
  return { id: "rec-1", name, actors: [], tags: [], images: [] } as ContentRecord;
}

function deferred<T>(): { promise: Promise<T>; resolve: (v: T) => void; reject: (e: Error) => void } {
  let resolve!: (v: T) => void;
  let reject!: (e: Error) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function renderWatch() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <Watch id="rec-1" />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

function reloadButton(): HTMLButtonElement {
  return screen.getByRole("button", { name: "Reload record" });
}

beforeEach(() => {
  fetchRecord.mockReset();
});

describe("Watch reload button", () => {
  it("refetches the record once per click and redraws with the server's copy", async () => {
    fetchRecord.mockResolvedValueOnce(record("Old name")).mockResolvedValueOnce(record("New name"));
    renderWatch();

    await screen.findByRole("heading", { level: 2, name: "Old name" });
    await userEvent.click(reloadButton());

    await screen.findByRole("heading", { level: 2, name: "New name" });
    expect(fetchRecord).toHaveBeenCalledTimes(2);
  });

  it("does not remount the player when the record's name changes", async () => {
    fetchRecord.mockResolvedValueOnce(record("Old name")).mockResolvedValueOnce(record("New name"));
    const { container } = renderWatch();

    await screen.findByRole("heading", { level: 2, name: "Old name" });
    const video = container.querySelector("video");
    const src = video?.getAttribute("src");

    await userEvent.click(reloadButton());
    await screen.findByRole("heading", { level: 2, name: "New name" });

    expect(container.querySelector("video")).toBe(video);
    expect(video?.getAttribute("src")).toBe(src);
  });

  it("is disabled while the request is in flight", async () => {
    const pending = deferred<ContentRecord>();
    fetchRecord.mockResolvedValueOnce(record("Old name")).mockReturnValueOnce(pending.promise);
    renderWatch();

    await screen.findByRole("heading", { level: 2, name: "Old name" });
    await userEvent.click(reloadButton());

    await waitFor(() => expect(reloadButton()).toBeDisabled());

    pending.resolve(record("New name"));
    await waitFor(() => expect(reloadButton()).toBeEnabled());
  });

  it("keeps the previous record on screen when a reload fails", async () => {
    fetchRecord
      .mockResolvedValueOnce(record("Old name"))
      .mockRejectedValueOnce(new Error("network down"));
    renderWatch();

    await screen.findByRole("heading", { level: 2, name: "Old name" });
    await userEvent.click(reloadButton());

    await waitFor(() => expect(fetchRecord).toHaveBeenCalledTimes(2));
    expect(screen.getByRole("heading", { level: 2, name: "Old name" })).toBeInTheDocument();
    expect(screen.queryByText("network down")).not.toBeInTheDocument();
  });
});

describe("Watch copy record id", () => {
  it("copies the record's id to the clipboard", async () => {
    const writeText = vi.fn(async () => {});
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    fetchRecord.mockResolvedValue(record("Old name"));
    renderWatch();

    await screen.findByRole("heading", { level: 2, name: "Old name" });
    await userEvent.click(screen.getByRole("button", { name: "Copy record ID" }));

    expect(writeText).toHaveBeenCalledWith("rec-1");
    expect(await screen.findByRole("button", { name: "Copied" })).toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it("sits beside the record's name, not with the like and reload buttons", async () => {
    // `.watch-title-row` is `space-between`, so anything in the actions group
    // lands hard right, a title's width away from the name it belongs to.
    fetchRecord.mockResolvedValue(record("Old name"));
    renderWatch();

    const heading = await screen.findByRole("heading", { level: 2, name: "Old name" });
    const copy = screen.getByRole("button", { name: "Copy record ID" });

    expect(copy.parentElement).toBe(heading.parentElement);
    expect(reloadButton().parentElement).not.toBe(heading.parentElement);
  });
});
