import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ContentRecord } from "../../../types";
import ContentTable from "../ContentTable";

const fetchEntity = vi.fn();

vi.mock("../../../api/halo", () => ({
  fetchEntity: (...args: unknown[]) => fetchEntity(...args),
}));

vi.mock("../../../hooks/useAuth", () => ({
  useAuth: () => ({ isAuthenticated: true }),
}));

const WEBSCENE_RECORD: ContentRecord = {
  id: "rec1",
  name: "A Record",
  webscene: { id: "web1", name: "A Webscene" },
  actors: [{ id: "act1", name: "An Actor" }],
  tags: [{ id: "tag1", name: "A Tag" }],
  images: [],
};

function renderTable(record: ContentRecord = WEBSCENE_RECORD) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <ContentTable record={record} />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe("ContentTable", () => {
  beforeEach(() => {
    fetchEntity.mockReset();
    fetchEntity.mockResolvedValue({ id: "f-1", name: "Harbour Saga", status: "processing", url: null });
  });

  it("shows a franchise row with a link to the franchise ", () => {
    renderTable({ ...WEBSCENE_RECORD, franchise: { id: "f-1", name: "Harbour Saga" } });

    expect(screen.getByText("Franchise:")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Franchise: Harbour Saga" })).toHaveAttribute(
      "href",
      "/franchises/f-1"
    );
  });

  it("shows no franchise row and reads no franchise when the record has none", () => {
    renderTable({ ...WEBSCENE_RECORD, franchise: null });

    expect(screen.queryByText("Franchise:")).not.toBeInTheDocument();
    expect(fetchEntity).not.toHaveBeenCalled();
  });

  it("links a webscene record to its webscene ", () => {
    renderTable();

    expect(screen.getByRole("link", { name: "A Webscene" })).toHaveAttribute(
      "href",
      "/webscenes/web1"
    );
  });
});
