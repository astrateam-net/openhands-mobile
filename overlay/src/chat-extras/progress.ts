// What the agent is doing right now, for the working indicator. Canvas shows
// progress while the agent is RUNNING or a sent message has no answer yet
// (chat-interface.tsx, ChatProgressContext); Stop interrupts the run
// (conversation-mutation-utils.ts → POST /api/conversations/{id}/interrupt).

import { request } from "../api/http";
import type { AgentEvent } from "../api/types";
import { getActionTitle, isActionEvent } from "../chat/event-content";
import { pendingActions } from "../confirmation/confirmation";

export function isWorking(events: AgentEvent[], executionStatus: string | null): boolean {
  if ((executionStatus ?? "").toLowerCase() === "running") return true;
  // A sent message the server has not echoed yet (ChatScreen's optimistic row).
  return events.some((event) => event.id.startsWith("local-"));
}

/** "Running <tool>" while an action has no observation, "Writing" while text streams, else "Thinking". */
export function workingLabel(events: AgentEvent[]): string {
  const last = events[events.length - 1];
  if (last?.kind === "StreamingDeltaEvent") return "Writing";
  const pending = pendingActions(events);
  const action = pending[pending.length - 1];
  if (action && isActionEvent(action)) return `Running ${getActionTitle(action)}`;
  return "Thinking";
}

export async function interruptConversation(
  endpoint: { host: string; apiKey: string },
  conversationId: string,
): Promise<void> {
  await request(endpoint.host, endpoint.apiKey, `/api/conversations/${encodeURIComponent(conversationId)}/interrupt`, {
    method: "POST",
  });
}
