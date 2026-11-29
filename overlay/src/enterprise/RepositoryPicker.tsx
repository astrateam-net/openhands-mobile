import React from "react";
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AgentServerError } from "../api/http";
import type { StoredConnection } from "../storage/connection-store";
import { colors, layout, radius, space, textBase, typeScale } from "../theme";
import {
  listGitConnections,
  searchRepositories,
  type GitConnection,
  type GitRepository,
  type RepositoryChoice,
} from "./api";

const SEARCH_DEBOUNCE_MS = 300;

/**
 * New conversation on Enterprise: pick the repository the sandbox clones, the
 * way Canvas's repository picker does, or start without one.
 */
export function RepositoryPicker({
  visible,
  connection,
  onPick,
  onClose,
}: {
  visible: boolean;
  connection: StoredConnection;
  onPick: (choice: RepositoryChoice | undefined) => void;
  onClose: () => void;
}) {
  const [connections, setConnections] = React.useState<GitConnection[] | null>(null);
  const [active, setActive] = React.useState<GitConnection | null>(null);
  const [query, setQuery] = React.useState("");
  const [repos, setRepos] = React.useState<GitRepository[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!visible || connections) return;
    listGitConnections(connection.host, connection.apiKey)
      .then((list) => {
        setConnections(list);
        setActive(list[0] ?? null);
      })
      .catch((caught: unknown) => {
        setConnections([]);
        setError(caught instanceof AgentServerError ? caught.message : "Could not load Git connections.");
      });
  }, [visible, connections, connection]);

  React.useEffect(() => {
    if (!visible || !active) return undefined;
    let cancelled = false;
    setLoading(true);
    const timer = setTimeout(() => {
      searchRepositories(connection.host, connection.apiKey, active, query)
        .then((items) => {
          if (!cancelled) {
            setRepos(items);
            setError(null);
          }
        })
        .catch((caught: unknown) => {
          if (!cancelled) {
            setRepos([]);
            setError(caught instanceof AgentServerError ? caught.message : "Could not search repositories.");
          }
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [visible, active, query, connection]);

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
        <View style={styles.header}>
          <Text style={styles.title}>New conversation</Text>
          <Pressable onPress={onClose} accessibilityRole="button" hitSlop={12}>
            <Text style={styles.link}>Cancel</Text>
          </Pressable>
        </View>

        {connections && connections.length > 1 ? (
          <View style={styles.chips}>
            {connections.map((item) => (
              <Pressable
                key={`${item.provider}:${item.id ?? "default"}`}
                onPress={() => setActive(item)}
                style={[styles.chip, active === item && styles.chipOn]}
              >
                <Text style={[styles.chipText, active === item && styles.chipTextOn]}>{item.title}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}

        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search repositories"
          placeholderTextColor={colors.muted}
          style={styles.search}
          autoCapitalize="none"
          autoCorrect={false}
          clearButtonMode="while-editing"
        />

        {error ? <Text style={styles.error}>{error}</Text> : null}
        {connections && connections.length === 0 && !error ? (
          <Text style={styles.empty}>
            No Git connection. Connect one in Canvas under Settings → Integrations.
          </Text>
        ) : null}

        <FlatList
          data={repos}
          keyExtractor={(item) => `${item.provider}:${item.id}`}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.list}
          ListHeaderComponent={
            <Pressable style={styles.row} onPress={() => onPick(undefined)}>
              <Text style={styles.rowTitle}>No repository</Text>
              <Text style={styles.rowMeta}>Empty workspace</Text>
            </Pressable>
          }
          ListFooterComponent={loading ? <ActivityIndicator style={styles.spinner} color={colors.accent} /> : undefined}
          renderItem={({ item }) => (
            <Pressable
              style={styles.row}
              onPress={() => onPick({ repository: item, connectionId: active?.id ?? null })}
            >
              <Text style={styles.rowTitle} numberOfLines={1}>
                {item.fullName}
              </Text>
              {item.mainBranch ? <Text style={styles.rowMeta}>{item.mainBranch}</Text> : null}
            </Pressable>
          )}
        />
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: layout.gutter,
    paddingVertical: space.md,
  },
  title: { ...textBase, color: colors.text, fontSize: typeScale.title, fontWeight: "600" },
  link: { ...textBase, color: colors.accent, fontSize: 16 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space.sm, paddingHorizontal: layout.gutter, paddingBottom: space.sm },
  chip: {
    paddingHorizontal: space.md,
    paddingVertical: 6,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipOn: { backgroundColor: colors.surface },
  chipText: { ...textBase, color: colors.muted, fontSize: typeScale.meta },
  chipTextOn: { color: colors.text, fontWeight: "600" },
  search: {
    ...textBase,
    marginHorizontal: layout.gutter,
    marginBottom: space.sm,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.md,
    color: colors.text,
    paddingHorizontal: space.md,
    paddingVertical: 10,
    fontSize: 16,
  },
  error: { ...textBase, color: colors.statusError, fontSize: typeScale.meta, paddingHorizontal: layout.gutter },
  empty: { ...textBase, color: colors.muted, fontSize: typeScale.meta, paddingHorizontal: layout.gutter },
  list: { paddingBottom: space.xxl },
  row: {
    paddingHorizontal: layout.gutter,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    gap: 2,
  },
  rowTitle: { ...textBase, color: colors.text, fontSize: 16 },
  rowMeta: { ...textBase, color: colors.muted, fontSize: typeScale.meta },
  spinner: { marginTop: space.lg },
});
