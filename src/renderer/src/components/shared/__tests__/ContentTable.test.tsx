import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import type { ContentRecord } from "../../../types";
import ContentTable from "../ContentTable";
import { actorRef, avatarRef } from "../../../types/__tests__/fixtures";

const WEBSCENE_RECORD: ContentRecord = {
  id: "rec1",
  name: "A Record",
  webscene: { id: "web1", name: "A Webscene" },
  actors: [actorRef("act1", "An Actor", { gender: "female", nationality: { code: "AU", displayName: "Australian" } })],
  tags: [avatarRef("tag", "tag1", "A Tag")],
  images: [],
};

function renderTable(record: ContentRecord = WEBSCENE_RECORD) {
  return render(
    <MemoryRouter>
      <ContentTable record={record} />
    </MemoryRouter>
  );
}

describe("ContentTable", () => {
  it("shows a franchise row with a link to the franchise", () => {
    renderTable({
      ...WEBSCENE_RECORD,
      franchise: avatarRef("franchise", "f-1", "Harbour Saga"),
    });

    expect(screen.getByText("Franchise:")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Franchise: Harbour Saga" })).toHaveAttribute(
      "href",
      "/franchises/f-1"
    );
  });

  it("shows no franchise row when the record has none", () => {
    renderTable({ ...WEBSCENE_RECORD, franchise: null });

    expect(screen.queryByText("Franchise:")).not.toBeInTheDocument();
  });

  it("links a webscene record to its webscene", () => {
    renderTable();

    expect(screen.getByRole("link", { name: "A Webscene" })).toHaveAttribute(
      "href",
      "/webscenes/web1"
    );
  });
});
