import { useCallback, useEffect, useMemo, useRef } from "react";
import type { Capabilities, ChatSend, ChatStatus, TurnLifecycle } from "@swaff-y/thunder-core";

/**
 * The turn's lifecycle plus its status sink, held while the turn is live.
 * Only the `on*` members are read: main polls the turn, so status (TD-056),
 * usage (TD-072), the minted conversation (TD-073) and the turn id the
 * upload card mints by (TD-114) all arrive as messages rather than as the
 * return value. The whole lifecycle is kept, not a pick of its callbacks,
 * so a new thunder-core callback needs only its subscription line below.
 */
type TurnSinks = TurnLifecycle & { onStatus: (status: ChatStatus) => void };

interface ChatBridge {
  send: ChatSend;
  /**
   * TD-072: read once on mount, for the model the summary line names on a
   * chat that has not run a turn yet.
   */
  loadCapabilities: () => Promise<Capabilities | null>;
  /**
   * Aborts the in-flight turn in main. `useChat`'s `cancel` calls this so
   * the server stops burning tokens on an abandoned answer.
   */
  cancelRequest: () => void;
  /**
   * TD-065: drops the conversation on the context server. `useChat`'s
   * `clear` calls this — the transcript lives in two places now.
   */
  clearRequest: () => void;
}

/**
 * TD-056: the renderer half of TD-054's chat IPC. `useChat` owns the
 * transcript; this hook owns the wire, so the store stays testable with a
 * plain function in place of `window.thunder`.
 *
 * Each push channel is a single subscription held for the life of the
 * component, routed to the live turn's sinks. Each `send` parks its own
 * sinks for the duration of the turn, so a tick that arrives late is
 * dropped rather than attributed to the next question.
 */
export function useChatBridge(): ChatBridge {
  // The live turn's sinks. A superseded turn settles *after* the one that
  // replaced it has already claimed this slot, so it clears the slot only
  // while it still holds its own sinks — otherwise it takes the live turn's
  // spinner and its cost report down with it.
  const sinks = useRef<TurnSinks | null>(null);

  useEffect(() => {
    const { chat } = window.thunder;
    const unsubscribes = [
      chat.onStatus((status) => sinks.current?.onStatus(status)),
      chat.onUsage((usage) => sinks.current?.onUsage?.(usage)),
      chat.onConversation((conversation) => sinks.current?.onConversation?.(conversation)),
      chat.onTurnId((turnId) => sinks.current?.onTurnId?.(turnId)),
    ];
    return () => {
      for (const unsubscribe of unsubscribes) unsubscribe();
    };
  }, []);

  const send = useCallback<ChatSend>(
    async (question, history, onStatus, lifecycle, view) => {
      const turnSinks: TurnSinks = { ...lifecycle, onStatus };
      sinks.current = turnSinks;
      try {
        // TD-070: the store read the view once, when the question was asked.
        // It travels with the question rather than being re-derived in main,
        // which has no router. `null` and "not on a page worth naming" are
        // the same thing on the wire, so it goes as absent.
        // TD-073: the conversation the store restored beside the transcript.
        // Without it a reloaded window asks against a conversation the
        // server has never seen a turn of, underneath turns the user can
        // still read.
        return await window.thunder.chat.ask({
          question,
          history,
          view: view ?? undefined,
          conversation: lifecycle?.conversation ?? undefined,
        });
      } finally {
        if (sinks.current === turnSinks) sinks.current = null;
      }
    },
    []
  );

  const loadCapabilities = useCallback(() => window.thunder.chat.capabilities(), []);

  const cancelRequest = useCallback(() => {
    void window.thunder.chat.cancel();
  }, []);

  const clearRequest = useCallback(() => {
    void window.thunder.chat.clear();
  }, []);

  return useMemo(
    () => ({ send, loadCapabilities, cancelRequest, clearRequest }),
    [send, loadCapabilities, cancelRequest, clearRequest]
  );
}
