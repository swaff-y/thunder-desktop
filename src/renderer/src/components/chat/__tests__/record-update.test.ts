import { describe, expect, it } from "vitest";
import { EMPTY_RECORD_UPDATE, formatRecordUpdate, hasRecordUpdate } from "../record-update";

const filled = {
  recordId: "rec_1138",
  name: "Alien",
  maleActors: "Tom Skerritt\nJohn Hurt",
  femaleActors: "Sigourney Weaver\nVeronica Cartwright",
  tags: "sci-fi",
};

describe("formatRecordUpdate", () => {
  it("composes the five blocks in order", () => {
    expect(formatRecordUpdate(filled)).toBe(
      [
        "Update record:",
        "rec_1138",
        "",
        "Name:",
        "Alien",
        "",
        "add male actors:",
        "Tom Skerritt",
        "John Hurt",
        "",
        "add female actors:",
        "Sigourney Weaver",
        "Veronica Cartwright",
        "",
        "add tags:",
        "sci-fi",
      ].join("\n")
    );
  });

  it("omits the whole block an empty field would head", () => {
    expect(formatRecordUpdate({ ...EMPTY_RECORD_UPDATE, maleActors: "John Hurt" })).toBe(
      "add male actors:\nJohn Hurt"
    );
  });

  it("leaves no blank line at either end", () => {
    const composed = formatRecordUpdate({ ...filled, recordId: "\nrec_1138", tags: "sci-fi\n\n" });

    expect(composed.startsWith("Update record:")).toBe(true);
    expect(composed.endsWith("sci-fi")).toBe(true);
  });

  it("keeps one line per real value", () => {
    // A trailing newline is not an empty actor, and neither is the blank line
    // someone leaves between two of them.
    expect(
      formatRecordUpdate({
        ...EMPTY_RECORD_UPDATE,
        femaleActors: "  Sigourney Weaver  \n\n\nVeronica Cartwright\n",
      })
    ).toBe("add female actors:\nSigourney Weaver\nVeronica Cartwright");
  });

  it("composes nothing from an empty form", () => {
    expect(formatRecordUpdate(EMPTY_RECORD_UPDATE)).toBe("");
  });
});

describe("hasRecordUpdate", () => {
  it("is false for an empty form and for one holding only whitespace", () => {
    expect(hasRecordUpdate(EMPTY_RECORD_UPDATE)).toBe(false);
    expect(hasRecordUpdate({ ...EMPTY_RECORD_UPDATE, tags: "  \n " })).toBe(false);
  });

  it("is true as soon as one field carries a value", () => {
    expect(hasRecordUpdate({ ...EMPTY_RECORD_UPDATE, recordId: "rec_1" })).toBe(true);
  });
});
