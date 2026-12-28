import { beforeEach, describe, expect, it, vi } from "vitest";

const get = vi.fn();

vi.mock("../client", () => ({
  default: {
    get: (...args: unknown[]) => get(...args),
  },
  getAuthHeaders: () => ({}),
}));

const { fetchCategoryRecords, fetchRandomRecords, fetchRecord, fetchUserRecords } = await import(
  "../halo"
);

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

/** TD-139: every record list goes through one helper, so one set of cases covers them all. */
describe("record list requests", () => {
  beforeEach(() => {
    get.mockResolvedValue({ data: { data: [LEGACY_RECORD], meta: {} } });
  });

  it.each(["actor", "series", "movie", "webscene", "franchise", "tag"])(
    "lists a %s's records off v1/{path}/{id}/records",
    async (apiPath) => {
      await fetchCategoryRecords(apiPath, "id-1", {});
      expect(get).toHaveBeenCalledWith(`v1/${apiPath}/id-1/records?limit=50`);
    }
  );

  it("encodes the id in every record path", async () => {
    await fetchCategoryRecords("tag", "a/b c", {});
    await fetchUserRecords("u/1", {});
    expect(get).toHaveBeenNthCalledWith(1, "v1/tag/a%2Fb%20c/records?limit=50");
    expect(get).toHaveBeenNthCalledWith(2, "v1/user/u%2F1/records?limit=50");
  });

  it("carries the caller's limit, cursor and filter", async () => {
    await fetchUserRecords("u-1", { limit: 100, lastEvaluatedKey: "abc", filter: " tide " });
    expect(get).toHaveBeenCalledWith("v1/user/u-1/records?limit=100&start_key=abc&filter=tide");
  });

  it("fetches random records off the bare path and parses them", async () => {
    const page = await fetchRandomRecords();
    expect(get).toHaveBeenCalledWith("v1/record/random");
    expect(page.data[0].tags).toEqual([]);
  });

  it("parses every list's null refs as empty lists", async () => {
    const page = await fetchUserRecords("u-1", {});
    expect(page.data[0].actors).toEqual([]);
  });
});
