/**
 * TD-158: the chat is not offered on the player. Mounted from the app's own
 * routes with the real top bar, drawer and player, because what is under test
 * is where the focus goes when two of them leave the page together.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent, { type UserEvent } from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ChatProvider, type ChatSend } from "@swaff-y/thunder-core";
import { answer, deferredAnswer, singleAction } from "../../components/chat/__tests__/fixtures";
import { CartProvider } from "../../hooks/useCart";
import { TabHistoryProvider } from "../../hooks/useTabHistory";
import { ThemeProvider } from "../../components/ThemeProvider";
import type { ContentRecord } from "../../types";

const fetchRecord = vi.fn<(id: string) => Promise<ContentRecord>>();

vi.mock("../../api/halo", () => ({
  fetchRecord: (id: string) => fetchRecord(id),
  fetchMediaUrl: () => new Promise(() => {}),
  watchRecord: vi.fn(async () => {}),
  likeRecord: vi.fn(async () => {}),
}));

vi.mock("../../api/auth", () => ({
  reauthenticate: vi.fn(async () => ({ token: "t", apiKey: "k" })),
}));

vi.mock("../../hooks/useAuth", () => ({
  useAuth: () => ({ isAuthenticated: true, isLoading: false, logout: vi.fn() }),
}));

vi.mock("../../pages/Home", () => ({ default: () => <h1>Home page</h1> }));

const { AppRoutes } = await import("../../App");

const NIGHTJAR: ContentRecord = { id: "rec-1", name: "Nightjar Sessions", actors: [], tags: [], images: [] };
const FOUND = answer("Here it is", singleAction("get_record", { id: "rec-1" }, NIGHTJAR));

function renderApp(send: ChatSend): void {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/"]}>
        <TabHistoryProvider>
          <ChatProvider send={send}>
            <ThemeProvider initialPreference="original">
              <CartProvider>
                <AppRoutes />
              </CartProvider>
            </ThemeProvider>
          </ChatProvider>
        </TabHistoryProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function drawer(): HTMLElement | null {
  return screen.queryByRole("dialog", { name: "Catalogue chat" });
}

function askButton(): HTMLElement | null {
  return screen.queryByRole("button", { name: "Ask catalogue" });
}

function composer(): HTMLTextAreaElement {
  return screen.getByLabelText("Ask the catalogue");
}

async function openChat(user: UserEvent): Promise<void> {
  await user.click(await screen.findByRole("button", { name: "Ask catalogue" }));
}

/** Pasted, not typed: a render for each letter times out on a busy machine. */
async function writeQuestion(user: UserEvent, question: string): Promise<void> {
  await user.click(composer());
  await user.paste(question);
}

async function askForRecord(user: UserEvent): Promise<void> {
  await openChat(user);
  await writeQuestion(user, "find nightjar");
  await user.keyboard("{Enter}");
  await screen.findByRole("link", { name: "Open in catalogue" });
}

async function openRecordFromCard(user: UserEvent): Promise<void> {
  await user.click(screen.getByRole("link", { name: "Open in catalogue" }));
  await screen.findByRole("heading", { level: 2, name: "Nightjar Sessions" });
}

async function goHome(user: UserEvent): Promise<void> {
  await user.click(screen.getByRole("button", { name: "Home" }));
}

describe("the chat on the player", () => {
  beforeEach(() => {
    sessionStorage.clear();
    fetchRecord.mockReset();
    fetchRecord.mockResolvedValue(NIGHTJAR);
    vi.stubGlobal("thunder", { settings: { get: async () => true } });
    return () => vi.unstubAllGlobals();
  });

  it("closes the drawer when a chat card opens the player, and leaves it closed afterwards", async () => {
    const user = userEvent.setup();
    renderApp(async () => FOUND);
    await askForRecord(user);

    await openRecordFromCard(user);
    expect(drawer()).not.toBeInTheDocument();

    await goHome(user);
    expect(drawer()).not.toBeInTheDocument();
  });

  it("offers Ask catalogue everywhere but the player", async () => {
    const user = userEvent.setup();
    renderApp(async () => FOUND);
    await askForRecord(user);

    await openRecordFromCard(user);
    expect(askButton()).not.toBeInTheDocument();

    await goHome(user);
    expect(askButton()).toBeInTheDocument();
  });

  it("moves the focus to the player, and keeps it there once the record loads", async () => {
    const user = userEvent.setup();
    let showRecord: (record: ContentRecord) => void = () => {};
    renderApp(async () => FOUND);
    await askForRecord(user);
    // The card's own fetch has settled; the player's refetch is held open.
    fetchRecord.mockReturnValue(new Promise((resolve) => (showRecord = resolve)));

    screen.getByRole("link", { name: "Open in catalogue" }).focus();
    await user.keyboard("{Enter}");

    expect(drawer()).not.toBeInTheDocument();
    expect(screen.getByText("Player")).toHaveFocus();

    showRecord(NIGHTJAR);
    await screen.findByRole("heading", { level: 2, name: "Nightjar Sessions" });
    expect(screen.getByText("Player")).toHaveFocus();

    await user.tab();
    expect(screen.getByRole("button", { name: "Back" })).toHaveFocus();
  });

  it("gives back the conversation and the draft when it is reopened", async () => {
    const user = userEvent.setup();
    renderApp(async () => FOUND);
    await askForRecord(user);
    await writeQuestion(user, "who is in it");

    await openRecordFromCard(user);
    expect(drawer()).not.toBeInTheDocument();
    await goHome(user);
    await openChat(user);

    const chat = within(screen.getByRole("dialog", { name: "Catalogue chat" }));
    expect(chat.getByText("find nightjar")).toBeInTheDocument();
    expect(chat.getByRole("link", { name: "Open in catalogue" })).toBeInTheDocument();
    expect(composer()).toHaveValue("who is in it");
  });

  it("lets a running turn finish while the player is open", async () => {
    const user = userEvent.setup();
    const running = deferredAnswer();
    const send = vi.fn<ChatSend>().mockResolvedValueOnce(FOUND).mockReturnValueOnce(running.promise);
    renderApp(send);
    await askForRecord(user);
    await writeQuestion(user, "who is in it");
    await user.keyboard("{Enter}");
    expect(screen.getByRole("button", { name: "Stop" })).toBeInTheDocument();

    await openRecordFromCard(user);
    expect(drawer()).not.toBeInTheDocument();
    running.resolve(answer("Jane Doe"));
    await goHome(user);
    await openChat(user);

    const chat = within(screen.getByRole("dialog", { name: "Catalogue chat" }));
    expect(chat.getByText("who is in it")).toBeInTheDocument();
    expect(chat.getAllByText("Jane Doe")).not.toHaveLength(0);
  });
});
