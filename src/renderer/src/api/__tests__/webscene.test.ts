import { beforeEach, describe, expect, it, vi } from "vitest";

const get = vi.fn();

vi.mock("../client", () => ({
  default: {
    get: (...args: unknown[]) => get(...args),
  },
  getAuthHeaders: () => ({}),
  getCachedCreds: () => null,
}));

const { fetchWebsceneRecords, fetchWebscenes } = await import("../halo");

const WEBSCENE = { id: "0cea8e0be146e65d8dab", name: "A Webscene" };

beforeEach(() => {
  get.mockReset();
});

describe("webscene ports", () => {
  it("lists webscenes and their records off halo's own paths", async () => {
    get.mockResolvedValue({ data: { data: [], meta: {} } });

    await fetchWebscenes({});
    await fetchWebsceneRecords(WEBSCENE.id, {});

    expect(get).toHaveBeenCalledWith("v1/webscene?limit=50");
    expect(get).toHaveBeenCalledWith(`v1/webscene/${WEBSCENE.id}/records?limit=50`);
  });
});
