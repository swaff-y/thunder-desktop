import { afterEach, describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState, type ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";
import { ChatProvider, type ChatSend } from "@swaff-y/thunder-core";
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
function DrawerHost({ send, children }: { send: ChatSend; children?: ReactNode }): React.JSX.Element {
  const [open, setOpen] = useState(false);
  return (
    <MemoryRouter>
      <ChatProvider send={send} storage={sessionStorage}>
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
