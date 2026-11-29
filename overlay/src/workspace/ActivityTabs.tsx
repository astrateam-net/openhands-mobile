// Planner, Terminal, Browser and Usage, built from what Canvas reads for them:
//
// - Planner: the agent's plan file, /workspace/project/.agents_tmp/PLAN.md
//   (agent-server-conversation-service.api.ts, readConversationFile).
// - Terminal: the commands the agent ran and their output, from the events
//   (utils/terminal-commands.ts). A transcript, not a shell.
// - Browser: the newest screenshot and the last URL the agent navigated to,
//   from the events (conversation-websocket-context.tsx).
// - Usage: `stats.usage_to_metrics` summed over every LLM (updateMetricsFromStats),
//   live from state updates, else from the sandbox's conversation info.

import React from "react";
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { AgentServerError, isRecord, request } from "../api/http";
import type { AgentEvent } from "../api/types";
import type { SandboxEndpoint } from "../enterprise/api";
import type { StoredConnection } from "../storage/connection-store";
import { colors, layout, radius, space, textBase, typeScale } from "../theme";
import { MarkdownRenderer } from "../ui/markdown/markdown-renderer";
import { readFile } from "./workspace-api";

const PLAN_PATH = "/workspace/project/.agents_tmp/PLAN.md";
const MONO = "Menlo";

type Loose = Record<string, unknown>;

function loose(value: unknown): Loose {
  return isRecord(value) ? value : {};
}

function textOf(content: unknown): string {
  if (typeof content === "string") return content;
  return (Array.isArray(content) ? content : [])
    .map((block) => loose(block))
    .filter((block) => block.type === "text" && typeof block.text === "string")
    .map((block) => block.text as string)
    .join("\n");
}

function Note({ text, error }: { text: string; error?: boolean }) {
  return <Text style={[styles.note, error && styles.error]}>{text}</Text>;
}

// ---------------------------------------------------------------------------
// Planner

export function PlannerTab({
  connection,
  conversationId,
  ready,
}: {
  connection: StoredConnection;
  conversationId: string;
  ready: boolean;
}) {
  const [plan, setPlan] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [nonce, setNonce] = React.useState(0);

  React.useEffect(() => {
    if (!ready) return undefined;
    let cancelled = false;
    setError(null);
    readFile(connection, conversationId, PLAN_PATH)
      .then((text) => !cancelled && setPlan(text))
      .catch((caught: unknown) => {
        if (!cancelled) setError(caught instanceof AgentServerError ? caught.message : "Could not read the plan.");
      });
    return () => {
      cancelled = true;
    };
  }, [connection, conversationId, ready, nonce]);

  if (!ready) return <Note text="Starting sandbox…" />;
  if (error) return <Note text={error} error />;
  if (plan === null) return <ActivityIndicator style={styles.spinner} color={colors.accent} />;
  return (
    <ScrollView style={styles.fill} contentContainerStyle={styles.page}>
      <Pressable onPress={() => setNonce((n) => n + 1)} hitSlop={10} style={styles.refresh}>
        <Text style={styles.link}>Refresh</Text>
      </Pressable>
      {plan.trim() ? <MarkdownRenderer content={plan} /> : <Note text="No plan yet." />}
    </ScrollView>
  );
}

// ---------------------------------------------------------------------------
// Terminal

type TerminalLine = { id: string; kind: "input" | "output"; text: string };

const COMMAND_ACTIONS = new Set(["ExecuteBashAction", "TerminalAction"]);
const COMMAND_OBSERVATIONS = new Set(["ExecuteBashObservation", "TerminalObservation"]);

export function terminalLines(events: AgentEvent[]): TerminalLine[] {
  return events.flatMap((event): TerminalLine[] => {
    const action = loose(event.action);
    if (event.kind === "ActionEvent" && COMMAND_ACTIONS.has(String(action.kind))) {
      const command = typeof action.command === "string" ? action.command : "";
      return command ? [{ id: event.id, kind: "input", text: command }] : [];
    }
    const observation = loose(event.observation);
    if (event.kind === "ObservationEvent" && COMMAND_OBSERVATIONS.has(String(observation.kind))) {
      const text = textOf(observation.content);
      return text ? [{ id: event.id, kind: "output", text }] : [];
    }
    return [];
  });
}

export function TerminalTab({ events }: { events: AgentEvent[] }) {
  const lines = React.useMemo(() => terminalLines(events), [events]);
  const scrollRef = React.useRef<React.ComponentRef<typeof ScrollView>>(null);
  if (lines.length === 0) {
    return <Note text="No terminal output yet. Commands the agent runs appear here." />;
  }
  return (
    <ScrollView
      ref={scrollRef}
      style={[styles.fill, styles.terminal]}
      contentContainerStyle={styles.terminalContent}
      onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: false })}
    >
      <ScrollView horizontal>
        <View>
          {lines.map((line) => (
            <Text key={line.id} selectable style={[styles.mono, line.kind === "input" ? styles.input : styles.output]}>
              {line.kind === "input" ? `$ ${line.text}` : line.text}
            </Text>
          ))}
        </View>
      </ScrollView>
    </ScrollView>
  );
}

// ---------------------------------------------------------------------------
// Browser

export function browserState(events: AgentEvent[]): { url: string | null; screenshot: string | null } {
  let url: string | null = null;
  let screenshot: string | null = null;
  for (const event of events) {
    const action = loose(event.action);
    if (event.kind === "ActionEvent" && action.kind === "BrowserNavigateAction" && typeof action.url === "string") {
      url = action.url;
    }
    const observation = loose(event.observation);
    if (observation.kind === "BrowserObservation" && typeof observation.screenshot_data === "string") {
      const data = observation.screenshot_data;
      if (data) screenshot = data.startsWith("data:") ? data : `data:image/png;base64,${data}`;
    }
  }
  return { url, screenshot };
}

export function BrowserTab({ events }: { events: AgentEvent[] }) {
  const { url, screenshot } = React.useMemo(() => browserState(events), [events]);
  const [ratio, setRatio] = React.useState(16 / 10);
  React.useEffect(() => {
    if (!screenshot) return;
    Image.getSize(screenshot, (width, height) => height > 0 && setRatio(width / height), () => undefined);
  }, [screenshot]);

  if (!url && !screenshot) {
    return <Note text='No page loaded yet. Ask OpenHands to open a URL, for example "Open https://example.com".' />;
  }
  return (
    <ScrollView style={styles.fill} contentContainerStyle={styles.page}>
      {url ? (
        <View style={styles.urlBar}>
          <Text style={styles.url} selectable numberOfLines={2}>
            {url}
          </Text>
        </View>
      ) : null}
      {screenshot ? (
        <Image source={{ uri: screenshot }} style={[styles.shot, { aspectRatio: ratio }]} resizeMode="contain" />
      ) : (
        <Note text="The agent has not taken a screenshot of this page." />
      )}
    </ScrollView>
  );
}

// ---------------------------------------------------------------------------
// Usage

interface Usage {
  cost: number;
  maxBudget: number | null;
  prompt: number;
  completion: number;
  cacheRead: number;
  cacheWrite: number;
  contextWindow: number;
  perTurn: number;
}

/** usage_to_metrics is keyed by LLM usage id ("default", "condenser", …); sum them. */
export function combineStats(stats: unknown): Usage | null {
  const byLlm = loose(loose(stats).usage_to_metrics);
  const entries = Object.values(byLlm).map(loose);
  if (entries.length === 0) return null;
  const usage: Usage = {
    cost: 0,
    maxBudget: null,
    prompt: 0,
    completion: 0,
    cacheRead: 0,
    cacheWrite: 0,
    contextWindow: 0,
    perTurn: 0,
  };
  for (const metrics of entries) {
    usage.cost += Number(metrics.accumulated_cost ?? 0) || 0;
    if (usage.maxBudget === null && typeof metrics.max_budget_per_task === "number") {
      usage.maxBudget = metrics.max_budget_per_task;
    }
    const tokens = loose(metrics.accumulated_token_usage);
    usage.prompt += Number(tokens.prompt_tokens ?? 0) || 0;
    usage.completion += Number(tokens.completion_tokens ?? 0) || 0;
    usage.cacheRead += Number(tokens.cache_read_tokens ?? 0) || 0;
    usage.cacheWrite += Number(tokens.cache_write_tokens ?? 0) || 0;
    usage.contextWindow = Math.max(usage.contextWindow, Number(tokens.context_window ?? 0) || 0);
    usage.perTurn = Math.max(usage.perTurn, Number(tokens.per_turn_token ?? 0) || 0);
  }
  return usage;
}

/** Newest stats in the events: a `stats` update or the `full_state` snapshot. */
export function statsFromEvents(events: AgentEvent[]): unknown {
  for (let i = events.length - 1; i >= 0; i -= 1) {
    const event = loose(events[i]);
    if (event.kind !== "ConversationStateUpdateEvent") continue;
    if (event.key === "stats") return event.value;
    if (event.key === "full_state" && isRecord(event.value) && event.value.stats) return event.value.stats;
  }
  return null;
}

function formatTokens(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}K`;
  return String(value);
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue}>{value}</Text>
    </View>
  );
}

export function UsageTab({
  events,
  endpoint,
  conversationId,
}: {
  events: AgentEvent[];
  endpoint: SandboxEndpoint | null;
  conversationId: string;
}) {
  const live = React.useMemo(() => combineStats(statsFromEvents(events)), [events]);
  const [snapshot, setSnapshot] = React.useState<Usage | null>(null);

  React.useEffect(() => {
    if (live || !endpoint) return undefined;
    let cancelled = false;
    request<unknown>(endpoint.host, endpoint.apiKey, `/api/conversations/${encodeURIComponent(conversationId)}`)
      .then((info) => !cancelled && setSnapshot(combineStats(loose(info).stats)))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [live, endpoint, conversationId]);

  const usage = live ?? snapshot;
  if (!usage) return <Note text="Usage appears here once the agent starts working." />;
  const percent = usage.contextWindow > 0 ? Math.min(100, (usage.perTurn / usage.contextWindow) * 100) : 0;
  return (
    <ScrollView style={styles.fill} contentContainerStyle={styles.page}>
      <Text style={styles.section}>Cost</Text>
      <Text style={styles.big}>
        ${usage.cost.toFixed(4)}
        {usage.maxBudget !== null ? <Text style={styles.statLabel}>{`  of $${usage.maxBudget.toFixed(2)}`}</Text> : null}
      </Text>

      {usage.contextWindow > 0 ? (
        <>
          <Text style={styles.section}>Context window</Text>
          <View style={styles.meter}>
            <View style={[styles.meterFill, { width: `${percent}%` }, percent > 80 && styles.meterHot]} />
          </View>
          <Text style={styles.statLabel}>
            {formatTokens(usage.perTurn)} of {formatTokens(usage.contextWindow)} ({percent.toFixed(0)}%)
          </Text>
        </>
      ) : null}

      <Text style={styles.section}>Tokens</Text>
      <Stat label="Input" value={formatTokens(usage.prompt)} />
      <Stat label="Output" value={formatTokens(usage.completion)} />
      <Stat label="Cache read" value={formatTokens(usage.cacheRead)} />
      <Stat label="Cache write" value={formatTokens(usage.cacheWrite)} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, minHeight: 0 },
  page: { padding: layout.gutter, gap: space.sm, paddingBottom: space.xxl },
  spinner: { marginTop: space.lg },
  note: { ...textBase, color: colors.muted, fontSize: typeScale.meta, padding: layout.gutter, lineHeight: 20 },
  error: { color: colors.statusError },
  refresh: { alignSelf: "flex-end" },
  link: { ...textBase, color: colors.accent, fontSize: typeScale.meta },
  terminal: { backgroundColor: "#0E0E0E" },
  terminalContent: { padding: space.sm },
  mono: { fontFamily: MONO, fontSize: 12, lineHeight: 17 },
  input: { color: colors.statusSuccess, marginTop: space.sm },
  output: { color: colors.text },
  urlBar: {
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    backgroundColor: colors.bg,
  },
  url: { ...textBase, color: colors.muted, fontSize: 12 },
  shot: { width: "100%", borderRadius: radius.sm, backgroundColor: colors.bg },
  section: {
    ...textBase,
    color: colors.muted,
    fontSize: 12,
    fontWeight: "600",
    textTransform: "uppercase",
    marginTop: space.md,
  },
  big: { ...textBase, color: colors.text, fontSize: 28, fontWeight: "600" },
  meter: { height: 8, borderRadius: 4, backgroundColor: colors.bg, overflow: "hidden" },
  meterFill: { height: 8, backgroundColor: colors.statusSuccess },
  meterHot: { backgroundColor: colors.statusError },
  stat: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 4 },
  statLabel: { ...textBase, color: colors.muted, fontSize: typeScale.meta },
  statValue: { ...textBase, color: colors.text, fontSize: typeScale.meta, fontWeight: "600" },
});
