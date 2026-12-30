/**
 * TD-086: what a chat turn's write means for the query cache.
 * TD-135: each tool reads its subject from halo-mcp's real args.
 */

import type { QueryKey } from "@tanstack/react-query";
import type { ChatAction } from "@swaff-y/thunder-core";

/**
 * Prefixes, not exact keys, so `["records", apiPath, id]` and
 * `["category", apiPath, filter, gender, nationality]` both match without the renderer
 * guessing which list is on screen. Every catalogue write gets all four: a rename shows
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

/** Every `["record", id]` page. */
const ALL_RECORDS: readonly QueryKey[] = [["record"]];

/** Every `["stats", …]` query: top, trending, platform, summary, timeline, ctr. */
const STATS: readonly QueryKey[] = [["stats"]];

type ToolArgs = Record<string, unknown>;
/** The keys of the things a write changed, read from that tool's halo-mcp args. */
type SubjectResolver = (args: ToolArgs) => QueryKey[];

function stringArg(args: ToolArgs, name: string): string | undefined {
  const value = args[name];
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function subjectKey(entityType: string, id: string): QueryKey {
  return entityType === "record" ? ["record", id] : ["entity", entityType, id];
}

function idOf(entityType: string): SubjectResolver {
  return (args) => {
    const id = stringArg(args, "id");
    return id ? [subjectKey(entityType, id)] : [];
  };
}

// halo-mcp's `entity_type` is singular — `actor`, never `actors` and never a
// route segment — which is what `["entity", …]` already holds.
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

/** What one halo-mcp write invalidates: its subjects, then fixed prefixes. */
interface WriteEffect {
  subjects: SubjectResolver;
  prefixes: readonly QueryKey[];
}

function write(subjects: SubjectResolver, ...prefixes: (readonly QueryKey[])[]): WriteEffect {
  return { subjects, prefixes: prefixes.flat() };
}

/**
 * The halo-mcp tools that change something, each with the args
 * (`halo-mcp/lib/halo_mcp/tools/<tool>.rb`) that name what it changed and the
 * prefixes it moves. This is halo-mcp's vocabulary held on this side of the
 * wire, so it drifts the day halo-mcp adds a tool or renames an arg — the same
 * failure mode as `LIST_TOOLS` (TD-078). A write missing from here leaves the
 * page showing what it showed before the turn.
 *
 * - `unassociate_entity` strips the entity from every record that held it, so
 *   every open record page is stale (`ALL_RECORDS`).
 * - A write that adds or removes a record or an entity changes which rows the
 *   stats tables hold (`STATS`). `bulk_update_records` is one: Halo's
 *   `array_check_and_create` manufactures entities from a record patch.
 * - `record_interaction` adds one to a like, watch or click counter: the
 *   record or entity it names and every stats query, which are built from
 *   those counters. No list renders a counter, so the collections stay.
 * - `manage_user` changes a Cognito account (name, email, groups, enabled,
 *   deleted). Nothing in this app shows an account, so it invalidates nothing;
 *   it is listed so the table covers every halo-mcp write.
 */
export const WRITE_TOOLS: ReadonlyMap<string, WriteEffect> = new Map([
  ["update_record", write(idOf("record"), COLLECTION_KEYS)],
  ["reprocess_record", write(idOf("record"), COLLECTION_KEYS)],
  ["request_upload_url", write(typedId, COLLECTION_KEYS)],
  ["request_image_slot_upload_url", write(idOf("record"), COLLECTION_KEYS)],
  ["bulk_update_records", write(recordIds, COLLECTION_KEYS, STATS)],
  ["create_record", write(noSubject, COLLECTION_KEYS, STATS)],
  ["update_actor", write(idOf("actor"), COLLECTION_KEYS)],
  ["create_entity", write(noSubject, COLLECTION_KEYS, STATS)],
  ["delete_item", write(typedId, COLLECTION_KEYS, STATS)],
  ["unassociate_entity", write(typedId, COLLECTION_KEYS, ALL_RECORDS)],
  ["record_interaction", write(typedId, STATS)],
  ["manage_user", write(noSubject)],
]);

/** The keys a settled turn should invalidate. A read turn invalidates nothing. */
export function invalidationsFor(action: ChatAction | undefined): QueryKey[] {
  if (!action?.tool) return [];
  const effect = WRITE_TOOLS.get(action.tool);
  if (!effect) return [];
  return [...effect.subjects(action.args ?? {}), ...effect.prefixes];
}
