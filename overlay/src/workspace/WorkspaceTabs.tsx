import React from "react";
import { ActivityIndicator, FlatList, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { AgentServerError } from "../api/http";
import type { AgentEvent, ConversationSummary } from "../api/types";
import type { AppConversation, SandboxEndpoint } from "../enterprise/api";
import { isEnterprise } from "../enterprise/backend";
import type { StoredConnection } from "../storage/connection-store";
import { colors, layout, radius, space, textBase, typeScale } from "../theme";
import { SearchField } from "../ui/search-field";
import { BrowserTab, PlannerTab, TerminalTab, UsageTab } from "./ActivityTabs";
import { diffLines, type DiffLine } from "./line-diff";
import {
  absolutePath,
  commitChanges,
  fileDiff,
  listCommits,
  listFiles,
  readFile,
  repositoryRoot,
  workingChanges,
  type ChangeStatus,
  type Commit,
  type FileChange,
} from "./workspace-api";

const MONO = "Menlo";
const MAX_VIEW_CHARS = 400_000;

function message(caught: unknown, fallback: string): string {
  return caught instanceof AgentServerError || caught instanceof Error ? caught.message : fallback;
}

/** Loads once per key; `reload` runs it again. */
function useLoad<T>(key: string | null, load: () => Promise<T>) {
  const [state, setState] = React.useState<{ data?: T; error?: string; loading: boolean }>({ loading: false });
  const [nonce, setNonce] = React.useState(0);
  const loadRef = React.useRef(load);
  loadRef.current = load;
  React.useEffect(() => {
    if (!key) return undefined;
    let cancelled = false;
    setState((current) => ({ data: current.data, loading: true }));
    loadRef
      .current()
      .then((data) => !cancelled && setState({ data, loading: false }))
      .catch((caught: unknown) => !cancelled && setState({ error: message(caught, "Could not load."), loading: false }));
    return () => {
      cancelled = true;
    };
  }, [key, nonce]);
  return { ...state, reload: () => setNonce((n) => n + 1) };
}

function Status({ text, error }: { text?: string; error?: string }) {
  if (error) return <Text style={[styles.note, styles.error]}>{error}</Text>;
  return text ? <Text style={styles.note}>{text}</Text> : null;
}

function Loading() {
  return <ActivityIndicator style={styles.spinner} color={colors.accent} />;
}

const STATUS_MARK: Record<ChangeStatus, { mark: string; color: string }> = {
  ADDED: { mark: "A", color: colors.statusSuccess },
  UPDATED: { mark: "M", color: "#E2B341" },
  DELETED: { mark: "D", color: colors.statusError },
  MOVED: { mark: "R", color: colors.muted },
};

function ChangeRow({ change, onPress }: { change: FileChange; onPress: () => void }) {
  const mark = STATUS_MARK[change.status] ?? STATUS_MARK.UPDATED;
  return (
    <Pressable style={styles.row} onPress={onPress}>
      <Text style={[styles.mark, { color: mark.color }]}>{mark.mark}</Text>
      <Text style={styles.rowText} numberOfLines={1} ellipsizeMode="head">
        {change.path}
      </Text>
    </Pressable>
  );
}

function Header({ title, subtitle, onBack }: { title: string; subtitle?: string; onBack: () => void }) {
  return (
    <View style={styles.header}>
      <Pressable onPress={onBack} hitSlop={12} accessibilityRole="button" accessibilityLabel="Back">
        <Text style={styles.back}>‹ Back</Text>
      </Pressable>
      <View style={styles.headerText}>
        <Text style={styles.headerTitle} numberOfLines={1} ellipsizeMode="head">
          {title}
        </Text>
        {subtitle ? (
          <Text style={styles.headerSub} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

function CodeView({ text }: { text: string }) {
  const lines = React.useMemo(() => text.slice(0, MAX_VIEW_CHARS).split("\n"), [text]);
  const gutter = String(lines.length).length;
  return (
    <ScrollView style={styles.code} contentContainerStyle={styles.codeContent}>
      <ScrollView horizontal>
        <Text selectable style={styles.codeText}>
          {lines.map((line, i) => `${String(i + 1).padStart(gutter, " ")}  ${line}`).join("\n")}
          {text.length > MAX_VIEW_CHARS ? "\n… (truncated)" : ""}
        </Text>
      </ScrollView>
    </ScrollView>
  );
}

function DiffView({ lines }: { lines: DiffLine[] }) {
  if (lines.length === 0) return <Status text="No differences." />;
  return (
    <ScrollView style={styles.code} contentContainerStyle={styles.codeContent}>
      <ScrollView horizontal>
        <View>
          {lines.map((line, i) =>
            line.kind === "skip" ? (
              <Text key={i} style={[styles.codeText, styles.skip]}>
                {`  ⋯ ${line.count} unchanged line${line.count === 1 ? "" : "s"}`}
              </Text>
            ) : (
              <Text
                key={i}
                selectable
                style={[styles.codeText, line.kind === "add" && styles.add, line.kind === "del" && styles.del]}
              >
                {`${line.kind === "add" ? "+" : line.kind === "del" ? "-" : " "} ${line.text}`}
              </Text>
            ),
          )}
        </View>
      </ScrollView>
    </ScrollView>
  );
}

function DiffScreen({
  endpoint,
  root,
  change,
  commit,
  onBack,
}: {
  endpoint: SandboxEndpoint;
  root: string;
  change: FileChange;
  commit?: Commit;
  onBack: () => void;
}) {
  const { data, error, loading } = useLoad(`${commit?.sha ?? "work"}:${change.path}`, () =>
    fileDiff(endpoint, absolutePath(root, change.path), commit?.sha),
  );
  const lines = React.useMemo(() => (data ? diffLines(data.original, data.modified) : []), [data]);
  return (
    <View style={styles.fill}>
      <Header title={change.path} subtitle={commit ? `${commit.shortSha} ${commit.subject}` : "Uncommitted"} onBack={onBack} />
      {loading ? <Loading /> : error ? <Status error={error} /> : <DiffView lines={lines} />}
    </View>
  );
}

export function FilesTab({
  connection,
  conversation,
  ready,
}: {
  connection: StoredConnection;
  conversation: AppConversation;
  ready: boolean;
}) {
  const root = repositoryRoot(conversation.selectedRepository);
  const [query, setQuery] = React.useState("");
  const [open, setOpen] = React.useState<string | null>(null);
  const files = useLoad(ready ? conversation.id : null, () => listFiles(connection, conversation.id));
  const content = useLoad(open ? `${conversation.id}:${open}` : null, () =>
    readFile(connection, conversation.id, absolutePath(root, open ?? "")),
  );

  if (!ready) return <Status text="Starting sandbox…" />;
  if (open) {
    return (
      <View style={styles.fill}>
        <Header title={open} onBack={() => setOpen(null)} />
        {content.loading ? <Loading /> : content.error ? <Status error={content.error} /> : <CodeView text={content.data ?? ""} />}
      </View>
    );
  }
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = (files.data ?? []).filter((path) => words.every((w) => path.toLowerCase().includes(w)));
  return (
    <View style={styles.fill}>
      <View style={styles.controls}>
        <SearchField value={query} onChangeText={setQuery} placeholder="Find a file" />
      </View>
      {files.loading && !files.data ? <Loading /> : null}
      <Status error={files.error} />
      <FlatList
        data={shown}
        keyExtractor={(path) => path}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={files.data ? <Status text={query ? "No file matches." : "No files in workspace."} /> : undefined}
        renderItem={({ item }) => (
          <Pressable style={styles.row} onPress={() => setOpen(item)}>
            <Text style={styles.rowText} numberOfLines={1} ellipsizeMode="head">
              {item}
            </Text>
          </Pressable>
        )}
      />
    </View>
  );
}

export function CommitsTab({
  endpoint,
  conversation,
}: {
  endpoint: SandboxEndpoint | null;
  conversation: AppConversation;
}) {
  const root = repositoryRoot(conversation.selectedRepository);
  const [commit, setCommit] = React.useState<Commit | null>(null);
  const [diff, setDiff] = React.useState<{ change: FileChange; commit?: Commit } | null>(null);
  const key = endpoint ? `${conversation.id}:${endpoint.host}` : null;
  const changes = useLoad(key, () => workingChanges(endpoint!, root));
  const commits = useLoad(key, () => listCommits(endpoint!, root));
  const commitFiles = useLoad(endpoint && commit ? `${key}:${commit.sha}` : null, () =>
    commitChanges(endpoint!, root, commit!.sha),
  );

  if (!endpoint) return <Status text="Starting sandbox…" />;
  if (diff) {
    return (
      <DiffScreen endpoint={endpoint} root={root} change={diff.change} commit={diff.commit} onBack={() => setDiff(null)} />
    );
  }
  if (commit) {
    return (
      <View style={styles.fill}>
        <Header title={commit.subject || commit.shortSha} subtitle={`${commit.shortSha} · ${commit.author}`} onBack={() => setCommit(null)} />
        {commitFiles.loading ? <Loading /> : <Status error={commitFiles.error} />}
        <FlatList
          data={commitFiles.data ?? []}
          keyExtractor={(change) => change.path}
          renderItem={({ item }) => <ChangeRow change={item} onPress={() => setDiff({ change: item, commit })} />}
        />
      </View>
    );
  }

  const changeList = changes.data ?? [];
  const commitList = commits.data?.commits ?? [];
  return (
    <ScrollView style={styles.fill} contentContainerStyle={styles.scrollContent}>
      <View style={styles.sectionHead}>
        <Text style={styles.section}>Uncommitted changes</Text>
        <Pressable
          onPress={() => {
            changes.reload();
            commits.reload();
          }}
          hitSlop={10}
        >
          <Text style={styles.link}>Refresh</Text>
        </Pressable>
      </View>
      {changes.loading && !changes.data ? <Loading /> : null}
      <Status error={changes.error} text={changes.data && changeList.length === 0 ? "No uncommitted changes." : undefined} />
      {changeList.map((change) => (
        <ChangeRow key={`w:${change.path}`} change={change} onPress={() => setDiff({ change })} />
      ))}

      <Text style={[styles.section, styles.sectionGap]}>Commits</Text>
      {commits.loading && !commits.data ? <Loading /> : null}
      <Status
        error={commits.error}
        text={
          commits.data === null
            ? "This agent server does not list commits."
            : commits.data && commitList.length === 0
              ? "No commits yet."
              : undefined
        }
      />
      {commitList.map((item) => (
        <Pressable key={item.sha} style={styles.commit} onPress={() => setCommit(item)}>
          <Text style={styles.rowText} numberOfLines={2}>
            {item.subject || "(no message)"}
          </Text>
          <Text style={styles.meta} numberOfLines={1}>
            {item.shortSha} · {item.author}
            {item.timestamp ? ` · ${new Date(item.timestamp).toLocaleString()}` : ""}
          </Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

/**
 * Body of each side-panel tab; null leaves upstream's placeholder. Files and
 * Planner read through the app server, so they are Enterprise-only.
 */
export function workspaceTabBody(
  tab: string,
  props: {
    connection: StoredConnection | null;
    conversation: ConversationSummary;
    endpoint: SandboxEndpoint | null;
    events: AgentEvent[];
  },
): React.ReactNode | null {
  const { connection, endpoint, events } = props;
  const conversation = props.conversation as AppConversation;
  if (!connection) return null;
  const enterprise = isEnterprise(connection);
  switch (tab) {
    case "files":
      return enterprise ? (
        <FilesTab connection={connection} conversation={conversation} ready={Boolean(endpoint)} />
      ) : null;
    case "commits":
      return <CommitsTab endpoint={endpoint} conversation={conversation} />;
    case "planner":
      return enterprise ? (
        <PlannerTab connection={connection} conversationId={conversation.id} ready={Boolean(endpoint)} />
      ) : null;
    case "terminal":
      return <TerminalTab events={events} />;
    case "browser":
      return <BrowserTab events={events} />;
    case "usage":
      return <UsageTab events={events} endpoint={endpoint} conversationId={conversation.id} />;
    default:
      return null;
  }
}

const styles = StyleSheet.create({
  fill: { flex: 1, minHeight: 0 },
  controls: { padding: space.sm },
  scrollContent: { paddingBottom: space.xxl },
  spinner: { marginTop: space.lg },
  note: { ...textBase, color: colors.muted, fontSize: typeScale.meta, padding: layout.gutter },
  error: { color: colors.statusError },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    paddingHorizontal: layout.gutter,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  rowText: { ...textBase, flex: 1, color: colors.text, fontSize: typeScale.meta },
  mark: { fontFamily: MONO, fontSize: typeScale.meta, fontWeight: "700", width: 14 },
  commit: {
    gap: 2,
    paddingHorizontal: layout.gutter,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  meta: { ...textBase, color: colors.muted, fontSize: 12 },
  sectionHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingRight: layout.gutter },
  section: {
    ...textBase,
    color: colors.muted,
    fontSize: 12,
    fontWeight: "600",
    textTransform: "uppercase",
    paddingHorizontal: layout.gutter,
    paddingTop: space.md,
    paddingBottom: space.xs,
  },
  sectionGap: { marginTop: space.md },
  link: { ...textBase, color: colors.accent, fontSize: typeScale.meta, paddingTop: space.md },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    paddingHorizontal: layout.gutter,
    paddingVertical: space.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  back: { ...textBase, color: colors.accent, fontSize: 16 },
  headerText: { flex: 1, minWidth: 0 },
  headerTitle: { ...textBase, color: colors.text, fontSize: typeScale.meta, fontWeight: "600" },
  headerSub: { ...textBase, color: colors.muted, fontSize: 12 },
  code: { flex: 1, backgroundColor: colors.bg, borderRadius: radius.sm },
  codeContent: { padding: space.sm },
  codeText: { fontFamily: MONO, fontSize: 12, lineHeight: 17, color: colors.text },
  add: { backgroundColor: "rgba(31, 189, 83, 0.18)" },
  del: { backgroundColor: "rgba(255, 104, 78, 0.18)" },
  skip: { color: colors.muted },
});
