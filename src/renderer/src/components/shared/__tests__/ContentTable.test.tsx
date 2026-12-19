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
  actors: [
    {
      id: "act1",
      name: "An Actor",
      url: null,
      imageKey: "act1",
      imageVersion: 1,
      gender: "female",
      nationality: { code: "AU", displayName: "Australian" },
    },
  ],
  tags: [{ id: "tag1", name: "A Tag", url: null, imageKey: "tag1", imageVersion: 1 }],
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
  });

  it("shows a franchise row with a link to the franchise", () => {
    renderTable({
      ...WEBSCENE_RECORD,
      franchise: { id: "f-1", name: "Harbour Saga", url: null, imageKey: "f-1", imageVersion: 1 },
    });

    expect(screen.getByText("Franchise:")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Franchise: Harbour Saga" })).toHaveAttribute(
      "href",
      "/franchises/f-1"
    );
  });

  it("reads no entity to draw the franchise row", () => {
    renderTable({
      ...WEBSCENE_RECORD,
      franchise: { id: "f-1", name: "Harbour Saga", url: null, imageKey: "f-1", imageVersion: 1 },
    });

    expect(screen.getByRole("link", { name: "Franchise: Harbour Saga" })).toBeInTheDocument();
    expect(fetchEntity).not.toHaveBeenCalled();
  });

  it("shows no franchise row and reads no franchise when the record has none", () => {
    renderTable({ ...WEBSCENE_RECORD, franchise: null });

    expect(screen.queryByText("Franchise:")).not.toBeInTheDocument();
    expect(fetchEntity).not.toHaveBeenCalled();
  });

  it("links a webscene record to its webscene", () => {
    renderTable();

    expect(screen.getByRole("link", { name: "A Webscene" })).toHaveAttribute(
      "href",
      "/webscenes/web1"
    );
  });
});
