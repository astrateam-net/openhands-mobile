import React from "react";
import { AgentServerError } from "../api/http";
import type { StoredConnection } from "../storage/connection-store";
import { ensureSandbox, type SandboxEndpoint } from "./api";
import { isEnterprise } from "./backend";

export type EndpointState =
  | { status: "ready"; endpoint: SandboxEndpoint }
  | { status: "waking" }
  | { status: "failed"; message: string };

/**
 * Where the live socket and new messages go. A direct agent-server is its own
 * endpoint. On Enterprise it is the conversation's sandbox, resumed first when
 * paused; history does not wait for it (it comes from the app server).
 */
export function useSandboxEndpoint(
  connection: StoredConnection | null,
  conversationId: string,
): EndpointState {
  const direct = connection && !isEnterprise(connection);
  const [state, setState] = React.useState<EndpointState>({ status: "waking" });

  React.useEffect(() => {
    if (!connection || direct) return undefined;
    const signal = { cancelled: false };
    setState({ status: "waking" });
    ensureSandbox(connection.host, connection.apiKey, conversationId, signal)
      .then((endpoint) => {
        if (!signal.cancelled) setState({ status: "ready", endpoint });
      })
      .catch((caught: unknown) => {
        if (signal.cancelled) return;
        setState({
          status: "failed",
          message:
            caught instanceof AgentServerError ? caught.message : "Could not reach this conversation's sandbox.",
        });
      });
    return () => {
      signal.cancelled = true;
    };
  }, [connection, conversationId, direct]);

  if (!connection) return { status: "failed", message: "Not connected." };
  if (direct) {
    return { status: "ready", endpoint: { host: connection.host, apiKey: connection.apiKey } };
  }
  return state;
}
