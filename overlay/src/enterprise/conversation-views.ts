// The list views Canvas offers on Enterprise (conversation-layouts-menu.tsx):
// by repository, recent, active. Same rules, so the phone and the web agree on
// where a conversation shows up.

import type { ConversationSummary } from "../api/types";
import type { AppConversation } from "./api";

export type ConversationView = "repository" | "recent" | "active";

export const NO_REPOSITORY = "__none_repo";

export interface RepositoryGroup {
  id: string;
  /** Last path segment, as Canvas labels its groups (`astrateam/x/swarm` → swarm). */
  label: string;
  repository: string | null;
  conversations: AppConversation[];
}

function asApp(item: ConversationSummary): AppConversation {
  return item as AppConversation;
}

function timeOf(item: ConversationSummary): number {
  const parsed = Date.parse(item.updatedAt || item.createdAt);
  return Number.isNaN(parsed) ? 0 : parsed;
}

function newestFirst(a: ConversationSummary, b: ConversationSummary): number {
  return timeOf(b) - timeOf(a);
}

/** repositoryGroup in conversation-panel-list-helpers.ts. */
function groupIdentity(item: AppConversation): { id: string; label: string; repository: string | null } {
  const normalized = item.selectedRepository?.trim().replace(/\/+$/, "") ?? "";
  if (!normalized) return { id: NO_REPOSITORY, label: "No repository", repository: null };
  const parts = normalized.split("/").filter(Boolean);
  const label = (parts[parts.length - 1] ?? normalized).replace(/\.git$/, "");
  return { id: `repo:${normalized}`, label, repository: normalized };
}

/** Groups ordered by their newest conversation, as groupConversations does. */
export function groupByRepository(items: ConversationSummary[]): RepositoryGroup[] {
  const groups = new Map<string, RepositoryGroup>();
  for (const item of items.map(asApp)) {
    const identity = groupIdentity(item);
    const group = groups.get(identity.id);
    if (group) group.conversations.push(item);
    else groups.set(identity.id, { ...identity, conversations: [item] });
  }
  const list = [...groups.values()];
  for (const group of list) group.conversations.sort(newestFirst);
  return list.sort((a, b) => newestFirst(a.conversations[0]!, b.conversations[0]!));
}

/** isExecutionActive in utils/status.ts: the status is only set while the sandbox runs. */
const ACTIVE = new Set(["idle", "running", "waiting_for_confirmation", "finished"]);

export function isActive(item: ConversationSummary): boolean {
  return ACTIVE.has((item.executionStatus ?? "").toLowerCase());
}

export function recent(items: ConversationSummary[]): ConversationSummary[] {
  return [...items].sort(newestFirst);
}

/** Title or repository contains every word of the query. */
export function matchesQuery(item: ConversationSummary, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const haystack = `${item.title} ${asApp(item).selectedRepository ?? ""}`.toLowerCase();
  return words.every((word) => haystack.includes(word));
}
