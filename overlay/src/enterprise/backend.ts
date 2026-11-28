// One entry point per screen action, so a screen does not branch on the kind of
// connection. A direct agent-server keeps upstream's calls; Enterprise lists and
// starts through the app server and talks to each conversation's own sandbox.

import {
  createConversation,
  searchConversations,
  searchEvents,
} from "../api/agent-server";
import type { ConversationPage, ConversationSummary, EventPage } from "../api/types";
import type { StoredConnection } from "../storage/connection-store";
import { searchAppConversations, searchAppEvents, startAppConversation } from "./api";

export function isEnterprise(connection: StoredConnection | null): boolean {
  return connection?.kind === "enterprise";
}

export function listConversations(connection: StoredConnection): Promise<ConversationPage> {
  return isEnterprise(connection)
    ? searchAppConversations(connection.host, connection.apiKey)
    : searchConversations(connection.host, connection.apiKey);
}

export async function startConversation(
  connection: StoredConnection,
  initialText?: string,
): Promise<ConversationSummary> {
  if (isEnterprise(connection)) {
    return startAppConversation(connection.host, connection.apiKey, initialText);
  }
  const created = await createConversation(connection.host, connection.apiKey, initialText);
  const now = new Date().toISOString();
  return {
    id: created.id,
    title: created.title ?? "New conversation",
    createdAt: now,
    updatedAt: now,
    executionStatus: null,
  };
}

/** Newest first, like upstream's searchEvents. */
export function loadHistory(
  connection: StoredConnection,
  conversationId: string,
  options: { limit?: number } = {},
): Promise<EventPage> {
  return isEnterprise(connection)
    ? searchAppEvents(connection.host, connection.apiKey, conversationId, options)
    : searchEvents(connection.host, connection.apiKey, conversationId, options);
}
