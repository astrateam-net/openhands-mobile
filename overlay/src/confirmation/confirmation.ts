// Confirmation mode on the agent-server (v1.63.1): the agent stops with
// execution_status "waiting_for_confirmation" and its proposed actions are
// ActionEvents that no observation answers yet. One request accepts or rejects
// all of them (event_router.py, respond_to_confirmation).

import { request } from "../api/http";
import type { AgentEvent } from "../api/types";
import { isActionEvent } from "../chat/event-content";

export const WAITING_FOR_CONFIRMATION = "waiting_for_confirmation";

type Loose = Record<string, unknown>;

function field(event: AgentEvent, key: string): unknown {
  return (event as unknown as Loose)[key];
}

/**
 * The newest execution status the events carry: a `key: "execution_status"`
 * update, or the `full_state` snapshot the socket sends on connect
 * (sockets.py). Null when no event says.
 */
export function executionStatusFrom(events: AgentEvent[]): string | null {
  for (let i = events.length - 1; i >= 0; i -= 1) {
    const event = events[i]!;
    if (event.kind !== "ConversationStateUpdateEvent") continue;
    const key = field(event, "key");
    const value = field(event, "value");
    if (key === "execution_status" && typeof value === "string") return value;
    if (key === "full_state" && value && typeof value === "object") {
      const status = (value as Loose).execution_status;
      if (typeof status === "string") return status;
    }
  }
  return null;
}

/** Agent actions with no observation, rejection or error pointing back at them. */
export function pendingActions(events: AgentEvent[]): AgentEvent[] {
  const answered = new Set<string>();
  for (const event of events) {
    const actionId = field(event, "action_id");
    if (typeof actionId === "string") answered.add(actionId);
  }
  return events.filter(
    (event) => event.source === "agent" && isActionEvent(event) && !answered.has(event.id),
  );
}

export async function respondToConfirmation(
  host: string,
  apiKey: string,
  conversationId: string,
  accept: boolean,
  reason?: string,
): Promise<void> {
  await request(
    host,
    apiKey,
    `/api/conversations/${encodeURIComponent(conversationId)}/events/respond_to_confirmation`,
    {
      method: "POST",
      body: JSON.stringify(accept ? { accept } : { accept, reason: reason || "User rejected the action." }),
    },
  );
}
