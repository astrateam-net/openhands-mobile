// OpenHands Enterprise app server (`/api/v1`, `/oauth/device`).
//
// The user's API key goes in the same `X-Session-API-Key` header the agent-server
// client sends: Enterprise reads it as a user API key
// (server/auth/saas_user_auth.py, get_api_key_from_header). Each conversation's
// sandbox is a separate agent-server with its own session key, returned here as
// `conversation_url` + `session_api_key`.

import { AgentServerError, isRecord, normalizeHost, request, stringField } from "../api/http";
import type { ConversationPage, ConversationSummary, EventPage } from "../api/types";

/** SandboxStatus in app_server/sandbox/sandbox_models.py. */
export type SandboxStatus = "STARTING" | "RUNNING" | "PAUSED" | "ERROR" | "MISSING";

export interface AppConversation extends ConversationSummary {
  sandboxId: string | null;
  sandboxStatus: SandboxStatus | null;
  conversationUrl: string | null;
  sessionApiKey: string | null;
}

/** The agent-server a running conversation lives on. */
export interface SandboxEndpoint {
  host: string;
  apiKey: string;
}

function toAppConversation(value: unknown): AppConversation | null {
  if (!isRecord(value)) return null;
  const id = stringField(value, "id");
  if (!id) return null;
  return {
    id,
    title: stringField(value, "title") || "Untitled conversation",
    createdAt: stringField(value, "created_at"),
    updatedAt: stringField(value, "updated_at"),
    executionStatus: stringField(value, "execution_status") || null,
    sandboxId: stringField(value, "sandbox_id") || null,
    sandboxStatus: (stringField(value, "sandbox_status") as SandboxStatus) || null,
    conversationUrl: stringField(value, "conversation_url") || null,
    sessionApiKey: stringField(value, "session_api_key") || null,
  };
}

/**
 * `conversation_url` is `<agent-server>/api/conversations/<id>`
 * (remote_sandbox_service.py); everything before `/api/conversations` is the host,
 * path prefix included — the same split Canvas makes in utils/websocket-url.ts.
 */
export function sandboxEndpoint(conversation: AppConversation): SandboxEndpoint | null {
  if (conversation.sandboxStatus !== "RUNNING") return null;
  if (!conversation.conversationUrl || !conversation.sessionApiKey) return null;
  const host = conversation.conversationUrl.split("/api/conversations")[0]!.replace(/\/+$/, "");
  return host ? { host, apiKey: conversation.sessionApiKey } : null;
}

export async function searchAppConversations(
  host: string,
  apiKey: string,
  options: { limit?: number; pageId?: string } = {},
): Promise<ConversationPage> {
  const params = new URLSearchParams({ limit: String(options.limit ?? 50) });
  if (options.pageId) params.set("page_id", options.pageId);
  const data = await request<Record<string, unknown>>(
    host,
    apiKey,
    `/api/v1/app-conversations/search?${params.toString()}`,
  );
  const items = Array.isArray(data.items) ? data.items : [];
  return {
    items: items.map(toAppConversation).filter((item): item is AppConversation => item !== null),
    nextPageId: typeof data.next_page_id === "string" ? data.next_page_id : null,
  };
}

export async function getAppConversation(
  host: string,
  apiKey: string,
  id: string,
): Promise<AppConversation> {
  const data = await request<unknown[]>(
    host,
    apiKey,
    `/api/v1/app-conversations?ids=${encodeURIComponent(id)}`,
  );
  const conversation = Array.isArray(data) ? toAppConversation(data[0]) : null;
  if (!conversation) throw new AgentServerError("This conversation no longer exists.", 404);
  return conversation;
}

/** Idempotent: a STARTING or RUNNING sandbox answers 200 without a new key. */
export async function resumeSandbox(host: string, apiKey: string, sandboxId: string): Promise<void> {
  await request(host, apiKey, `/api/v1/sandboxes/${encodeURIComponent(sandboxId)}/resume`, {
    method: "POST",
  });
}

/** Persisted history, served by the app server even while the sandbox is paused. */
export async function searchAppEvents(
  host: string,
  apiKey: string,
  conversationId: string,
  options: { limit?: number; pageId?: string } = {},
): Promise<EventPage> {
  const params = new URLSearchParams({
    limit: String(options.limit ?? 50),
    sort_order: "TIMESTAMP_DESC",
    exclude_full_state: "true",
  });
  if (options.pageId) params.set("page_id", options.pageId);
  const data = await request<EventPage>(
    host,
    apiKey,
    `/api/v1/conversation/${encodeURIComponent(conversationId)}/events/search?${params.toString()}`,
  );
  return {
    items: Array.isArray(data.items) ? data.items : [],
    next_page_id: data.next_page_id ?? null,
  };
}

const POLL_MS = 1500;
const START_TIMEOUT_MS = 5 * 60_000;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * POST /api/v1/app-conversations answers with a start task, not a conversation;
 * the sandbox comes up behind it. Polls /start-tasks until READY.
 */
export async function startAppConversation(
  host: string,
  apiKey: string,
  initialText?: string,
): Promise<AppConversation> {
  const body: Record<string, unknown> = {};
  if (initialText?.trim()) {
    body.initial_message = {
      role: "user",
      content: [{ type: "text", text: initialText.trim() }],
      run: true,
    };
  }
  const task = await request<Record<string, unknown>>(host, apiKey, "/api/v1/app-conversations", {
    method: "POST",
    body: JSON.stringify(body),
  });
  const taskId = stringField(task, "id");
  if (!taskId) throw new AgentServerError("Enterprise did not return a start task.");

  const deadline = Date.now() + START_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const [current] = await request<unknown[]>(
      host,
      apiKey,
      `/api/v1/app-conversations/start-tasks?ids=${encodeURIComponent(taskId)}`,
    );
    if (isRecord(current)) {
      const status = stringField(current, "status");
      if (status === "READY") {
        const id = stringField(current, "app_conversation_id");
        if (id) return getAppConversation(host, apiKey, id);
      }
      if (status === "ERROR") {
        throw new AgentServerError(stringField(current, "detail") || "The conversation failed to start.");
      }
    }
    await sleep(POLL_MS);
  }
  throw new AgentServerError("The sandbox did not start in time. Try again from the list.");
}

/** Resumes the sandbox if needed and waits until it is RUNNING with a URL and key. */
export async function ensureSandbox(
  host: string,
  apiKey: string,
  conversationId: string,
  signal?: { cancelled: boolean },
): Promise<SandboxEndpoint> {
  let conversation = await getAppConversation(host, apiKey, conversationId);
  if (conversation.sandboxStatus === "MISSING" || !conversation.sandboxId) {
    throw new AgentServerError("This conversation's sandbox is gone; it is read-only now.", 410);
  }
  if (conversation.sandboxStatus !== "RUNNING") {
    await resumeSandbox(host, apiKey, conversation.sandboxId);
  }
  const deadline = Date.now() + START_TIMEOUT_MS;
  while (!signal?.cancelled) {
    const endpoint = sandboxEndpoint(conversation);
    if (endpoint) return endpoint;
    if (conversation.sandboxStatus === "ERROR") {
      throw new AgentServerError("The sandbox failed to start.");
    }
    if (Date.now() > deadline) throw new AgentServerError("The sandbox did not start in time.");
    await sleep(POLL_MS);
    conversation = await getAppConversation(host, apiKey, conversationId);
  }
  throw new AgentServerError("Cancelled.");
}

// ---------------------------------------------------------------------------
// Sign-in: OAuth device flow (server/routes/oauth_device.py). The browser half
// runs on the normal web login — Entra through the integrated IdP — and the
// token endpoint hands back an API key minted for this device.
// ---------------------------------------------------------------------------

export interface DeviceAuthorization {
  deviceCode: string;
  userCode: string;
  verificationUri: string;
  verificationUriComplete: string;
  expiresIn: number;
  interval: number;
}

export async function startDeviceAuthorization(host: string): Promise<DeviceAuthorization> {
  const data = await request<Record<string, unknown>>(host, "", "/oauth/device/authorize", {
    method: "POST",
  });
  return {
    deviceCode: stringField(data, "device_code"),
    userCode: stringField(data, "user_code"),
    verificationUri: stringField(data, "verification_uri"),
    verificationUriComplete: stringField(data, "verification_uri_complete"),
    expiresIn: typeof data.expires_in === "number" ? data.expires_in : 600,
    interval: typeof data.interval === "number" ? data.interval : 5,
  };
}

/** Polls /oauth/device/token until the user approves; resolves to the API key. */
export async function pollDeviceToken(
  host: string,
  authorization: DeviceAuthorization,
  signal: { cancelled: boolean },
): Promise<string> {
  const url = `${normalizeHost(host)}/oauth/device/token`;
  let interval = authorization.interval;
  const deadline = Date.now() + authorization.expiresIn * 1000;
  while (!signal.cancelled && Date.now() < deadline) {
    await sleep(interval * 1000);
    if (signal.cancelled) break;
    let response: Response;
    try {
      response = await fetch(url, {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: `device_code=${encodeURIComponent(authorization.deviceCode)}`,
      });
    } catch {
      // iOS suspends the app while the browser has the approval page and drops
      // its sockets; the poll that was in flight fails. The code is still valid.
      continue;
    }
    const data: unknown = await response.json().catch(() => null);
    if (response.ok && isRecord(data) && typeof data.access_token === "string") {
      return data.access_token;
    }
    const error = isRecord(data) ? stringField(data, "error") : "";
    if (error === "authorization_pending") continue;
    if (error === "slow_down") {
      interval = isRecord(data) && typeof data.interval === "number" ? data.interval : interval + 5;
      continue;
    }
    const description = isRecord(data) ? stringField(data, "error_description") : "";
    throw new AgentServerError(description || error || `Sign-in failed (${response.status}).`, response.status);
  }
  throw new AgentServerError(signal.cancelled ? "Sign-in cancelled." : "The sign-in code expired. Start again.");
}
