import { beforeEach, describe, expect, it, vi } from "vitest";

const get = vi.fn();

vi.mock("../client", () => ({
  default: {
    get: (...args: unknown[]) => get(...args),
  },
  getAuthHeaders: () => ({}),
}));

const { fetchCategoryRecords, fetchRecord } = await import("../halo");

const LEGACY_RECORD = {
  id: "r-1",
  name: "Harbour Chase",
  actors: null,
  tags: null,
  images: [],
};

beforeEach(() => {
  get.mockReset();
});

describe("legacy records with null refs", () => {
  it("reads a single record's null actors and tags as empty lists", async () => {
    get.mockResolvedValue({ data: { data: LEGACY_RECORD } });

    const record = await fetchRecord(LEGACY_RECORD.id);

    expect(record.actors).toEqual([]);
    expect(record.tags).toEqual([]);
  });

  it("reads a record list's null actors and tags as empty lists", async () => {
    get.mockResolvedValue({ data: { data: [LEGACY_RECORD], meta: {} } });

    const page = await fetchCategoryRecords("series", "s-1", {});

    expect(page.data[0].actors).toEqual([]);
    expect(page.data[0].tags).toEqual([]);
  });
});
