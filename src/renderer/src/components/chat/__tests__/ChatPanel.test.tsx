import { afterEach, describe, expect, it, vi, beforeEach } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import {
  ChatProvider,
  formatUsageSummary,
  type ChatSend,
  type ChatStatus,
  type Greeting,
  type ModelInfo,
  type TurnUsage,
} from "@swaff-y/thunder-core";
import ChatPanel from "../ChatPanel";
import {
  answer,
  chartAction,
  deferredAnswer,
  listAction,
  singleAction,
  TOM_HARDY_IMAGES,
  unknownKindAction,
  webImagesAction,
} from "./fixtures";

const reauthenticate = vi.fn(async () => ({ token: "t", apiKey: "k" }));

vi.mock("../../../api/auth", () => ({
  reauthenticate: () => reauthenticate(),
}));

// The cards fetch their pictures by id; this panel's tests are about the
// transcript, not about what Halo returns for an image slot.
vi.mock("../useActionImages", () => ({
  useActionImages: () => ({ slides: [], isLoading: false, isError: false }),
}));

const cancelRequest = vi.fn();

function renderPanel(send: ChatSend) {
  return render(
    <MemoryRouter>
      <ChatProvider send={send} cancelRequest={cancelRequest}>
        <ChatPanel />
      </ChatProvider>
    </MemoryRouter>
  );
}

function composer(): HTMLTextAreaElement {
  return screen.getByLabelText("Ask the catalogue");
}

/** The card draws lists of its own, so the transcript is taken by class. */
function transcript(): HTMLElement {
  return document.querySelector(".chat-transcript") as HTMLElement;
}

function saidLines(): string[] {
  return [...document.querySelectorAll(".chat-said")].map((said) => said.textContent ?? "");
}

/** Asks and waits for the turn to settle, which is when the composer comes back. */
async function askQuestion(
  user: ReturnType<typeof userEvent.setup>,
  question: string
): Promise<void> {
  await user.click(composer());
  await user.keyboard(question);
  await user.keyboard("{Enter}");
  await waitFor(() => expect(composer()).toBeEnabled());
}

describe("ChatPanel", () => {
  beforeEach(() => {
    sessionStorage.clear();
    reauthenticate.mockClear();
    cancelRequest.mockClear();
  });

  it("shows the header, an empty transcript and the composer with no conversation", () => {
    renderPanel(vi.fn(async () => answer("unused")));

    expect(composer()).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Clear" })).toBeInTheDocument();
    expect(screen.getByRole("list")).toBeEmptyDOMElement();
  });

  it("fills the transcript once a turn exists", async () => {
    const user = userEvent.setup();
    renderPanel(vi.fn(async () => answer("Nick Cage")));

    await user.type(composer(), "who is popular?");
    await user.click(screen.getByRole("button", { name: "Ask" }));

    expect(await within(screen.getByRole("list")).findByText("Nick Cage")).toBeInTheDocument();
  });

  it("renders an answer's markdown list and table", async () => {
    const user = userEvent.setup();
    renderPanel(
      vi.fn(async () =>
        answer(
          [
            "Top actors:",
            "",
            "- Nick Cage",
            "- Tom Hardy",
            "",
            "| Actor | Films |",
            "| --- | --- |",
            "| Nick Cage | 12 |",
          ].join("\n")
        )
      )
    );

    await askQuestion(user, "who is popular?");

    const reply = within(transcript());
    // The transcript is a list of turns, so the answer's items are taken by text.
    expect(reply.getAllByText(/^(Nick Cage|Tom Hardy)$/, { selector: "li" })).toHaveLength(2);
    const table = reply.getByRole("table");
    expect(within(table).getByRole("columnheader", { name: "Films" })).toBeInTheDocument();
    expect(within(table).getByRole("cell", { name: "12" })).toBeInTheDocument();
  });

  it("does not send an empty or whitespace-only question", async () => {
    const user = userEvent.setup();
    const send = vi.fn(async () => answer("unused"));
    renderPanel(send);

    await user.click(composer());
    await user.keyboard("{Enter}");
    await user.type(composer(), "   ");
    await user.keyboard("{Enter}");

    expect(send).not.toHaveBeenCalled();
  });

  it("disables the composer while a turn is pending and re-enables it once resolved", async () => {
    const user = userEvent.setup();
    const pending = deferredAnswer();
    renderPanel(vi.fn(() => pending.promise));

    await user.type(composer(), "who is popular?");
    await user.click(screen.getByRole("button", { name: "Ask" }));

    expect(composer()).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Ask" })).not.toBeInTheDocument();

    pending.resolve(answer("Nick Cage"));

    await waitFor(() => expect(composer()).toBeEnabled());
    expect(screen.getByRole("button", { name: "Ask" })).toBeInTheDocument();
  });

  it("keeps the question and offers a Retry that re-sends after an unauthorized failure", async () => {
    const user = userEvent.setup();
    const send = vi.fn<ChatSend>(async () => ({
      ok: false,
      error: "unauthorized",
      message: "expired",
    }));
    renderPanel(send);

    await user.type(composer(), "who is popular?");
    await user.click(screen.getByRole("button", { name: "Ask" }));

    expect(await screen.findByText("Your session expired.")).toBeInTheDocument();
    expect(screen.getByText("who is popular?")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Retry" }));

    await waitFor(() => expect(send).toHaveBeenCalledTimes(2));
    expect(reauthenticate).toHaveBeenCalledTimes(1);
    expect(reauthenticate.mock.invocationCallOrder[0]).toBeLessThan(
      send.mock.invocationCallOrder[1]
    );
    expect(send.mock.calls[1][0]).toBe("who is popular?");
    // Retried in place — the transcript keeps one entry per question.
    expect(screen.getAllByText("who is popular?")).toHaveLength(1);
  });

  it("replaces the card when a second question lands, leaving the earlier turn as text", async () => {
    const user = userEvent.setup();
    const send = vi
      .fn<ChatSend>()
      .mockResolvedValueOnce(
        answer(
          "Mara Vale is the only one.",
          listAction("list_entities", { entity_type: "actor", filter: "mar" }, {
            items: [{ id: "a-2", name: "Mara Vale", clicks: 88 }],
            next_cursor: null,
          })
        )
      )
      .mockResolvedValueOnce(
        answer(
          "One record matches.",
          listAction("search_records", { filter: "nig" }, {
            items: [{ id: "rec-1", name: "Nightjar Sessions", actors: [], views: 12 }],
            next_cursor: null,
          })
        )
      );
    renderPanel(send);

    await user.type(composer(), "actors starting with mar");
    await user.click(screen.getByRole("button", { name: "Ask" }));
    expect(await screen.findByText("Mara Vale")).toBeInTheDocument();

    await user.type(composer(), "records starting with nig");
    await user.click(screen.getByRole("button", { name: "Ask" }));

    expect(await screen.findByText("Nightjar Sessions")).toBeInTheDocument();
    expect(screen.queryByText("Mara Vale")).not.toBeInTheDocument();
    expect(screen.getByText("Mara Vale is the only one.")).toBeInTheDocument();
  });

  it("draws the web images card rather than falling through to nothing", async () => {
    const user = userEvent.setup();
    const send = vi
      .fn<ChatSend>()
      .mockResolvedValue(answer("Here are five.", webImagesAction("gifs of Tom Hardy")));
    renderPanel(send);

    await user.type(composer(), "find me some gifs of Tom Hardy");
    await user.click(screen.getByRole("button", { name: "Ask" }));

    expect(await screen.findByRole("heading", { name: "Images from the web" })).toBeInTheDocument();
    expect(screen.getAllByRole("img")).toHaveLength(TOM_HARDY_IMAGES.length);
  });

  describe("desktop wiring of the shared cards", () => {
    const openExternal = vi.fn();
    const openInHaloBrowser = vi.fn();
    const original = window.thunder;

    beforeEach(() => {
      openExternal.mockClear();
      openInHaloBrowser.mockClear();
      (window as unknown as { thunder: unknown }).thunder = {
        shell: { openExternal, openInHaloBrowser },
      };
    });

    afterEach(() => {
      (window as unknown as { thunder: unknown }).thunder = original;
    });

    it("opens a link in an answer through the desktop shell", async () => {
      const user = userEvent.setup();
      renderPanel(vi.fn(async () => answer("Read [the docs](https://example.com/docs).")));

      await askQuestion(user, "where are the docs?");
      await user.click(await screen.findByRole("link", { name: "the docs" }));

      expect(openExternal).toHaveBeenCalledWith("https://example.com/docs");
    });

    it("shows the shared copy and no way out when the catalogue has no model access", async () => {
      const user = userEvent.setup();
      renderPanel(
        vi.fn<ChatSend>(async () => ({
          ok: false,
          error: "bedrock_access_denied",
          message: "denied",
        }))
      );

      await askQuestion(user, "who is popular?");

      expect(await screen.findByText("Chat isn't enabled for this catalogue yet.")).toBeVisible();
      expect(within(transcript()).queryByRole("button")).not.toBeInTheDocument();
    });

    it("draws a chart turn as the shared chart table", async () => {
      const user = userEvent.setup();
      renderPanel(
        vi.fn(async () =>
          answer(
            "Here they are.",
            chartAction("get_top_entities", "Clicks by movie", "Clicks", [
              { name: "Tester", value: 1240 },
              { name: "Halo Movie", value: 3 },
            ])
          )
        )
      );

      await askQuestion(user, "chart the top movies");

      const table = await screen.findByRole("table");
      expect(within(table).getAllByRole("rowheader").map((cell) => cell.textContent)).toEqual([
        "Tester",
        "Halo Movie",
      ]);
      expect(within(table).getByRole("cell", { name: "1,240" })).toBeInTheDocument();
    });

    it("captions a records ranking with the metric Halo ranked by, not the model's label", async () => {
      const user = userEvent.setup();
      const bars = [
        { name: "Tester", value: 1240 },
        { name: "Halo Movie", value: 3 },
      ];
      renderPanel(
        vi.fn(async () =>
          answer(
            "Here they are.",
            chartAction("get_top_entities", "Most popular records", "Clicks", bars, {
              event_type: "view",
              // Halo's metric wins only when every bar is an item of this ranking.
              items: bars.map(({ name, value }) => ({ name, count: value })),
            })
          )
        )
      );

      await askQuestion(user, "chart the most popular records");

      expect(await screen.findByText(/^Views ·/)).toBeVisible();
      expect(screen.queryByText(/Clicks/)).not.toBeInTheDocument();
    });

    it("opens a web image through the Halo browser", async () => {
      const user = userEvent.setup();
      renderPanel(vi.fn(async () => answer("Here are five.", webImagesAction("gifs of Tom Hardy"))));

      await askQuestion(user, "find me some gifs of Tom Hardy");
      const [first] = await screen.findAllByRole("img");
      await user.click(first);

      expect(openInHaloBrowser).toHaveBeenCalledWith(TOM_HARDY_IMAGES[0].image_url);
    });
  });

  it("takes a record card back to the list it came out of", async () => {
    const user = userEvent.setup();
    const send = vi
      .fn<ChatSend>()
      .mockResolvedValueOnce(
        answer(
          "One record matches.",
          listAction("search_records", { filter: "nig" }, {
            items: [{ id: "rec-1", name: "Nightjar Sessions", actors: [], views: 12 }],
            next_cursor: null,
          })
        )
      )
      .mockResolvedValueOnce(
        answer(
          "Here it is.",
          singleAction("get_record", { id: "rec-1" }, {
            id: "rec-1",
            name: "Nightjar Sessions",
            views: 12,
            actors: [],
          })
        )
      );
    renderPanel(send);

    await user.type(composer(), "records starting with nig");
    await user.click(screen.getByRole("button", { name: "Ask" }));
    expect(await screen.findByText("Records starting with 'nig'")).toBeInTheDocument();

    await user.type(composer(), "show me the first one");
    await user.click(screen.getByRole("button", { name: "Ask" }));
    expect(await screen.findByRole("region", { name: "Nightjar Sessions" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Back to list" }));

    expect(screen.getByText("Records starting with 'nig'")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Nightjar Sessions" })).not.toBeInTheDocument();
  });

  it("offers no way back when the action before the record was not a list", async () => {
    const user = userEvent.setup();
    const send = vi.fn<ChatSend>().mockResolvedValue(
      answer(
        "Here it is.",
        singleAction("get_record", { id: "rec-1" }, {
          id: "rec-1",
          name: "Nightjar Sessions",
          views: 12,
          actors: [],
        })
      )
    );
    renderPanel(send);

    await user.type(composer(), "show me rec-1");
    await user.click(screen.getByRole("button", { name: "Ask" }));

    expect(await screen.findByRole("region", { name: "Nightjar Sessions" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Back to list" })).not.toBeInTheDocument();
  });

  /**
   * TD-078: `Action::NONE` is a real action object, so "the latest turn with
   * an action" and "the latest turn with a card" are different turns the
   * moment an answer needs no tool — and the first answer was erasing the
   * card the transcript was already showing.
   */
  describe("a turn that draws no card", () => {
    function actorsList() {
      return listAction("list_entities", { entity_type: "actor", filter: "mar" }, {
        items: [{ id: "a-2", name: "Mara Vale", clicks: 88 }],
        next_cursor: null,
      });
    }

    it("leaves the web images grid on the turn that fetched it", async () => {
      const user = userEvent.setup();
      const send = vi
        .fn<ChatSend>()
        .mockResolvedValueOnce(answer("Here are five.", webImagesAction("gifs of Tom Hardy")))
        .mockResolvedValueOnce(answer("The same five as before."));
      renderPanel(send);

      await askQuestion(user, "find me some gifs of Tom Hardy");
      expect(await screen.findByRole("heading", { name: "Images from the web" })).toBeVisible();

      await askQuestion(user, "show me those again");

      expect(screen.getByRole("heading", { name: "Images from the web" })).toBeVisible();
      expect(screen.getAllByRole("img")).toHaveLength(TOM_HARDY_IMAGES.length);
      // Scoped to the transcript: the live region repeats the newest answer.
      expect(within(transcript()).getByText("The same five as before.")).toBeInTheDocument();
    });

    it("still moves the card on when the newer turn draws one of its own", async () => {
      const user = userEvent.setup();
      const send = vi
        .fn<ChatSend>()
        .mockResolvedValueOnce(answer("Here are five.", webImagesAction("gifs of Tom Hardy")))
        .mockResolvedValueOnce(
          answer("And five more.", webImagesAction("more gifs", TOM_HARDY_IMAGES, "Newer images"))
        );
      renderPanel(send);

      await askQuestion(user, "find me some gifs of Tom Hardy");
      await askQuestion(user, "more please");

      expect(await screen.findByRole("heading", { name: "Newer images" })).toBeVisible();
      expect(
        screen.queryByRole("heading", { name: "Images from the web" })
      ).not.toBeInTheDocument();
    });

    it("leaves a list card alone", async () => {
      const user = userEvent.setup();
      const send = vi
        .fn<ChatSend>()
        .mockResolvedValueOnce(answer("Mara Vale is the only one.", actorsList()))
        .mockResolvedValueOnce(answer("Four, as I said."));
      renderPanel(send);

      await askQuestion(user, "actors starting with mar");
      expect(await screen.findByText("Mara Vale")).toBeInTheDocument();

      await askQuestion(user, "what did you just say?");

      expect(screen.getByText("Mara Vale")).toBeInTheDocument();
    });

    it("does not cost a record card its way back to the list", async () => {
      const user = userEvent.setup();
      const send = vi
        .fn<ChatSend>()
        .mockResolvedValueOnce(
          answer(
            "One record matches.",
            listAction("search_records", { filter: "nig" }, {
              items: [{ id: "rec-1", name: "Nightjar Sessions", actors: [], views: 12 }],
              next_cursor: null,
            })
          )
        )
        .mockResolvedValueOnce(answer("Twelve views."))
        .mockResolvedValueOnce(
          answer(
            "Here it is.",
            singleAction("get_record", { id: "rec-1" }, {
              id: "rec-1",
              name: "Nightjar Sessions",
              views: 12,
              actors: [],
            })
          )
        );
      renderPanel(send);

      await askQuestion(user, "records starting with nig");
      expect(await screen.findByText("Records starting with 'nig'")).toBeInTheDocument();

      await askQuestion(user, "how many views did that get?");
      await askQuestion(user, "open it");
      expect(await screen.findByRole("region", { name: "Nightjar Sessions" })).toBeInTheDocument();

      await user.click(screen.getByRole("button", { name: "Back to list" }));

      expect(screen.getByText("Records starting with 'nig'")).toBeInTheDocument();
      expect(screen.queryByRole("region", { name: "Nightjar Sessions" })).not.toBeInTheDocument();
    });

    it("does not let a kind it has no branch for evict the card above it", async () => {
      const user = userEvent.setup();
      const send = vi
        .fn<ChatSend>()
        .mockResolvedValueOnce(answer("Mara Vale is the only one.", actorsList()))
        .mockResolvedValueOnce(answer("A shape from a newer server.", unknownKindAction()));
      renderPanel(send);

      await askQuestion(user, "actors starting with mar");
      expect(await screen.findByText("Mara Vale")).toBeInTheDocument();

      await askQuestion(user, "and their timeline?");

      expect(screen.getByText("Mara Vale")).toBeInTheDocument();
      expect(
        screen.queryByText("A kind this build has never heard of")
      ).not.toBeInTheDocument();
    });
  });

  it("cancels the in-flight request and re-enables the composer when Stop is clicked", async () => {
    const user = userEvent.setup();
    const pending = deferredAnswer();
    renderPanel(vi.fn(() => pending.promise));

    await user.type(composer(), "who is popular?");
    await user.click(screen.getByRole("button", { name: "Ask" }));
    await user.click(screen.getByRole("button", { name: "Stop" }));

    expect(cancelRequest).toHaveBeenCalledTimes(1);
    expect(composer()).toBeEnabled();
    expect(screen.getByText("Stopped.")).toBeInTheDocument();
  });
});

/**
 * TD-072: the words are `formatUsageSummary`'s. These tests assert on what
 * the package renders, never on a string rebuilt here — a local copy of the
 * `~`, the "USD" or the decimals is the failure the ticket is guarding.
 */
describe("ChatPanel usage summary", () => {
  const MODEL: ModelInfo = {
    id: "deepseek.v3.2",
    input_price_per_mtok: 0.28,
    output_price_per_mtok: 0.42,
    currency: "USD",
  };

  const USAGE: TurnUsage = {
    model: MODEL.id,
    rounds: 1,
    input_tokens: 1200,
    output_tokens: 300,
    cache_read_input_tokens: 0,
    cache_write_input_tokens: 0,
    cost_usd: 0.004,
    conversation: { turns: 1, input_tokens: 1200, output_tokens: 300, cost_usd: 0.041 },
  };

  function line(): HTMLElement | null {
    return document.querySelector(".chat-usage");
  }

  async function askOnce(user: ReturnType<typeof userEvent.setup>): Promise<void> {
    await user.type(composer(), "what is popular?");
    await user.click(screen.getByRole("button", { name: "Ask" }));
    expect(
      await within(screen.getByRole("list")).findByText("Nick Cage")
    ).toBeInTheDocument();
  }

  const reportingSend: ChatSend = async (_question, _history, _onStatus, lifecycle) => {
    lifecycle?.onUsage?.(USAGE);
    return answer("Nick Cage");
  };

  beforeEach(() => {
    sessionStorage.clear();
  });

  it("says nothing before a turn has run", () => {
    renderPanel(vi.fn(async () => answer("unused")));

    expect(line()).toBeEmptyDOMElement();
    expect(screen.queryByText(/\$/)).not.toBeInTheDocument();
  });

  it("renders the package's own summary once a turn reports", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <ChatProvider
          send={reportingSend}
          cancelRequest={cancelRequest}
          loadCapabilities={async () => ({ chat_enabled: true, tools: [], model: MODEL })}
        >
          <ChatPanel />
        </ChatProvider>
      </MemoryRouter>
    );

    await askOnce(user);

    const expected = formatUsageSummary(USAGE.conversation, MODEL);
    expect(expected).not.toBeNull();
    await waitFor(() => expect(line()).toHaveTextContent(String(expected)));
  });

  it("forgets what the last conversation cost when the chat is cleared", async () => {
    const user = userEvent.setup();
    renderPanel(reportingSend);

    await askOnce(user);
    await waitFor(() => expect(line()).not.toBeEmptyDOMElement());

    await user.click(screen.getByRole("button", { name: "Clear" }));

    await waitFor(() => expect(line()).toBeEmptyDOMElement());
  });
});


/**
 * TD-074: the composer is a textarea, so none of Enter, the arrow keys or a
 * surviving draft come free from the browser — each is asserted here.
 */
describe("ChatPanel composer", () => {
  const DRAFT_STORAGE_KEY = "thunder_chat_draft";

  beforeEach(() => {
    sessionStorage.clear();
  });

  it("keeps the drawer's own height: a one-row textarea, not a growing input", () => {
    renderPanel(vi.fn(async () => answer("unused")));

    expect(composer().tagName).toBe("TEXTAREA");
    expect(composer()).toHaveAttribute("rows", "1");
  });

  it("makes a new line on Shift+Enter and sends the whole question on Enter", async () => {
    const user = userEvent.setup();
    const send = vi.fn<ChatSend>(async () => answer("Nick Cage"));
    renderPanel(send);

    await user.click(composer());
    await user.keyboard("who is popular?");
    await user.keyboard("{Shift>}{Enter}{/Shift}");
    await user.keyboard("in 1999");

    expect(composer()).toHaveValue("who is popular?\nin 1999");
    expect(send).not.toHaveBeenCalled();

    await user.keyboard("{Enter}");

    await waitFor(() => expect(send).toHaveBeenCalledTimes(1));
    expect(send.mock.calls[0][0]).toBe("who is popular?\nin 1999");
  });

  it("keeps the line breaks of a sent question in the transcript", async () => {
    const user = userEvent.setup();
    renderPanel(vi.fn(async () => answer("Nick Cage")));

    await user.click(composer());
    await user.keyboard("who is popular?");
    await user.keyboard("{Shift>}{Enter}{/Shift}");
    await user.keyboard("in 1999{Enter}");

    await waitFor(() => expect(saidLines()).toContain("who is popular?\nin 1999"));
  });

  it("walks back through the questions on Up and stops at the oldest", async () => {
    const user = userEvent.setup();
    renderPanel(vi.fn(async () => answer("Nick Cage")));

    await askQuestion(user, "first");
    await askQuestion(user, "second");
    await askQuestion(user, "third");

    await user.click(composer());
    await user.keyboard("{ArrowUp}");
    expect(composer()).toHaveValue("third");
    await user.keyboard("{ArrowUp}");
    expect(composer()).toHaveValue("second");
    await user.keyboard("{ArrowUp}");
    expect(composer()).toHaveValue("first");
    await user.keyboard("{ArrowUp}");
    expect(composer()).toHaveValue("first");
  });

  it("walks forward on Down and ends on what was typed before the first Up", async () => {
    const user = userEvent.setup();
    renderPanel(vi.fn(async () => answer("Nick Cage")));

    await askQuestion(user, "first");
    await askQuestion(user, "second");

    await user.click(composer());
    await user.keyboard("half typed");
    await user.keyboard("{ArrowUp}{ArrowUp}");
    expect(composer()).toHaveValue("first");

    await user.keyboard("{ArrowDown}");
    expect(composer()).toHaveValue("second");
    await user.keyboard("{ArrowDown}");
    expect(composer()).toHaveValue("half typed");
    expect(composer().selectionStart).toBe("half typed".length);
  });

  it("starts the next recall from the newest question once the recalled one is edited", async () => {
    const user = userEvent.setup();
    renderPanel(vi.fn(async () => answer("Nick Cage")));

    await askQuestion(user, "first");
    await askQuestion(user, "second");

    await user.click(composer());
    await user.keyboard("{ArrowUp}{ArrowUp}");
    expect(composer()).toHaveValue("first");

    await user.keyboard("!");
    expect(composer()).toHaveValue("first!");

    await user.keyboard("{ArrowUp}");
    expect(composer()).toHaveValue("second");
  });

  it("leaves the caret alone when Up is pressed below the first line", async () => {
    const user = userEvent.setup();
    renderPanel(vi.fn(async () => answer("Nick Cage")));

    await askQuestion(user, "first");

    await user.click(composer());
    await user.keyboard("top");
    await user.keyboard("{Shift>}{Enter}{/Shift}");
    await user.keyboard("bottom");
    await user.keyboard("{ArrowUp}");

    expect(composer()).toHaveValue("top\nbottom");
  });

  it.each([
    ["while composing", { isComposing: true }],
    ["when composition ends before the key press", { keyCode: 229 }],
  ])("keeps the draft on the Enter that confirms characters %s", async (_when, composing) => {
    const user = userEvent.setup();
    const send = vi.fn<ChatSend>(async () => answer("Nick Cage"));
    renderPanel(send);

    await user.type(composer(), "人気の俳優は");
    fireEvent.keyDown(composer(), { key: "Enter", ...composing });

    expect(send).not.toHaveBeenCalled();
    expect(composer()).toHaveValue("人気の俳優は");

    await user.keyboard("{Enter}");

    await waitFor(() => expect(send).toHaveBeenCalledTimes(1));
    expect(send.mock.calls[0][0]).toBe("人気の俳優は");
  });

  it("leaves the draft alone on Up while composing", async () => {
    const user = userEvent.setup();
    renderPanel(vi.fn(async () => answer("Nick Cage")));

    await askQuestion(user, "first");
    await user.type(composer(), "にほん");
    fireEvent.keyDown(composer(), { key: "ArrowUp", isComposing: true });

    expect(composer()).toHaveValue("にほん");
  });

  it("leaves a recalled question alone on Down while composing", async () => {
    const user = userEvent.setup();
    renderPanel(vi.fn(async () => answer("Nick Cage")));

    await askQuestion(user, "first");
    await user.click(composer());
    await user.keyboard("half typed{ArrowUp}");
    expect(composer()).toHaveValue("first");
    fireEvent.keyDown(composer(), { key: "ArrowDown", isComposing: true });

    expect(composer()).toHaveValue("first");
  });

  it("gives a half-typed question back when the panel is mounted again", async () => {
    const user = userEvent.setup();
    const { unmount } = renderPanel(vi.fn(async () => answer("unused")));

    await user.type(composer(), "half typed");
    expect(sessionStorage.getItem(DRAFT_STORAGE_KEY)).toBe("half typed");

    unmount();
    renderPanel(vi.fn(async () => answer("unused")));

    expect(composer()).toHaveValue("half typed");
    expect(composer().selectionStart).toBe("half typed".length);
  });

  it("empties the composer as well as the transcript on Clear", async () => {
    const user = userEvent.setup();
    renderPanel(vi.fn(async () => answer("Nick Cage")));

    await askQuestion(user, "who is popular?");
    await user.type(composer(), "half typed");

    await user.click(screen.getByRole("button", { name: "Clear" }));

    expect(composer()).toHaveValue("");
    expect(sessionStorage.getItem(DRAFT_STORAGE_KEY)).toBe("");
    expect(screen.getByRole("list")).toBeEmptyDOMElement();
  });
});

/**
 * TD-131: the Record Update form from web's WT-020. It writes a draft and
 * never a question — the user reads the composed block and presses Ask.
 */
describe("ChatPanel record update", () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  function recordForm(): HTMLElement {
    return screen.getByRole("form", { name: "Record update" });
  }

  async function openForm(user: ReturnType<typeof userEvent.setup>): Promise<void> {
    await user.click(screen.getByRole("button", { name: "Record Update" }));
  }

  it("swaps the composer for the five fields, and Back to Chat swaps it back", async () => {
    const user = userEvent.setup();
    renderPanel(vi.fn(async () => answer("unused")));

    await openForm(user);

    expect(screen.queryByLabelText("Ask the catalogue")).not.toBeInTheDocument();
    const form = within(recordForm());
    for (const label of ["Record ID", "Name", "Male actors", "Female actors", "Tags"]) {
      expect(form.getByLabelText(label)).toBeInTheDocument();
    }
    expect(form.getByLabelText("Record ID")).toHaveFocus();

    await user.click(screen.getByRole("button", { name: "Back to Chat" }));

    expect(screen.queryByRole("form", { name: "Record update" })).not.toBeInTheDocument();
    expect(composer()).toHaveFocus();
  });

  it("writes the composed block into the draft on Submit and sends nothing", async () => {
    const user = userEvent.setup();
    const send = vi.fn(async () => answer("unused"));
    renderPanel(send);

    await openForm(user);
    const form = within(recordForm());
    await user.type(form.getByLabelText("Record ID"), "rec_1138");
    await user.type(form.getByLabelText("Male actors"), "Tom Skerritt{Enter}John Hurt");
    await user.click(form.getByRole("button", { name: "Submit" }));

    expect(composer()).toHaveValue("Update record:\nrec_1138\n\nadd male actors:\nTom Skerritt\nJohn Hurt");
    expect(composer()).toHaveFocus();
    expect(sessionStorage.getItem("thunder_chat_draft")).toBe(
      "Update record:\nrec_1138\n\nadd male actors:\nTom Skerritt\nJohn Hurt"
    );
    expect(send).not.toHaveBeenCalled();
  });

  it("gives the composer back with the caret after a half-typed question", async () => {
    const user = userEvent.setup();
    renderPanel(vi.fn(async () => answer("unused")));

    await user.type(composer(), "half typed");
    await openForm(user);
    await user.click(screen.getByRole("button", { name: "Back to Chat" }));

    expect(composer()).toHaveFocus();
    expect(composer().selectionStart).toBe("half typed".length);
  });

  it("lets the user edit a composed block that matches the draft already there", async () => {
    const user = userEvent.setup();
    renderPanel(vi.fn(async () => answer("unused")));

    for (let pass = 0; pass < 2; pass += 1) {
      await openForm(user);
      await user.type(within(recordForm()).getByLabelText("Name"), "Alien");
      await user.click(within(recordForm()).getByRole("button", { name: "Submit" }));
    }

    composer().setSelectionRange(0, 0);
    await user.keyboard("X");

    expect(composer()).toHaveValue("XName:\nAlien");
    expect(composer().selectionStart).toBe(1);
  });

  it("offers no Submit until a field carries a value", async () => {
    const user = userEvent.setup();
    renderPanel(vi.fn(async () => answer("unused")));

    await openForm(user);
    const submit = within(recordForm()).getByRole("button", { name: "Submit" });
    expect(submit).toBeDisabled();

    await user.type(within(recordForm()).getByLabelText("Tags"), "   ");
    expect(submit).toBeDisabled();

    await user.type(within(recordForm()).getByLabelText("Tags"), "sci-fi");
    expect(submit).toBeEnabled();
  });

  it("empties the form it just composed, and Back to Chat keeps one half filled", async () => {
    const user = userEvent.setup();
    renderPanel(vi.fn(async () => answer("unused")));

    await openForm(user);
    await user.type(within(recordForm()).getByLabelText("Name"), "Alien");
    await user.click(screen.getByRole("button", { name: "Back to Chat" }));
    await openForm(user);
    expect(within(recordForm()).getByLabelText("Name")).toHaveValue("Alien");

    await user.click(within(recordForm()).getByRole("button", { name: "Submit" }));
    await openForm(user);
    expect(within(recordForm()).getByLabelText("Name")).toHaveValue("");
  });

  it("resets the form on Clear and gives the composer back", async () => {
    const user = userEvent.setup();
    renderPanel(vi.fn(async () => answer("unused")));

    await openForm(user);
    await user.type(within(recordForm()).getByLabelText("Name"), "Alien");
    await user.click(screen.getByRole("button", { name: "Clear" }));

    expect(composer()).toBeInTheDocument();
    await openForm(user);
    expect(within(recordForm()).getByLabelText("Name")).toHaveValue("");
  });

  it("takes the Record Update pill away while the form is open and brings it back after", async () => {
    const user = userEvent.setup();
    renderPanel(vi.fn(async () => answer("unused")));

    await openForm(user);
    expect(screen.queryByRole("button", { name: "Record Update" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Back to Chat" }));
    expect(screen.getByRole("button", { name: "Record Update" })).toBeInTheDocument();
  });

  it("puts focus on the Record Update pill after Back while a turn is running", async () => {
    const user = userEvent.setup();
    const pending = deferredAnswer();
    renderPanel(vi.fn(() => pending.promise));

    await user.type(composer(), "who is popular?");
    await user.click(screen.getByRole("button", { name: "Ask" }));
    await openForm(user);
    await user.click(screen.getByRole("button", { name: "Back to Chat" }));

    expect(composer()).toBeDisabled();
    expect(screen.getByRole("button", { name: "Record Update" })).toHaveFocus();
  });

  it("puts focus on the Record Update pill after Submit while a turn is running", async () => {
    const user = userEvent.setup();
    const pending = deferredAnswer();
    renderPanel(vi.fn(() => pending.promise));

    await user.type(composer(), "who is popular?");
    await user.click(screen.getByRole("button", { name: "Ask" }));
    await openForm(user);
    await user.type(within(recordForm()).getByLabelText("Name"), "Alien");
    await user.click(within(recordForm()).getByRole("button", { name: "Submit" }));

    expect(composer()).toHaveValue("Name:\nAlien");
    expect(screen.getByRole("button", { name: "Record Update" })).toHaveFocus();
  });

  it("leaves the form by keyboard alone and lands in the composer", async () => {
    const user = userEvent.setup();
    renderPanel(vi.fn(async () => answer("unused")));

    await openForm(user);
    expect(within(recordForm()).getByLabelText("Record ID")).toHaveFocus();
    await user.tab({ shift: true });
    expect(screen.getByRole("button", { name: "Back to Chat" })).toHaveFocus();
    await user.keyboard("{Enter}");

    expect(composer()).toHaveFocus();
  });

  it("goes from the composer to a filled draft with the keyboard alone", async () => {
    const user = userEvent.setup();
    const send = vi.fn(async () => answer("unused"));
    renderPanel(send);

    composer().focus();
    await user.tab({ shift: true });
    expect(screen.getByRole("button", { name: "Record Update" })).toHaveFocus();
    await user.keyboard("{Enter}");

    await user.keyboard("rec_1");
    await user.tab();
    await user.keyboard("Alien");
    await user.tab();
    await user.tab();
    await user.tab();
    await user.keyboard("sci-fi");
    await user.tab();
    expect(within(recordForm()).getByRole("button", { name: "Submit" })).toHaveFocus();
    await user.keyboard("{Enter}");

    expect(composer()).toHaveFocus();
    expect(composer()).toHaveValue("Update record:\nrec_1\n\nName:\nAlien\n\nadd tags:\nsci-fi");
    expect(send).not.toHaveBeenCalled();
  });
});

describe("ChatPanel turn progress", () => {
  function statusLine(): HTMLElement {
    return screen.getByRole("status");
  }

  function toolRow(): HTMLElement | null {
    return document.querySelector(".chat-tool");
  }

  /** Holds the turn open so the panel can be driven through its statuses. */
  function pendingSend(): {
    send: ChatSend;
    report: (status: ChatStatus) => void;
    finish: () => void;
  } {
    const deferred = deferredAnswer();
    let onStatus!: (status: ChatStatus) => void;
    const send: ChatSend = async (_question, _history, report) => {
      onStatus = report;
      return deferred.promise;
    };
    return {
      send,
      report: (status) => {
        act(() => onStatus(status));
      },
      finish: () => {
        deferred.resolve(answer("Nick Cage"));
      },
    };
  }

  async function ask(user: ReturnType<typeof userEvent.setup>): Promise<void> {
    await user.type(composer(), "what is popular?");
    await user.click(screen.getByRole("button", { name: "Ask" }));
  }

  beforeEach(() => {
    sessionStorage.clear();
  });

  it("redraws the line as the rounds go by", async () => {
    const user = userEvent.setup();
    const turn = pendingSend();
    renderPanel(turn.send);
    await ask(user);

    turn.report({ state: "thinking", round: 1 });
    expect(toolRow()).toHaveTextContent("Step 1");
    expect(statusLine()).toHaveTextContent("Thinking… Step 1.");

    // `steps` is what has already run, so the in-flight tool is not in it yet.
    turn.report({ state: "calling-tool", tool: "get_film", round: 2, steps: ["list_films"] });
    expect(toolRow()).toHaveTextContent("Running catalogue query…");
    expect(toolRow()).toHaveTextContent("Step 2");
    expect(within(toolRow() as HTMLElement).getByRole("list")).toHaveTextContent("list_films");

    turn.report({
      state: "thinking",
      round: 6,
      steps: ["list_films", "get_film", "list_people"],
    });
    expect(toolRow()).toHaveTextContent("Step 6");
    expect(statusLine()).toHaveTextContent(
      "Thinking… Step 6. Run so far: list_films, get_film, list_people."
    );
  });

  it("renders a round-less turn the way it always did", async () => {
    const user = userEvent.setup();
    const turn = pendingSend();
    renderPanel(turn.send);
    await ask(user);

    turn.report({ state: "thinking" });
    expect(toolRow()).toBeNull();
    expect(statusLine()).toHaveTextContent("Thinking…");
    expect(statusLine()).not.toHaveTextContent("Step");

    turn.report({ state: "calling-tool", tool: "list_films" });
    expect(toolRow()).toHaveTextContent("Running catalogue query…");
    expect(toolRow()).toHaveTextContent("list_films");
    expect(toolRow()).not.toHaveTextContent("Step");
    expect(statusLine()).toHaveTextContent("Running catalogue query… list_films");
  });

  it("names the steps and never their arguments", async () => {
    const user = userEvent.setup();
    const turn = pendingSend();
    renderPanel(turn.send);
    await ask(user);

    turn.report({ state: "thinking", round: 3, steps: ["list_films", "get_film"] });

    const names = [...document.querySelectorAll(".chat-tool-name")].map(
      (name) => name.textContent
    );
    expect(names).toEqual(["list_films", "get_film"]);
  });

  it("clears a six-step progress once the turn settles", async () => {
    const user = userEvent.setup();
    const turn = pendingSend();
    renderPanel(turn.send);
    await ask(user);

    turn.report({
      state: "thinking",
      round: 6,
      steps: ["a", "b", "c", "d", "e", "f"],
    });
    expect(toolRow()).toHaveTextContent("Step 6");

    turn.finish();

    expect(await screen.findByRole("button", { name: "Ask" })).toBeInTheDocument();
    expect(toolRow()).toBeNull();
    expect(statusLine()).not.toHaveTextContent("Step");
  });
});

/**
 * TD-092: the greeting and its suggestions are the server's, so these tests
 * assert that what `GET /v1/capabilities` sent is what the panel draws and
 * what a press sends — never a string this repo supplies.
 */
describe("ChatPanel greeting", () => {
  const GREETING: Greeting = {
    text: "Ask me about the catalogue.",
    suggestions: ["What is popular this week?", "Who directed Mandy?"],
  };

  function renderWithGreeting(send: ChatSend, greeting?: Greeting) {
    return render(
      <MemoryRouter>
        <ChatProvider
          send={send}
          cancelRequest={cancelRequest}
          loadCapabilities={async () => ({ chat_enabled: true, tools: [], greeting })}
        >
          <ChatPanel />
        </ChatProvider>
      </MemoryRouter>
    );
  }

  beforeEach(() => {
    sessionStorage.clear();
    cancelRequest.mockClear();
  });

  it("opens an empty chat with the greeting text and its suggestions", async () => {
    renderWithGreeting(vi.fn(async () => answer("unused")), GREETING);

    expect(await screen.findByText(GREETING.text)).toBeInTheDocument();
    for (const suggestion of GREETING.suggestions) {
      expect(screen.getByRole("button", { name: suggestion })).toBeInTheDocument();
    }
  });

  it("starts a turn whose question is the suggestion, verbatim", async () => {
    const user = userEvent.setup();
    const send = vi.fn<ChatSend>(async () => answer("Mandy"));
    renderWithGreeting(send, GREETING);

    await user.click(await screen.findByRole("button", { name: "Who directed Mandy?" }));

    await waitFor(() => expect(send).toHaveBeenCalled());
    expect(send.mock.calls[0]?.[0]).toBe("Who directed Mandy?");
    expect(await within(transcript()).findByText("Mandy")).toBeInTheDocument();
  });

  it("drops the greeting once a turn exists and leaves the transcript alone", async () => {
    const user = userEvent.setup();
    renderWithGreeting(vi.fn(async () => answer("Mandy")), GREETING);

    await user.click(await screen.findByRole("button", { name: "Who directed Mandy?" }));

    await waitFor(() => expect(screen.queryByText(GREETING.text)).not.toBeInTheDocument());
    expect(within(transcript()).getByText("Mandy")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "What is popular this week?" })
    ).not.toBeInTheDocument();
  });

  it("says nothing when capabilities carry no greeting", async () => {
    renderWithGreeting(vi.fn(async () => answer("unused")));

    await waitFor(() => expect(composer()).toBeInTheDocument());
    expect(document.querySelector(".chat-greeting")).toBeNull();
    expect(transcript()).toBeEmptyDOMElement();
  });

  it("asks for capabilities once, so the greeting never changes under the user", async () => {
    const user = userEvent.setup();
    const loadCapabilities = vi.fn(async () => ({
      chat_enabled: true,
      tools: [],
      greeting: GREETING,
    }));
    render(
      <MemoryRouter>
        <ChatProvider
          send={vi.fn(async () => answer("Mandy"))}
          cancelRequest={cancelRequest}
          loadCapabilities={loadCapabilities}
        >
          <ChatPanel />
        </ChatProvider>
      </MemoryRouter>
    );

    await user.click(await screen.findByRole("button", { name: "Who directed Mandy?" }));
    expect(await within(transcript()).findByText("Mandy")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Clear" }));

    expect(await screen.findByText(GREETING.text)).toBeInTheDocument();
    expect(loadCapabilities).toHaveBeenCalledTimes(1);
  });
});
