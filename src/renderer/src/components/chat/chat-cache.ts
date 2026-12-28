/**
 * TD-086: what a chat turn's write means for the query cache.
 * TD-135: each tool reads its subject from halo-mcp's real args.
 */

import type { QueryKey } from "@tanstack/react-query";
import type { ChatAction } from "@swaff-y/thunder-core";

/**
 * Prefixes, not exact keys, so `["records", apiPath, id]` and
 * `["category", apiPath, filter, gender, nationality]` both match without the renderer
 * guessing which list is on screen. Every write gets all four: a rename shows
 * in each of them, an association change moves a record between entity lists,
 * and Halo's `array_check_and_create` manufactures entities from a record
 * patch, so even a record write can add rows to an entity list.
 */
const COLLECTION_KEYS: readonly QueryKey[] = [
  ["records"],
  ["category"],
  ["randomRecords"],
  ["userRecords"],
];

type ToolArgs = Record<string, unknown>;
/** The keys of the things a write changed, read from that tool's halo-mcp args. */
type SubjectResolver = (args: ToolArgs) => QueryKey[];

function stringArg(args: ToolArgs, name: string): string | undefined {
  const value = args[name];
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

// halo-mcp's `entity_type` is singular — `actor`, never `actors` and never a
// route segment — which is what `["entity", …]` already holds.
function subjectKey(entityType: string, id: string): QueryKey {
  return entityType === "record" ? ["record", id] : ["entity", entityType, id];
}

function idOf(entityType: string): SubjectResolver {
  return (args) => {
    const id = stringArg(args, "id");
    return id ? [subjectKey(entityType, id)] : [];
  };
}

function typedId(args: ToolArgs): QueryKey[] {
  const entityType = stringArg(args, "entity_type");
  const id = stringArg(args, "id");
  return entityType && id ? [subjectKey(entityType, id)] : [];
}

function recordIds(args: ToolArgs): QueryKey[] {
  const ids = args.record_ids;
  if (!Array.isArray(ids)) return [];
  return ids
    .filter((id): id is string => typeof id === "string" && id.length > 0)
    .map((id) => subjectKey("record", id));
}

function noSubject(): QueryKey[] {
  return [];
}

/**
 * The halo-mcp tools that change something, each with the args
 * (`halo-mcp/lib/halo_mcp/tools/<tool>.rb`) that name what it changed. This is
 * halo-mcp's vocabulary held on this side of the wire, so it drifts the day
 * halo-mcp adds a tool or renames an arg — the same failure mode as
 * `LIST_TOOLS` (TD-078). A write missing from here leaves the page showing
 * what it showed before the turn.
 */
export const WRITE_TOOLS: ReadonlyMap<string, SubjectResolver> = new Map([
  ["update_record", idOf("record")],
  ["reprocess_record", idOf("record")],
  ["request_upload_url", typedId],
  ["request_image_slot_upload_url", idOf("record")],
  ["bulk_update_records", recordIds],
  ["create_record", noSubject],
  ["update_actor", idOf("actor")],
  ["create_entity", noSubject],
  ["delete_item", typedId],
  ["unassociate_entity", typedId],
]);

/** The keys a settled turn should invalidate. A read turn invalidates nothing. */
export function invalidationsFor(action: ChatAction | undefined): QueryKey[] {
  const resolveSubjects = action?.tool ? WRITE_TOOLS.get(action.tool) : undefined;
  if (!action || !resolveSubjects) return [];
  return [...resolveSubjects(action.args ?? {}), ...COLLECTION_KEYS];
}
