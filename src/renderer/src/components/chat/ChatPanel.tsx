import { useEffect, useRef, useState } from "react";
import { Spinner } from "react-bootstrap";
import type { ChatAction, ChatStatus, Greeting } from "@swaff-y/thunder-core";
import { formatUsageSummary, useChat, type ChatTurn } from "@swaff-y/thunder-core";
import { ActionCardChart, ActionCardWebImages, ChatError, ChatMarkdown } from "@swaff-y/thunder-core/web";
import { reauthenticate } from "../../api/auth";
import ActionOverlay from "./ActionOverlay";
import ActionCardList from "./ActionCardList";
import ActionCardQueue from "./ActionCardQueue";
import ActionCardRecord from "./ActionCardRecord";
import ActionCardUpload from "./ActionCardUpload";
import ActionRowImage from "./ActionRowImage";
import RecordUpdateForm from "./RecordUpdateForm";
import { EMPTY_RECORD_UPDATE, formatRecordUpdate, type RecordUpdateFields } from "./record-update";
import type { ListRow } from "@swaff-y/thunder-core";

function openLink(url: string): void {
  void window.thunder?.shell.openExternal(url);
}

function openImage(url: string): void {
  void window.thunder?.shell.openInHaloBrowser(url);
}

function refreshSession(): Promise<void> {
  return reauthenticate().then(() => undefined);
}

const RUNNING_QUERY = "Running catalogue query…";
const THINKING = "Thinking…";

/** The drawer focuses the composer on open. */
export const COMPOSER_INPUT_ID = "chat-question";

/** The half-typed question outlives the drawer, which unmounts on close. */
const DRAFT_STORAGE_KEY = "thunder_chat_draft";

function loadDraft(): string {
  return sessionStorage.getItem(DRAFT_STORAGE_KEY) ?? "";
}

/**
 * `Up` recalls a question only from the top line and `Down` only from the
 * bottom one; anywhere else in a multi-line draft the arrows are the caret's.
 */
function caretOnFirstLine(field: HTMLTextAreaElement): boolean {
  return !field.value.slice(0, field.selectionStart).includes("\n");
}

function caretOnLastLine(field: HTMLTextAreaElement): boolean {
  return !field.value.slice(field.selectionEnd).includes("\n");
}

/** A walk back through the questions: `steps` from the newest, and the
 *  draft that was on screen before the walk began. */
type HistoryWalk = { steps: number; typed: string };

/**
 * The one thing a screen reader is told about a turn: that it is running,
 * what it is running, which round it is on, and then the answer itself.
 *
 * TD-088: `round` and `steps` are absent from a server older than
 * thunder-context TC-045 and from any turn that started before it, and the
 * announcement is then word for word what it was.
 */
function liveMessage(status: ChatStatus, lastAnswer: string | undefined): string {
  if (status.state === "idle") return lastAnswer ?? "";
  const running = status.state === "calling-tool" ? `${RUNNING_QUERY} ${status.tool}` : THINKING;
  const round = status.round === undefined ? "" : ` Step ${status.round}.`;
  const steps =
    status.steps === undefined || status.steps.length === 0
      ? ""
      : ` Run so far: ${status.steps.join(", ")}.`;
  return `${running}${round}${steps}`;
}

/**
 * TD-088: what the turn is on, so a turn that spends 91.8% of its wall clock
 * in the model has something to redraw. Nothing is held in state — the server
 * clears both fields when the turn settles and `status` goes `idle` with it.
 */
function ChatProgress({ status }: { status: ChatStatus }): React.JSX.Element | null {
  if (status.state === "idle") return null;

  const callingTool = status.state === "calling-tool";
  const steps = status.steps ?? [];
  if (!callingTool && status.round === undefined && steps.length === 0) return null;

  return (
    <div className="chat-tool">
      <Spinner animation="border" size="sm" aria-hidden="true" />
      <span>{callingTool ? RUNNING_QUERY : THINKING}</span>
      {status.state === "calling-tool" && <code className="chat-tool-name">{status.tool}</code>}
      {status.round !== undefined && <span className="chat-round">Step {status.round}</span>}
      {steps.length > 0 && (
        <ol className="chat-steps" aria-label="Run so far">
          {steps.map((step, index) => (
            <li key={`${index}-${step}`}>
              <code className="chat-tool-name">{step}</code>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function renderRowImage(row: ListRow): React.ReactNode {
  return <ActionRowImage row={row} />;
}

/** What a card needs from the turn it belongs to. */
interface CardContext {
  action: ChatAction;
  /** TD-114: the upload card mints by turn. Absent when the client never learned it. */
  turnId: string | undefined;
  previousList: ChatAction | undefined;
  onBackToList: () => void;
  /** Whatever the card is showing is what expands — a card the reader sent
   *  back to its list expands into that list, not the record behind it. */
  expandHandler: (shown: ChatAction) => (() => void) | undefined;
}

/**
 * The kinds this build draws a card for, and how. TD-078: `Action::NONE` is
 * a real action object — a turn that called no tool still carries one — so
 * "the turn with the latest action" and "the turn with the latest card" are
 * different questions. This is the only list that answers the second, and
 * both the dispatch below and `actionTurns` read it, because two lists that
 * have to agree is how an unrenderable kind starts evicting the card above it.
 */
const CARDS: Partial<Record<ChatAction["kind"], (context: CardContext) => React.JSX.Element>> = {
  chart: ({ action }) => <ActionCardChart action={action} />,
  list: ({ action, expandHandler }) => (
    <ActionCardList action={action} renderImage={renderRowImage} onExpand={expandHandler(action)} />
  ),
  single: ({ action, previousList, onBackToList, expandHandler }) => (
    <ActionCardRecord
      action={action}
      onBackToList={previousList === undefined ? undefined : onBackToList}
      onExpand={expandHandler(action)}
    />
  ),
  queue: ({ action }) => <ActionCardQueue action={action} />,
  upload: ({ action, turnId }) => <ActionCardUpload action={action} turnId={turnId} />,
  web_images: ({ action }) => <ActionCardWebImages action={action} onOpenImage={openImage} />,
};

function drawsCard(action: ChatAction | undefined): boolean {
  return action !== undefined && CARDS[action.kind] !== undefined;
}

/**
 * The card for the turn that owns the latest action. A single-record card
 * that followed a list keeps a way back to it — the list is the answer to
 * a different question, so it is shown again rather than re-run.
 */
function TurnAction({
  action,
  turnId,
  previousList,
  onExpand,
}: {
  action: ChatAction;
  turnId: string | undefined;
  previousList: ChatAction | undefined;
  /** TD-069: absent outside the drawer, where there is nowhere to expand into. */
  onExpand?: (action: ChatAction) => void;
}): React.JSX.Element | null {
  const [showList, setShowList] = useState(false);

  function handleBackToList(): void {
    setShowList(true);
  }

  function expandHandler(shown: ChatAction): (() => void) | undefined {
    return onExpand === undefined ? undefined : () => onExpand(shown);
  }

  const shown = showList && previousList !== undefined ? previousList : action;
  const card = CARDS[shown.kind];
  if (card === undefined) return null;
  return card({
    action: shown,
    turnId,
    previousList,
    onBackToList: handleBackToList,
    expandHandler,
  });
}

/**
 * TD-092: what the chat opens with before anything has been asked. Every word
 * of it is thunder-context's — the text, the suggestions, and the decision to
 * send none at all — so there is nothing here to render when `greeting` is
 * null and nothing of this app's own to put beside it when it is not.
 */
function ChatGreeting({
  greeting,
  isPending,
  onSelect,
}: {
  greeting: Greeting;
  isPending: boolean;
  onSelect: (suggestion: string) => void;
}): React.JSX.Element {
  return (
    <div className="chat-greeting">
      <p className="chat-greeting-text">{greeting.text}</p>
      {greeting.suggestions.length > 0 && (
        <ul className="chat-suggestions" aria-label="Suggested questions">
          {greeting.suggestions.map((suggestion, index) => (
            <li key={`${index}-${suggestion}`}>
              <button
                type="button"
                className="chat-suggestion"
                disabled={isPending}
                onClick={() => onSelect(suggestion)}
              >
                {suggestion}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * TD-069: the drawer passes this so the cards grow an `Expand` button and
 * the overlay has somewhere to draw. Off by default — `ChatPanel` renders
 * outside the drawer too, and an overlay there would cover the page.
 */
export default function ChatPanel({ expandable = false }: { expandable?: boolean } = {}) {
  const { turns, isEmpty, status, usage, model, greeting, ask, retry, cancel, clear } =
    useChat();
  const [draft, setDraft] = useState(loadDraft);
  const [recall, setRecall] = useState<HistoryWalk | null>(null);
  const [expanded, setExpanded] = useState<ChatAction | null>(null);
  const [recordUpdate, setRecordUpdate] = useState<RecordUpdateFields>(EMPTY_RECORD_UPDATE);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const transcriptRef = useRef<HTMLOListElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const caretToEndRef = useRef(true);
  const focusComposerRef = useRef(false);

  const isPending = status.state !== "idle";
  const lastAnswer = turns.at(-1)?.answer;
  // Design 2a: only the latest action gets a card — earlier turns keep
  // their text, so the transcript never stacks stale result sets. The turn
  // that holds it is the last one that would actually draw something, not
  // the last one carrying an action; see `CARDS`.
  const actionTurns = turns.filter((turn) => drawsCard(turn.action));
  const latestActionId = actionTurns.at(-1)?.id;
  // "Back to list" belongs to the list the card came out of — the action
  // immediately before it. An older list further up the transcript answered
  // a different question and would send the reader somewhere they never was.
  const precedingAction = actionTurns.at(-2)?.action;
  const previousList = precedingAction?.kind === "list" ? precedingAction : undefined;
  // TD-072: every word of it — the `~`, the "USD", the decimals and the
  // decision to say nothing at all — is the package's. A null is "we do not
  // know", and a $0.00 in its place would read as free.
  const usageSummary = formatUsageSummary(usage, model);

  // The design's `stick()`: a new turn, and the panel on mount, land at the
  // bottom of the transcript rather than wherever the last scroll left it.
  useEffect(() => {
    const transcript = transcriptRef.current;
    if (transcript) transcript.scrollTop = transcript.scrollHeight;
  }, [turns]);

  // A restored draft, and a recalled question, are text the user did not just
  // type — the caret has to be put at the end of it for them.
  useEffect(() => {
    if (!caretToEndRef.current) return;
    caretToEndRef.current = false;
    const composer = composerRef.current;
    composer?.setSelectionRange(composer.value.length, composer.value.length);
  }, [draft]);

  // The composer unmounts while the record-update form stands in for it, so
  // the keyboard is handed back, caret after the draft, once it is drawn
  // again — but only when the user left the form for it, not when Clear
  // closed it under them.
  useEffect(() => {
    if (isFormOpen || !focusComposerRef.current) return;
    focusComposerRef.current = false;
    const composer = composerRef.current;
    composer?.focus();
    composer?.setSelectionRange(composer.value.length, composer.value.length);
  }, [isFormOpen]);

  function writeDraft(text: string): void {
    setDraft(text);
    sessionStorage.setItem(DRAFT_STORAGE_KEY, text);
  }

  /** The one way a question leaves this panel, whether it was typed or
   *  pressed. A suggestion goes through it as it stands. */
  function sendQuestion(question: string): void {
    if (isPending) return;
    writeDraft("");
    setRecall(null);
    void ask(question);
  }

  function submitQuestion(): void {
    const question = draft.trim();
    if (!question) return;
    sendQuestion(question);
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    submitQuestion();
  }

  function handleChange(event: React.ChangeEvent<HTMLTextAreaElement>): void {
    // Typing over a recalled question makes it the user's own draft again,
    // so the next `Up` starts from the newest question rather than resuming.
    setRecall(null);
    writeDraft(event.target.value);
  }

  // Recalled text is text the user did not type, so the caret is put at the
  // end of it for them; a null walk is the end of the road back.
  function showRecalled(text: string, walk: HistoryWalk | null): void {
    setRecall(walk);
    caretToEndRef.current = true;
    writeDraft(text);
  }

  function recallQuestion(steps: number, typed: string): void {
    const question = turns.at(-1 - steps)?.question;
    if (question === undefined) return;
    showRecalled(question, { steps, typed });
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>): void {
    // The chat convention, not the textarea's: a bare Enter sends rather than
    // inserting the newline it would natively, which is Shift+Enter's job.
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      submitQuestion();
      return;
    }
    if (turns.length === 0) return;
    if (event.key === "ArrowUp" && caretOnFirstLine(event.currentTarget)) {
      event.preventDefault();
      recallQuestion(recall === null ? 0 : recall.steps + 1, recall?.typed ?? draft);
      return;
    }
    if (event.key === "ArrowDown" && recall !== null && caretOnLastLine(event.currentTarget)) {
      event.preventDefault();
      if (recall.steps === 0) showRecalled(recall.typed, null);
      else recallQuestion(recall.steps - 1, recall.typed);
    }
  }

  function handleClear(): void {
    setExpanded(null);
    setRecall(null);
    writeDraft("");
    setRecordUpdate(EMPTY_RECORD_UPDATE);
    setIsFormOpen(false);
    clear();
  }

  // Back to Chat keeps what is half filled; only Submit and Clear empty it.
  function handleToggleForm(): void {
    focusComposerRef.current = isFormOpen;
    setIsFormOpen(!isFormOpen);
  }

  // TD-131: the composed block replaces the draft and is not sent. The
  // composer comes back with the caret at its end, as it does on Back to Chat.
  function handleRecordUpdateSubmit(): void {
    setRecall(null);
    writeDraft(formatRecordUpdate(recordUpdate));
    setRecordUpdate(EMPTY_RECORD_UPDATE);
    focusComposerRef.current = true;
    setIsFormOpen(false);
  }

  function handleRetry(turn: ChatTurn): void {
    void retry(turn.id);
  }

  // Everything the overlay covers is out of reach while it is open —
  // otherwise Tab walks into a transcript nobody can see, and a reader is
  // told about turns that are not on screen.
  const covered = expanded !== null;

  return (
    <div className="chat-panel">
      <header className="chat-header" inert={covered}>
        <button type="button" className="chat-clear" onClick={handleClear}>
          Clear
        </button>
      </header>

      <ol className="chat-transcript" ref={transcriptRef} inert={covered}>
        {turns.map((turn) => (
          <li key={turn.id} className="chat-turn">
            <p className="chat-who">You</p>
            <p className="chat-said">{turn.question}</p>
            {turn.pending && (
              <span className="chat-dots" aria-hidden="true">
                <span />
                <span />
                <span />
              </span>
            )}
            {turn.answer !== undefined && (
              <>
                <p className="chat-who">Assistant</p>
                {/* TD-067: the answer is markdown; the question is not —
                    the user typed that and it is not the model's to
                    format. */}
                <ChatMarkdown text={turn.answer} onOpenLink={openLink} />
              </>
            )}
            {turn.action !== undefined && turn.id === latestActionId && (
              <TurnAction
                action={turn.action}
                turnId={turn.turnId}
                previousList={previousList}
                onExpand={expandable ? setExpanded : undefined}
              />
            )}
            {turn.error !== undefined && (
              <ChatError
                error={turn.error}
                message={turn.message}
                onRetry={() => handleRetry(turn)}
                onReauthenticate={refreshSession}
              />
            )}
          </li>
        ))}
      </ol>

      {isEmpty && greeting !== null && (
        <ChatGreeting greeting={greeting} isPending={isPending} onSelect={sendQuestion} />
      )}

      <p className="visually-hidden" role="status">
        {liveMessage(status, lastAnswer)}
      </p>

      <ChatProgress status={status} />

      {/* Not an aria-live region: this changes after every answer, and a
          reader announcing a new dollar figure on top of the answer is
          noise. It is ordinary content, reached at rest. */}
      <p className="chat-usage">{usageSummary}</p>

      <div className="chat-record-toggle" inert={covered}>
        <button type="button" className="chat-pill" onClick={handleToggleForm}>
          {isFormOpen ? "Back to Chat" : "Record Update"}
        </button>
      </div>

      {isFormOpen ? (
        <RecordUpdateForm
          fields={recordUpdate}
          onChange={setRecordUpdate}
          onSubmit={handleRecordUpdateSubmit}
          inert={covered}
        />
      ) : (
        <form className="chat-composer" onSubmit={handleSubmit} inert={covered}>
          <label className="chat-label" htmlFor={COMPOSER_INPUT_ID}>
            Ask the catalogue
          </label>
          <textarea
            id={COMPOSER_INPUT_ID}
            ref={composerRef}
            className="chat-input"
            rows={1}
            autoComplete="off"
            value={draft}
            onChange={handleChange}
            onKeyDown={handleKeyDown}
            disabled={isPending}
          />
          {isPending ? (
            <button type="button" className="chat-submit" onClick={cancel}>
              Stop
            </button>
          ) : (
            <button type="submit" className="chat-submit" disabled={!draft.trim()}>
              Ask
            </button>
          )}
        </form>
      )}

      {/* Covers the transcript and the composer and nothing else — the
          drawer's own header stays reachable, so `Widen` still works and
          widens the overlay with it. */}
      {expanded !== null && (
        <ActionOverlay
          action={expanded}
          previousList={previousList}
          onClose={() => setExpanded(null)}
        />
      )}

      <style>{`
        .chat-panel {
          display: flex;
          flex: 1;
          flex-direction: column;
          min-height: 0;
          overflow: hidden;
          position: relative;
        }
        .chat-header {
          align-items: center;
          border-bottom: 1px solid var(--color-border);
          display: flex;
          justify-content: flex-end;
          padding: var(--space-sm) var(--space-md);
        }
        .chat-clear {
          background: none;
          border: 1px solid var(--color-border);
          border-radius: var(--radius-xl);
          color: var(--color-text-muted);
          cursor: pointer;
          font-size: var(--text-caption);
          padding: var(--space-xs) var(--space-md);
        }
        .chat-clear:disabled {
          cursor: default;
          opacity: 0.5;
        }
        .chat-transcript {
          flex: 1;
          list-style: none;
          margin: 0;
          min-height: 0;
          overflow-y: auto;
          padding: 0;
        }
        .chat-turn {
          border-top: 1px solid var(--color-border);
          padding: var(--space-md);
        }
        .chat-turn:first-child {
          border-top: none;
        }
        .chat-who {
          color: var(--color-text-muted);
          font-size: var(--text-caption);
          letter-spacing: 0.08em;
          margin: 0 0 var(--space-xs);
          text-transform: uppercase;
        }
        .chat-said {
          color: var(--color-text);
          font-size: var(--text-body);
          margin: 0 0 var(--space-md);
          white-space: pre-wrap;
        }
        .chat-said:last-child {
          margin-bottom: 0;
        }
        .chat-dots {
          display: inline-flex;
          gap: var(--space-xs);
        }
        .chat-dots > span {
          animation: chat-blink 1.2s infinite ease-in-out;
          background: var(--color-accent);
          border-radius: var(--radius-full);
          height: 6px;
          width: 6px;
        }
        .chat-dots > span:nth-child(2) {
          animation-delay: 0.2s;
        }
        .chat-dots > span:nth-child(3) {
          animation-delay: 0.4s;
        }
        @keyframes chat-blink {
          0%, 80%, 100% { opacity: 0.25; }
          40% { opacity: 1; }
        }
        @media (prefers-reduced-motion: reduce) {
          .chat-dots > span {
            animation: none;
            opacity: 0.6;
          }
        }
        .chat-tool {
          align-items: center;
          flex-wrap: wrap;
          border-top: 1px solid var(--color-border);
          color: var(--color-text-muted);
          display: flex;
          font-size: var(--text-body-sm);
          gap: var(--space-sm);
          padding: var(--space-sm) var(--space-md);
        }
        .chat-tool-name {
          color: var(--color-accent-light);
          font-size: var(--text-caption);
        }
        .chat-round {
          font-size: var(--text-caption);
        }
        /* The order the model asked for the tools in is the point, so the
           steps are a list; nothing about the row wants bullets. */
        .chat-steps {
          display: flex;
          flex-wrap: wrap;
          gap: var(--space-sm);
          list-style: none;
          margin: 0;
          padding: 0;
        }
        /* The line first appears the instant the first answer lands, which
           is the worst possible moment to move the input the user is about
           to type in — so the row is always there, empty until it isn't. */
        .chat-usage {
          color: var(--color-text-muted);
          font-size: var(--text-caption);
          margin: 0;
          min-height: 1.25em;
          padding: var(--space-xs) var(--space-md) 0;
          text-align: right;
        }
        /* Sits where the first turn will be, so pressing a suggestion moves
           the eye up into the transcript rather than away from it. */
        .chat-greeting {
          display: flex;
          flex-direction: column;
          gap: var(--space-md);
          padding: var(--space-md) var(--space-md) 0;
        }
        .chat-greeting-text {
          color: var(--color-text);
          font-size: var(--text-body);
          margin: 0;
          white-space: pre-wrap;
        }
        .chat-suggestions {
          display: flex;
          flex-wrap: wrap;
          gap: var(--space-sm);
          list-style: none;
          margin: 0;
          padding: 0;
        }
        .chat-suggestion {
          background: var(--color-bg-alt);
          border: 1px solid var(--color-border);
          border-radius: var(--radius-xl);
          color: var(--color-text);
          cursor: pointer;
          font-family: inherit;
          font-size: var(--text-body-sm);
          padding: var(--space-sm) var(--space-md);
          text-align: left;
        }
        .chat-suggestion:hover,
        .chat-suggestion:focus-visible {
          border-color: var(--color-accent);
        }
        .chat-suggestion:disabled {
          cursor: default;
          opacity: 0.5;
        }
        .chat-record-toggle {
          border-top: 1px solid var(--color-border);
          display: flex;
          padding: var(--space-sm) var(--space-md) 0;
        }
        .chat-pill {
          background: none;
          border: 1px solid var(--color-border);
          border-radius: var(--radius-xl);
          color: var(--color-text-muted);
          cursor: pointer;
          font-size: var(--text-caption);
          padding: var(--space-xs) var(--space-md);
        }
        .chat-pill:hover,
        .chat-pill:focus-visible {
          border-color: var(--color-accent);
          color: var(--color-text);
        }
        /* The rule above the composer is the toggle's, so it stays put when
           the record-update form takes the composer's place. */
        .chat-composer {
          align-items: flex-end;
          display: flex;
          flex: none;
          gap: var(--space-sm);
          padding: var(--space-md);
        }
        .chat-label {
          color: var(--color-text-muted);
          font-size: var(--text-caption);
          padding-bottom: var(--space-sm);
        }
        /* Grows with the draft and stops at six lines, so a long question
           scrolls inside the composer instead of pushing the drawer past the
           window. field-sizing does the growing; the single row it starts
           from is the resting height either way. */
        .chat-input {
          background: var(--color-bg-alt);
          border: 1px solid var(--color-border);
          border-radius: var(--radius-xl);
          color: var(--color-text);
          field-sizing: content;
          flex: 1;
          font-family: inherit;
          font-size: var(--text-body-sm);
          line-height: 1.4;
          max-height: calc(6 * 1.4em + 2 * var(--space-sm));
          overflow-y: auto;
          padding: var(--space-sm) var(--space-md);
          resize: none;
        }
        .chat-input:focus {
          border-color: var(--color-accent);
          outline: none;
        }
        .chat-input:disabled {
          opacity: 0.6;
        }
        .chat-submit {
          background: var(--color-accent);
          border: none;
          border-radius: var(--radius-xl);
          color: var(--color-text-on-accent);
          cursor: pointer;
          font-size: var(--text-body-sm);
          font-weight: var(--weight-medium);
          padding: var(--space-sm) var(--space-lg);
        }
        .chat-submit:disabled {
          cursor: default;
          opacity: 0.5;
        }
      `}</style>
    </div>
  );
}
