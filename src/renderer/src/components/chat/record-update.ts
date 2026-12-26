/**
 * TD-131, ported from web-thunder WT-020. The five fields the record-update
 * form holds, as the user typed them. Three are multiline and carry one value
 * per line; they stay raw text rather than arrays so the box the user is
 * typing in is the only copy, blank lines and all, until the block is composed.
 */
export type RecordUpdateFields = {
  recordId: string;
  name: string;
  maleActors: string;
  femaleActors: string;
  tags: string;
};

export const EMPTY_RECORD_UPDATE: RecordUpdateFields = {
  recordId: "",
  name: "",
  maleActors: "",
  femaleActors: "",
  tags: "",
};

/**
 * One line per real value. A trailing newline is not an empty actor, and
 * neither is the blank line someone leaves between two of them.
 */
function values(field: string): string[] {
  return field
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

/** A heading and its values, or nothing — never a heading with nothing under it. */
function block(heading: string, field: string): string | null {
  const lines = values(field);
  return lines.length === 0 ? null : [heading, ...lines].join("\n");
}

/** Whether there is anything to compose. What disables Submit. */
export function hasRecordUpdate(fields: RecordUpdateFields): boolean {
  return Object.values(fields).some((field) => field.trim().length > 0);
}

/**
 * The block thunder-context recognises, which is the whole point of the form:
 * the headings and their order are fixed, and the user types only the values.
 * Blocks are separated by a blank line and there is none at either end,
 * because this lands in the composer as the draft for the user to read.
 */
export function formatRecordUpdate(fields: RecordUpdateFields): string {
  return [
    block("Update record:", fields.recordId),
    block("Name:", fields.name),
    block("add male actors:", fields.maleActors),
    block("add female actors:", fields.femaleActors),
    block("add tags:", fields.tags),
  ]
    .filter((composed): composed is string => composed !== null)
    .join("\n\n");
}
