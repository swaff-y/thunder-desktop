import { afterEach, describe, expect, it, vi, beforeEach } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent, { type UserEvent } from "@testing-library/user-event";
import { useState, type ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";
import {
  ChatProvider,
  type Capabilities,
  type ChatAskResult,
  type ChatErrorKind,
  type ChatSend,
} from "@swaff-y/thunder-core";
import { reauthenticate } from "../../../api/auth";
import ChatDrawer from "../ChatDrawer";
import { AuthProvider, useAuth } from "../../../hooks/useAuth";
import { TabHistoryProvider } from "../../../hooks/useTabHistory";
import { answer, listAction } from "./fixtures";

vi.mock("../../../api/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../api/auth")>()),
  reauthenticate: vi.fn(async () => ({ token: "t", apiKey: "k" })),
}));

vi.mock("../useActionImages", () => ({
  useActionImages: () => ({ slides: [], isLoading: false, isError: false }),
}));

/** The drawer as the app wires it: a trigger that owns the open state. */
function DrawerHost({
  send,
  loadCapabilities,
  children,
}: {
  send: ChatSend;
  loadCapabilities?: () => Promise<Capabilities>;
  children?: ReactNode;
}): React.JSX.Element {
  const [open, setOpen] = useState(false);
  return (
    <MemoryRouter>
      <ChatProvider send={send} loadCapabilities={loadCapabilities} storage={sessionStorage}>
        <button type="button" onClick={() => setOpen(true)}>
          Ask catalogue
        </button>
        {children}
        <ChatDrawer open={open} onClose={() => setOpen(false)} />
      </ChatProvider>
    </MemoryRouter>
  );
}

function renderDrawer(send: ChatSend = vi.fn(async () => answer("unused")), children?: ReactNode) {
  return render(<DrawerHost send={send}>{children}</DrawerHost>);
}

function trigger(): HTMLElement {
  return screen.getByRole("button", { name: "Ask catalogue" });
}

function composer(): HTMLTextAreaElement {
  return screen.getByLabelText("Ask the catalogue");
}

function drawer(): HTMLElement {
  return screen.getByRole("dialog", { name: "Catalogue chat" });
}

function SignOutButton(): React.JSX.Element {
  const { logout } = useAuth();
  return (
    <button type="button" onClick={() => void logout()}>
      Sign out
    </button>
  );
}

/** Signing out through the app's own session, which clears the chat with it. */
function SignOutControl(): React.JSX.Element {
  return (
    <TabHistoryProvider>
      <AuthProvider>
        <SignOutButton />
      </AuthProvider>
    </TabHistoryProvider>
  );
}

/** The answer also lands in the panel's visually hidden live region. */
function transcript() {
  return within(screen.getByRole("list"));
}

function scrim(container: HTMLElement): Element {
  const element = container.querySelector(".chat-drawer-scrim");
  if (!element) throw new Error("no scrim rendered");
  return element;
}

describe("ChatDrawer", () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("stays closed until the trigger is clicked", async () => {
    const user = userEvent.setup();
    renderDrawer();

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await user.click(trigger());

    expect(drawer()).toHaveAttribute("aria-modal", "true");
  });

  // TD-146: the drawer's pills carry thunder-core's .action-button, which
  // owns their hover, focus ring and disabled state.
  it("draws its pill buttons as thunder-core action buttons", async () => {
    const user = userEvent.setup();
    renderDrawer();

    await user.click(trigger());

    for (const name of ["Widen", "Close", "Clear", "Record Update"]) {
      expect(screen.getByRole("button", { name })).toHaveClass("action-button");
    }
  });

  it("closes on the Close button", async () => {
    const user = userEvent.setup();
    renderDrawer();

    await user.click(trigger());
    await user.click(screen.getByRole("button", { name: "Close" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("closes on a scrim click", async () => {
    const user = userEvent.setup();
    const { container } = renderDrawer();

    await user.click(trigger());
    await user.click(scrim(container));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("closes on Escape", async () => {
    const user = userEvent.setup();
    renderDrawer();

    await user.click(trigger());
    await user.keyboard("{Escape}");

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("swaps the panel width between Widen and Narrow, and starts narrow again on reopen", async () => {
    const user = userEvent.setup();
    renderDrawer();

    await user.click(trigger());
    expect(drawer()).not.toHaveClass("chat-drawer--wide");

    await user.click(screen.getByRole("button", { name: "Widen" }));
    expect(drawer()).toHaveClass("chat-drawer--wide");

    await user.click(screen.getByRole("button", { name: "Narrow" }));
    expect(drawer()).not.toHaveClass("chat-drawer--wide");

    await user.click(screen.getByRole("button", { name: "Widen" }));
    await user.click(screen.getByRole("button", { name: "Close" }));
    await user.click(trigger());

    expect(drawer()).not.toHaveClass("chat-drawer--wide");
  });

  it("takes focus to the composer on open and back to the trigger on close", async () => {
    const user = userEvent.setup();
    renderDrawer(vi.fn(async () => answer("Nick Cage")));

    trigger().focus();
    await user.keyboard("{Enter}");

    expect(screen.getByLabelText("Ask the catalogue")).toHaveFocus();

    await user.keyboard("who is popular?{Enter}");
    expect(await transcript().findByText("Nick Cage")).toBeInTheDocument();

    await user.keyboard("{Escape}");

    expect(trigger()).toHaveFocus();
  });

  it("wraps Tab inside the dialog rather than letting it walk out", async () => {
    const user = userEvent.setup();
    renderDrawer();

    await user.click(trigger());
    const widen = screen.getByRole("button", { name: "Widen" });
    const composer = screen.getByLabelText("Ask the catalogue");

    // Composer last, Ask disabled: forward off the end lands on Widen again.
    composer.focus();
    await user.tab();
    expect(widen).toHaveFocus();

    await user.tab({ shift: true });
    expect(composer).toHaveFocus();
  });

  // TD-074: the panel restores the draft and puts the caret at the end of it
  // as it mounts, and the drawer focuses the composer straight after — the
  // half-typed question has to survive both.
  it("gives back the half-typed question, focused, when it is reopened", async () => {
    const user = userEvent.setup();
    renderDrawer();

    await user.click(trigger());
    await user.type(composer(), "who is pop");

    await user.click(screen.getByRole("button", { name: "Close" }));
    await user.click(trigger());

    expect(composer()).toHaveValue("who is pop");
    expect(composer()).toHaveFocus();
    expect(composer().selectionStart).toBe("who is pop".length);
  });

  it("has no half-typed question on reopening once it has been sent", async () => {
    const user = userEvent.setup();
    renderDrawer(vi.fn(async () => answer("Nick Cage")));

    await user.click(trigger());
    await user.type(composer(), "who is popular?{Enter}");
    expect(await transcript().findByText("Nick Cage")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Close" }));
    await user.click(trigger());

    expect(composer()).toHaveValue("");
  });

  it("has no half-typed question on reopening after the user signs out", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("thunder", undefined);
    renderDrawer(undefined, <SignOutControl />);

    await user.click(trigger());
    await user.type(composer(), "who is pop");
    await user.click(screen.getByRole("button", { name: "Close" }));
    await user.click(screen.getByRole("button", { name: "Sign out" }));
    await user.click(trigger());

    expect(composer()).toHaveValue("");
  });

  // TD-155: a running turn disables the composer, and a disabled field cannot
  // take the focus.
  it("keeps the keyboard in the dialog when it is opened during a running turn", async () => {
    const user = userEvent.setup();
    renderDrawer(vi.fn(() => new Promise<never>(() => {})));

    await user.click(trigger());
    await user.type(composer(), "who is popular?{Enter}");
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(trigger()).toHaveFocus();
    await user.click(trigger());

    const pill = screen.getByRole("button", { name: "Record Update" });
    expect(composer()).toBeDisabled();
    expect(pill).toHaveFocus();

    await user.tab({ shift: true });
    expect(screen.getByRole("button", { name: "Clear" })).toHaveFocus();

    await user.tab();
    expect(pill).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("button", { name: "Stop" })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("button", { name: "Widen" })).toHaveFocus();

    await user.keyboard("{Escape}");
    expect(trigger()).toHaveFocus();
  });

  it("keeps the conversation when it is reopened", async () => {
    const user = userEvent.setup();
    renderDrawer(vi.fn(async () => answer("Nick Cage")));

    await user.click(trigger());
    await user.type(screen.getByLabelText("Ask the catalogue"), "who is popular?{Enter}");
    expect(await transcript().findByText("Nick Cage")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Close" }));
    await user.click(trigger());

    expect(transcript().getByText("who is popular?")).toBeInTheDocument();
    expect(transcript().getByText("Nick Cage")).toBeInTheDocument();
  });
});

/**
 * TD-160: a turn disables or removes the control that started it, and the
 * focus has to stay in the dialog all the same.
 */
describe("ChatDrawer: the focus through a turn", () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  /**
   * Chromium takes the focus off a control soon after it is disabled; jsdom
   * leaves it there. Without this, a test would pass on a focus that the app
   * has already lost to the page body. jsdom ignores blur() on a disabled
   * control unless it has a tabindex.
   */
  function dropFocusFromDisabled(): void {
    const focused = document.activeElement;
    if (!(focused instanceof HTMLElement) || !focused.matches(":disabled")) return;
    focused.tabIndex = -1;
    focused.blur();
    focused.removeAttribute("tabindex");
  }

  function failure(error: ChatErrorKind): ChatAskResult {
    return { ok: false, error, message: "It failed." };
  }

  /** A `send` whose turns run until the test settles them. */
  function heldSend() {
    const settlers: ((result: ChatAskResult) => void)[] = [];
    const send = vi.fn<ChatSend>(() => new Promise((resolve) => settlers.push(resolve)));
    async function settle(result: ChatAskResult): Promise<void> {
      await act(async () => settlers.shift()?.(result));
      dropFocusFromDisabled();
    }
    return { send, settle };
  }

  async function openDrawer() {
    const user = userEvent.setup();
    const { send, settle } = heldSend();
    renderDrawer(send);
    await user.click(trigger());
    return { user, send, settle };
  }

  function button(name: string): HTMLElement {
    return screen.getByRole("button", { name });
  }

  async function sendByEnter(user: UserEvent): Promise<void> {
    await user.type(composer(), "who is popular?{Enter}");
    dropFocusFromDisabled();
  }

  async function sendByButton(user: UserEvent): Promise<void> {
    await user.type(composer(), "who is popular?");
    await user.click(button("Ask"));
    dropFocusFromDisabled();
  }

  const WAYS_TO_SEND = [
    { way: "Enter", ask: sendByEnter },
    { way: "the send button", ask: sendByButton },
  ];

  async function stopByKeyboard(user: UserEvent): Promise<void> {
    button("Stop").focus();
    await user.keyboard("{Enter}");
  }

  const WAYS_TO_STOP = [
    { way: "a click", stop: (user: UserEvent) => user.click(button("Stop")) },
    { way: "the keyboard", stop: stopByKeyboard },
  ];

  it.each(WAYS_TO_SEND)("keeps Tab in the dialog after sending with $way", async ({ ask }) => {
    const { user } = await openDrawer();

    await ask(user);

    expect(composer()).toBeDisabled();
    expect(drawer().contains(document.activeElement)).toBe(true);
    for (const shift of [false, true]) {
      for (let press = 0; press < 6; press += 1) {
        await user.tab({ shift });
        expect(drawer().contains(document.activeElement)).toBe(true);
      }
    }
  });

  describe.each(WAYS_TO_SEND)("when a turn sent with $way", ({ ask }) => {
    it.each([
      { outcome: "is answered", result: answer("Nick Cage") },
      { outcome: "fails", result: failure("unreachable") },
    ])("$outcome, gives the composer the focus back", async ({ result }) => {
      const { user, settle } = await openDrawer();
      await ask(user);

      await settle(result);

      expect(composer()).toHaveFocus();
    });

    it.each(WAYS_TO_STOP)("is stopped by $way, gives the composer the focus back", async ({ stop }) => {
      const { user } = await openDrawer();
      await ask(user);

      await stop(user);
      dropFocusFromDisabled();

      expect(composer()).toHaveFocus();
    });

    it("ends, leaves the focus on the control the user moved it to", async () => {
      const { user, settle } = await openDrawer();
      await ask(user);

      button("Clear").focus();
      await settle(answer("Nick Cage"));

      expect(button("Clear")).toHaveFocus();
    });

    // A click on plain text puts the focus on the body: the user may be
    // selecting an answer to copy, which a focused composer would undo.
    it("ends, leaves the focus alone if the user clicked the transcript", async () => {
      const { user, settle } = await openDrawer();
      await ask(user);

      await user.click(transcript().getByText("who is popular?"));
      await settle(answer("Nick Cage"));

      expect(document.body).toHaveFocus();
    });
  });

  /** One auto-repeat of a held Enter. Like a browser, it presses a focused
   *  button unless the keydown was cancelled. */
  function repeatEnter(): void {
    const target = document.activeElement ?? document.body;
    const isAllowed = fireEvent.keyDown(target, { key: "Enter", repeat: true });
    if (isAllowed && target instanceof HTMLButtonElement) fireEvent.click(target);
  }

  it("does not press Record Update when the Enter that sent the question is held", async () => {
    const { user, send } = await openDrawer();
    await sendByEnter(user);
    expect(button("Record Update")).toHaveFocus();

    repeatEnter();

    expect(screen.queryByLabelText("Record ID")).not.toBeInTheDocument();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("does not send a waiting draft when the Enter that pressed Stop is held", async () => {
    const { user, send } = await openDrawer();
    await sendByEnter(user);
    await user.click(button("Record Update"));
    await user.type(screen.getByLabelText("Record ID"), "abc");
    await user.click(button("Submit"));

    await stopByKeyboard(user);
    expect(composer()).toHaveFocus();
    repeatEnter();

    expect(composer()).not.toHaveValue("");
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("leaves a held Enter to the form field it was pressed in", async () => {
    const { user } = await openDrawer();
    await user.click(button("Record Update"));
    const field = drawer().querySelector("textarea");
    if (field === null) throw new Error("the form has no multi-line field");
    field.focus();

    fireEvent.keyDown(field, { key: "Enter" });

    expect(fireEvent.keyDown(field, { key: "Enter", repeat: true })).toBe(true);
  });

  it("gives the composer the focus back when the turn's end takes Stop from under the user", async () => {
    const { user, settle } = await openDrawer();
    await sendByEnter(user);
    await user.tab();
    expect(button("Stop")).toHaveFocus();

    await settle(answer("Nick Cage"));

    expect(composer()).toHaveFocus();
  });

  it("gives the composer the focus when a turn it was reopened during ends", async () => {
    const { user, settle } = await openDrawer();
    await sendByEnter(user);
    await user.click(button("Close"));
    await user.click(trigger());

    await settle(answer("Nick Cage"));

    expect(composer()).toHaveFocus();
  });

  it("keeps the focus in the dialog when a greeting suggestion starts the turn", async () => {
    const user = userEvent.setup();
    const { send, settle } = heldSend();
    const question = "Who is popular this week?";
    render(
      <DrawerHost
        send={send}
        loadCapabilities={async () => ({
          chat_enabled: true,
          tools: [],
          greeting: { text: "Hello", suggestions: [question] },
        })}
      />
    );
    await user.click(trigger());

    await user.click(await screen.findByRole("button", { name: question }));
    dropFocusFromDisabled();
    expect(button("Record Update")).toHaveFocus();

    await settle(answer("Nick Cage"));
    expect(composer()).toHaveFocus();
  });

  it("keeps the focus in the dialog when Retry starts the turn", async () => {
    const { user, settle } = await openDrawer();
    await sendByEnter(user);
    await settle(failure("unreachable"));

    await user.click(button("Retry"));
    dropFocusFromDisabled();
    expect(button("Record Update")).toHaveFocus();

    await settle(answer("Nick Cage"));
    expect(composer()).toHaveFocus();
  });

  it("keeps the focus in the dialog when Retry is pressed during another turn", async () => {
    const { user, settle } = await openDrawer();
    await sendByEnter(user);
    await settle(failure("unreachable"));
    await sendByEnter(user);

    await user.click(button("Retry"));
    dropFocusFromDisabled();

    expect(button("Record Update")).toHaveFocus();
  });

  it("puts the focus in the open Record Update form when Retry starts the turn", async () => {
    const { user, settle } = await openDrawer();
    await sendByEnter(user);
    await settle(failure("unreachable"));
    await user.click(button("Record Update"));

    await user.click(button("Retry"));
    dropFocusFromDisabled();
    expect(screen.getByLabelText("Record ID")).toHaveFocus();

    await settle(answer("Nick Cage"));
    expect(screen.getByLabelText("Record ID")).toHaveFocus();
  });

  // Retry after an expired session is disabled while it signs in again, which
  // is before the turn starts.
  it("keeps the focus in the dialog while Retry signs in again", async () => {
    const user = userEvent.setup();
    const { send, settle } = heldSend();
    let finishSignIn = (): void => {};
    vi.mocked(reauthenticate).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishSignIn = () => resolve({ token: "t", apiKey: "k" });
        })
    );
    renderDrawer(send);
    await user.click(trigger());
    await sendByEnter(user);
    await settle(failure("unauthorized"));

    await user.click(button("Retry"));
    dropFocusFromDisabled();
    expect(composer()).toHaveFocus();

    await act(async () => finishSignIn());
    dropFocusFromDisabled();
    expect(send).toHaveBeenCalledTimes(2);
    expect(button("Record Update")).toHaveFocus();
  });

  it("leaves the focus on Record Update if the user came back to it", async () => {
    const { user, settle } = await openDrawer();
    await sendByEnter(user);

    await user.tab();
    await user.tab({ shift: true });
    await settle(answer("Nick Cage"));

    expect(button("Record Update")).toHaveFocus();
  });

  it("gives the composer the focus when Stop is pressed with a draft waiting", async () => {
    const { user } = await openDrawer();
    await sendByEnter(user);
    await user.click(button("Record Update"));
    await user.type(screen.getByLabelText("Name"), "Alien");
    await user.click(button("Submit"));

    await user.click(button("Stop"));

    expect(composer()).toHaveValue("Name:\nAlien");
    expect(composer()).toHaveFocus();
  });
});

/**
 * TD-069: the overlay lives inside the drawer, so both answer to Escape.
 * The overlay answers first and stops there — a reader who expanded a card
 * and changed their mind wants the table gone, not the conversation.
 */
describe("ChatDrawer: the expand overlay", () => {
  const ROWS = listAction("search_records", { filter: "nig" }, {
    items: [{ id: "rec-1", name: "Nightjar Sessions", actors: [], views: 12 }],
    next_cursor: null,
  });

  async function openExpanded(user: ReturnType<typeof userEvent.setup>) {
    renderDrawer(vi.fn(async () => answer("here they are", ROWS)));
    await user.click(trigger());
    await user.type(composer(), "show me records");
    await user.click(screen.getByRole("button", { name: "Ask" }));
    await user.click(await screen.findByRole("button", { name: "Expand" }));
    return screen.getByRole("dialog", { name: "Records starting with 'nig'" });
  }

  it("covers the transcript with the expanded action", async () => {
    const user = userEvent.setup();
    const overlay = await openExpanded(user);

    expect(within(overlay).getByRole("table")).toBeInTheDocument();
    expect(drawer()).toBeInTheDocument();
  });

  it("draws the whole page where the card behind it drew six", async () => {
    const user = userEvent.setup();
    const page = Array.from({ length: 8 }, (_, index) => ({
      id: `rec-${index + 1}`,
      name: `Night ${index + 1}`,
      actors: [],
      views: (index + 1) * 10,
    }));
    renderDrawer(
      vi.fn(async () =>
        answer(
          "here they are",
          listAction("search_records", { filter: "nig" }, { items: page, next_cursor: null })
        )
      )
    );
    await user.click(trigger());
    await user.type(composer(), "show me records");
    await user.click(screen.getByRole("button", { name: "Ask" }));
    expect(await screen.findByText("Showing 6 of 8")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Expand" }));
    const overlay = screen.getByRole("dialog", { name: "Records starting with 'nig'" });

    expect(within(overlay).getAllByRole("row")).toHaveLength(page.length + 1);
    expect(within(overlay).getByText("8 results")).toBeInTheDocument();
    // The card underneath keeps its own preview, and its own count line.
    expect(screen.getByText("Showing 6 of 8")).toBeInTheDocument();
  });

  it("puts the transcript and the composer out of reach while it is open", async () => {
    const user = userEvent.setup();
    await openExpanded(user);

    // jsdom does not enforce what `inert` means, so this is a tripwire for
    // the attribute going missing rather than a test of the behaviour.
    for (const selector of [".chat-header", ".chat-transcript", ".chat-composer"]) {
      expect(document.querySelector(selector)).toHaveAttribute("inert");
    }
  });

  it("puts an open Record Update form out of reach while it is open", async () => {
    const user = userEvent.setup();
    renderDrawer(vi.fn(async () => answer("here they are", ROWS)));
    await user.click(trigger());
    await user.type(composer(), "show me records");
    await user.click(screen.getByRole("button", { name: "Ask" }));
    await user.click(screen.getByRole("button", { name: "Record Update" }));
    const form = screen.getByRole("form", { name: "Record update" });
    await user.click(await screen.findByRole("button", { name: "Expand" }));

    expect(form).toBeInTheDocument();
    expect(form).toHaveAttribute("inert");
  });

  it("closes the overlay on Escape and leaves the drawer open, then closes the drawer", async () => {
    const user = userEvent.setup();
    await openExpanded(user);

    await user.keyboard("{Escape}");

    expect(
      screen.queryByRole("dialog", { name: "Records starting with 'nig'" })
    ).not.toBeInTheDocument();
    expect(drawer()).toBeInTheDocument();

    await user.keyboard("{Escape}");

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("returns focus to the Expand button it came out of", async () => {
    const user = userEvent.setup();
    const overlay = await openExpanded(user);

    await user.click(within(overlay).getByRole("button", { name: "Close" }));

    expect(screen.getByRole("button", { name: "Expand" })).toHaveFocus();
  });
});
