import React from "react";
import { FlatList, Pressable, RefreshControl, SectionList, StyleSheet, Text, View } from "react-native";
import type { ConversationSummary } from "../api/types";
import { colors, layout, space, textBase, typeScale } from "../theme";
import { ConversationRow } from "../ui/conversation-row";
import { PlusIcon } from "../ui/icons";
import { SearchField } from "../ui/search-field";
import { SegmentedControl } from "../ui/segmented-control";
import type { RepositoryChoice } from "./api";
import {
  groupByRepository,
  isActive,
  matchesQuery,
  recent,
  type ConversationView,
  type RepositoryGroup,
} from "./conversation-views";

const VIEWS: { id: ConversationView; label: string }[] = [
  { id: "repository", label: "Repos" },
  { id: "recent", label: "Recent" },
  { id: "active", label: "Active" },
];

/** A new conversation in a group's repository; the server clones its default branch. */
function launchFor(group: RepositoryGroup): RepositoryChoice | null {
  const sample = group.conversations[0];
  if (!group.repository || !sample?.gitProvider) return null;
  return {
    repository: { id: group.repository, fullName: group.repository, provider: sample.gitProvider, mainBranch: null },
    connectionId: sample.gitProviderId,
  };
}

/**
 * The Enterprise conversation list: search, then the views Canvas has — by
 * repository (collapsible groups with "+" for a new chat there), recent, active.
 */
export function EnterpriseConversationList({
  items,
  activeId,
  refreshing,
  onRefresh,
  onOpen,
  onNewInRepository,
}: {
  items: ConversationSummary[];
  activeId: string | null;
  refreshing: boolean;
  onRefresh: () => void;
  onOpen: (item: ConversationSummary) => void;
  onNewInRepository: (choice: RepositoryChoice) => void;
}) {
  const [view, setView] = React.useState<ConversationView>("repository");
  const [query, setQuery] = React.useState("");
  const [collapsed, setCollapsed] = React.useState<Set<string>>(() => new Set());

  const filtered = React.useMemo(() => items.filter((item) => matchesQuery(item, query)), [items, query]);
  const groups = React.useMemo(() => groupByRepository(filtered), [filtered]);
  const flat = React.useMemo(
    () => (view === "active" ? recent(filtered).filter(isActive) : recent(filtered)),
    [filtered, view],
  );

  const refresh = <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />;
  const renderRow = ({ item }: { item: ConversationSummary }) => (
    <ConversationRow item={item} active={item.id === activeId} onPress={() => onOpen(item)} />
  );
  const empty = (
    <Text style={styles.empty}>
      {query ? "Nothing matches." : view === "active" ? "No conversation has a running sandbox." : "No conversations yet."}
    </Text>
  );

  return (
    <View style={styles.wrap}>
      <View style={styles.controls}>
        <SearchField value={query} onChangeText={setQuery} placeholder="Search conversations or repositories" />
        <SegmentedControl value={view} options={VIEWS} onChange={setView} />
      </View>

      {view === "repository" ? (
        <SectionList
          sections={groups.map((group) => ({
            group,
            data: collapsed.has(group.id) ? [] : group.conversations,
          }))}
          keyExtractor={(item) => item.id}
          refreshControl={refresh}
          stickySectionHeadersEnabled={false}
          contentContainerStyle={styles.list}
          ListEmptyComponent={empty}
          renderSectionHeader={({ section }) => {
            const { group } = section;
            const launch = launchFor(group);
            const isCollapsed = collapsed.has(group.id);
            return (
              <View style={styles.groupHeader}>
                <Pressable
                  style={styles.groupTitleArea}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: !isCollapsed }}
                  onPress={() =>
                    setCollapsed((current) => {
                      const next = new Set(current);
                      if (next.has(group.id)) next.delete(group.id);
                      else next.add(group.id);
                      return next;
                    })
                  }
                >
                  <Text style={styles.chevron}>{isCollapsed ? "▸" : "▾"}</Text>
                  <View style={styles.groupText}>
                    <Text style={styles.groupLabel} numberOfLines={1}>
                      {group.label}
                    </Text>
                    {group.repository && group.repository !== group.label ? (
                      <Text style={styles.groupPath} numberOfLines={1}>
                        {group.repository}
                      </Text>
                    ) : null}
                  </View>
                  <Text style={styles.count}>{group.conversations.length}</Text>
                </Pressable>
                {launch ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`New chat in ${group.label}`}
                    hitSlop={10}
                    onPress={() => onNewInRepository(launch)}
                    style={styles.plus}
                  >
                    <PlusIcon />
                  </Pressable>
                ) : null}
              </View>
            );
          }}
          renderItem={renderRow}
        />
      ) : (
        <FlatList
          data={flat}
          keyExtractor={(item) => item.id}
          refreshControl={refresh}
          contentContainerStyle={styles.list}
          ListEmptyComponent={empty}
          renderItem={renderRow}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, minHeight: 0 },
  controls: { gap: space.sm, paddingHorizontal: layout.gutter, paddingBottom: space.sm },
  list: { paddingBottom: space.lg },
  groupHeader: {
    flexDirection: "row",
    alignItems: "center",
    paddingLeft: layout.gutter,
    paddingRight: layout.gutter,
    paddingTop: space.md,
    paddingBottom: 4,
    gap: space.sm,
  },
  groupTitleArea: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: space.sm },
  chevron: { ...textBase, color: colors.muted, fontSize: typeScale.meta, width: 12 },
  groupText: { flex: 1, minWidth: 0 },
  groupLabel: { ...textBase, color: colors.text, fontSize: typeScale.meta, fontWeight: "600" },
  groupPath: { ...textBase, color: colors.muted, fontSize: 11 },
  count: { ...textBase, color: colors.muted, fontSize: typeScale.meta },
  plus: { padding: 4 },
  empty: {
    ...textBase,
    color: colors.muted,
    textAlign: "center",
    marginTop: space.xl,
    fontSize: typeScale.meta,
    paddingHorizontal: layout.gutter,
  },
});
