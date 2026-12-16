import { describe, expect, it } from "vitest";
import { imageSlotsOf, processedImageUrl } from "..";

describe("imageSlotsOf", () => {
  it("keeps an unprocessed avatar's url null", () => {
    expect(imageSlotsOf({ id: "f-1", status: "processing" })).toEqual([
      { url: null, imageKey: "f-1", imageVersion: undefined, status: "processing" },
    ]);
  });

  it("passes a record's slots through untouched", () => {
    const images = [
      { url: null, status: "awaiting" as const },
      { url: "https://halo.test/a.jpg", status: "processed" as const },
    ];
    expect(imageSlotsOf({ id: "r-1", images })).toEqual(images);
  });
});

describe("processedImageUrl", () => {
  it("is undefined while every slot is unprocessed", () => {
    expect(
      processedImageUrl({ id: "r-1", images: [{ url: null, status: "processing" }] })
    ).toBeUndefined();
  });

  it("is the first processed slot's url", () => {
    expect(
      processedImageUrl({
        id: "r-1",
        images: [
          { url: null, status: "awaiting" },
          { url: "https://halo.test/b.jpg", status: "processed" },
        ],
      })
    ).toBe("https://halo.test/b.jpg");
  });
});
