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

describe("records with avatar refs", () => {
  const CARD_RECORD = {
    id: "r-2",
    name: "Harbour Chase",
    franchise: {
      id: "f-1",
      name: "Harbour Saga",
      url: "https://halo.test/f-1_franchise.jpg",
      imageKey: "f-1_franchise",
      imageVersion: 3,
    },
    actors: [
      {
        id: "a-1",
        name: "Anna",
        url: "https://halo.test/a-1_actor.jpg",
        imageKey: "a-1_actor",
        imageVersion: 2,
        gender: "female",
        nationality: { code: "AU", displayName: "Australian" },
      },
      {
        id: "a-2",
        name: "Bea",
        url: null,
        imageKey: "a-2_actor",
        imageVersion: 1,
        gender: null,
        nationality: null,
      },
    ],
    tags: [{ id: "t-1", name: "Coastal", url: null, imageKey: "t-1_tag", imageVersion: 1 }],
    images: [],
  };

  it("exposes each ref's avatar and actor traits unchanged", async () => {
    get.mockResolvedValue({ data: { data: CARD_RECORD } });

    const record = await fetchRecord(CARD_RECORD.id);

    expect(record.franchise).toEqual(CARD_RECORD.franchise);
    expect(record.actors).toEqual(CARD_RECORD.actors);
    expect(record.tags).toEqual(CARD_RECORD.tags);
  });
});
