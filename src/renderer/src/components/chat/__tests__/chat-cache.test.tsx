/**
 * TD-086: what a settled turn invalidates, and the leaf that does it.
 *
 * The mapping is a pure function, so most of this file needs no React. The
 * rest covers the two ways the tracker gets it wrong: firing twice for one
 * turn, and firing for a transcript it was mounted with.
 */

import { describe, expect, it, vi, beforeEach } from "vitest";
import { act, render } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ChatAction, ChatTurn } from "@swaff-y/thunder-core";
import { invalidationsFor, WRITE_TOOLS } from "../chat-cache";
import ChatWriteTracker from "../ChatWriteTracker";

const turns: ChatTurn[] = [];
let redraw: (() => void) | undefined;

// `useChat` hands out a fresh `turns` array on every store update; `redraw`
// stands in for the store pushing one, so the tracker sees the same
// empty-then-hydrated timing `ChatProvider` really has.
vi.mock("@swaff-y/thunder-core", async () => {
  const { useReducer } = await import("react");
  return {
    useChat: () => {
      const [, force] = useReducer((n: number) => n + 1, 0);
      redraw = force;
      return { turns: [...turns] };
    },
  };
});

const COLLECTIONS = [["records"], ["category"], ["randomRecords"], ["userRecords"]];
const STATS = ["stats"];

/**
 * halo-mcp's write tools as of TD-150, copied by hand: this catches an entry
 * dropped here, not a tool halo-mcp adds. Rebuild it with
 * `grep -l 'read_only_hint: false' halo-mcp/lib/halo_mcp/tools/*.rb`.
 */
const HALO_MCP_WRITE_TOOLS = [
  "bulk_update_records",
  "create_entity",
  "create_record",
  "delete_item",
  "manage_user",
  "record_interaction",
  "reprocess_record",
  "request_image_slot_upload_url",
  "request_upload_url",
  "unassociate_entity",
  "update_actor",
  "update_record",
];

function action(tool: string | null, args: Record<string, unknown> = {}): ChatAction {
  return { kind: "none", tool, args, title: "", result: null } as ChatAction;
}

describe("invalidationsFor", () => {
  it("invalidates nothing for a turn with no action", () => {
    expect(invalidationsFor(undefined)).toEqual([]);
  });

  it("invalidates nothing for a tool-less action", () => {
    expect(invalidationsFor(action(null))).toEqual([]);
  });

  it("invalidates nothing for a read tool", () => {
    expect(invalidationsFor(action("search_records", { filter: "mar" }))).toEqual([]);
    expect(invalidationsFor(action("get_record", { id: "rec-1" }))).toEqual([]);
  });

  it("invalidates the record, every collection and the stats for a record patch", () => {
    // Halo's `array_check_and_create` runs on a single patch as on a bulk one,
    // so either can add an entity to the stats tables.
    expect(invalidationsFor(action("update_record", { id: "rec-1", tags: ["t-new"] }))).toEqual([
      ["record", "rec-1"],
      ...COLLECTIONS,
      STATS,
    ]);
  });

  it("invalidates the record and every collection for a record write", () => {
    expect(invalidationsFor(action("reprocess_record", { id: "rec-1" }))).toEqual([
      ["record", "rec-1"],
      ...COLLECTIONS,
    ]);
    expect(
      invalidationsFor(action("request_image_slot_upload_url", { id: "rec-1", slot: "p_1" }))
    ).toEqual([["record", "rec-1"], ...COLLECTIONS]);
  });

  it("reads request_upload_url's subject from its entity_type", () => {
    expect(
      invalidationsFor(action("request_upload_url", { entity_type: "record", id: "rec-1" }))
    ).toEqual([["record", "rec-1"], ...COLLECTIONS]);
    expect(
      invalidationsFor(action("request_upload_url", { entity_type: "actor", id: "a-1" }))
    ).toEqual([["entity", "actor", "a-1"], ...COLLECTIONS]);
  });

  it("invalidates the actor for update_actor, which names no entity_type", () => {
    expect(invalidationsFor(action("update_actor", { id: "a-1", gender: "female" }))).toEqual([
      ["entity", "actor", "a-1"],
      ...COLLECTIONS,
    ]);
  });

  it("invalidates each changed record and every collection for a bulk record write", () => {
    expect(
      invalidationsFor(
        action("bulk_update_records", { record_ids: ["rec-1", "rec-2"], mode: "add", tags: ["x"] })
      )
    ).toEqual([["record", "rec-1"], ["record", "rec-2"], ...COLLECTIONS, STATS]);
  });

  it("skips bulk record ids that are not non-empty strings", () => {
    expect(
      invalidationsFor(action("bulk_update_records", { record_ids: ["rec-1", 7, ""] }))
    ).toEqual([["record", "rec-1"], ...COLLECTIONS, STATS]);
    expect(invalidationsFor(action("bulk_update_records", { record_ids: "rec-1" }))).toEqual([
      ...COLLECTIONS,
      STATS,
    ]);
  });

  it("invalidates every record page when an entity is unassociated", () => {
    // halo-mcp `unassociate_entity` takes `entity_type` and `id`, and strips the
    // entity from every record that held it, so any open record page is stale.
    expect(
      invalidationsFor(action("unassociate_entity", { entity_type: "actor", id: "a-1" }))
    ).toEqual([["entity", "actor", "a-1"], ...COLLECTIONS, ["record"]]);
  });

  it("invalidates the deleted item under halo-mcp's singular type, and the stats", () => {
    expect(invalidationsFor(action("delete_item", { entity_type: "tag", id: "t-1" }))).toEqual([
      ["entity", "tag", "t-1"],
      ...COLLECTIONS,
      STATS,
    ]);
  });

  it("reads a record-typed entity write as a record", () => {
    expect(invalidationsFor(action("delete_item", { entity_type: "record", id: "rec-1" }))).toEqual(
      [["record", "rec-1"], ...COLLECTIONS, STATS]
    );
  });

  it("invalidates the collections and the stats for a create, which names no id", () => {
    expect(invalidationsFor(action("create_record", { name: "Foo" }))).toEqual([
      ...COLLECTIONS,
      STATS,
    ]);
    expect(
      invalidationsFor(action("create_entity", { entity_type: "tag", name: "Noir" }))
    ).toEqual([...COLLECTIONS, STATS]);
  });

  it("leaves the stats alone for a write that moves no count", () => {
    expect(invalidationsFor(action("update_actor", { id: 7 }))).toEqual(COLLECTIONS);
  });

  it("invalidates the liked or watched record and the stats for a record interaction", () => {
    expect(
      invalidationsFor(
        action("record_interaction", { entity_type: "record", interaction: "watch", id: "rec-1" })
      )
    ).toEqual([["record", "rec-1"], STATS]);
  });

  it("invalidates the clicked entity and the stats for an entity click", () => {
    expect(
      invalidationsFor(
        action("record_interaction", { entity_type: "actor", interaction: "click", id: "a-1" })
      )
    ).toEqual([["entity", "actor", "a-1"], STATS]);
  });

  it("invalidates nothing for manage_user, since no page shows an account", () => {
    expect(
      invalidationsFor(
        action("manage_user", { action: "set_groups", id: "sub-1", groups: ["admin"] })
      )
    ).toEqual([]);
    expect(
      invalidationsFor(action("manage_user", { action: "update", id: "sub-1", name: "Kim" }))
    ).toEqual([]);
  });

  it("has an entry for every halo-mcp write tool, and nothing else", () => {
    expect([...WRITE_TOOLS.keys()].sort()).toEqual(HALO_MCP_WRITE_TOOLS);
  });
});

function writeTurn(id: string, patch: Partial<ChatTurn> = {}): ChatTurn {
  return {
    id,
    question: "rename this record to Foo",
    answer: "Renamed.",
    action: action("update_record", { id: "rec-1", name: "Foo" }),
    ...patch,
  } as ChatTurn;
}

describe("ChatWriteTracker", () => {
  let client: QueryClient;
  let invalidate: ReturnType<typeof vi.spyOn>;

  function draw() {
    render(
      <QueryClientProvider client={client}>
        <ChatWriteTracker />
      </QueryClientProvider>
    );
  }

  /** `turns` is a new array on every store update, so the effect re-runs. */
  function setTurns(next: ChatTurn[]) {
    turns.length = 0;
    turns.push(...next);
    act(() => {
      redraw?.();
    });
  }

  function invalidatedKeys() {
    return invalidate.mock.calls.map(([arg]) => (arg as { queryKey: unknown }).queryKey);
  }

  beforeEach(() => {
    turns.length = 0;
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    invalidate = vi.spyOn(client, "invalidateQueries").mockImplementation(async () => {});
  });

  it("invalidates the turn's keys once the turn it watched settles", () => {
    draw();
    setTurns([writeTurn("turn-1", { pending: true, answer: undefined, action: undefined })]);
    expect(invalidate).not.toHaveBeenCalled();

    setTurns([writeTurn("turn-1")]);

    expect(invalidatedKeys()).toEqual([["record", "rec-1"], ...COLLECTIONS, STATS]);
  });

  it("does not invalidate again for the same turn", () => {
    draw();
    setTurns([writeTurn("turn-1", { pending: true, answer: undefined, action: undefined })]);
    setTurns([writeTurn("turn-1")]);
    const afterSettling = invalidate.mock.calls.length;

    setTurns([writeTurn("turn-1")]);

    expect(invalidate.mock.calls.length).toBe(afterSettling);
  });

  it("invalidates nothing for a transcript restored after mount", () => {
    // `ChatProvider` starts `turns` at `[]` and hydrates `sessionStorage`
    // asynchronously, so a reload delivers settled turns through the same
    // `setTurns` a live answer uses. Nothing here ran, so nothing refetches.
    draw();

    setTurns([writeTurn("turn-1"), writeTurn("turn-2")]);

    expect(invalidate).not.toHaveBeenCalled();
  });

  it("invalidates nothing for a transcript already present at mount", () => {
    turns.push(writeTurn("turn-1"));
    draw();

    expect(invalidate).not.toHaveBeenCalled();
  });

  it("invalidates nothing when the turn it watched fails", () => {
    draw();
    setTurns([writeTurn("turn-1", { pending: true, answer: undefined, action: undefined })]);

    setTurns([writeTurn("turn-1", { error: "unreachable", action: undefined })]);

    expect(invalidate).not.toHaveBeenCalled();
  });

  it("invalidates nothing for a read turn it watched", () => {
    draw();
    setTurns([writeTurn("turn-1", { pending: true, answer: undefined, action: undefined })]);

    setTurns([writeTurn("turn-1", { action: action("get_record", { id: "rec-1" }) })]);

    expect(invalidate).not.toHaveBeenCalled();
  });
});
