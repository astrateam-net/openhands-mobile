import React from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { AgentServerError } from "../api/http";
import type { AgentEvent } from "../api/types";
import { getActionDetails, getActionTitle } from "../chat/event-content";
import { colors, layout, radius, space, textBase, typeScale } from "../theme";
import { isPressHot, pressWebProps } from "../ui/press-style";
import { pendingActions, respondToConfirmation, WAITING_FOR_CONFIRMATION } from "./confirmation";

const DETAILS_MAX = 600;

function riskOf(event: AgentEvent): string {
  return (event.security_risk ?? "").toUpperCase();
}

/**
 * Shown above the composer while the agent waits for confirmation: what it
 * wants to run, the risk the analyzer gave it, and Reject / Approve.
 */
export function ConfirmationBar({
  events,
  executionStatus,
  endpoint,
  conversationId,
}: {
  events: AgentEvent[];
  executionStatus: string | null;
  endpoint: { host: string; apiKey: string } | null;
  conversationId: string;
}) {
  const pending = React.useMemo(() => pendingActions(events), [events]);
  const newest = pending[pending.length - 1]?.id ?? null;
  // The answer is per batch: hide it once sent, until the agent proposes more.
  const [answeredFor, setAnsweredFor] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState<"accept" | "reject" | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const waiting = executionStatus?.toLowerCase() === WAITING_FOR_CONFIRMATION;
  if (!waiting || pending.length === 0 || answeredFor === newest) return null;

  const answer = async (accept: boolean) => {
    if (!endpoint || busy) return;
    setBusy(accept ? "accept" : "reject");
    setError(null);
    try {
      await respondToConfirmation(endpoint.host, endpoint.apiKey, conversationId, accept);
      setAnsweredFor(newest);
    } catch (caught) {
      setError(caught instanceof AgentServerError ? caught.message : "Could not send the answer.");
    } finally {
      setBusy(null);
    }
  };

  const highRisk = pending.some((event) => riskOf(event) === "HIGH");

  return (
    <View style={styles.wrap}>
      <View style={[styles.card, highRisk && styles.cardHigh]}>
        <Text style={styles.heading}>
          {pending.length === 1 ? "The agent wants to run this" : `The agent wants to run ${pending.length} actions`}
        </Text>
        <ScrollView style={styles.list} contentContainerStyle={styles.listContent}>
          {pending.map((event) => {
            const risk = riskOf(event);
            const details = getActionDetails(event).trim();
            return (
              <View key={event.id} style={styles.item}>
                <View style={styles.itemHead}>
                  <Text style={styles.itemTitle} numberOfLines={2}>
                    {getActionTitle(event)}
                  </Text>
                  {risk && risk !== "UNKNOWN" ? (
                    <Text style={[styles.risk, risk === "HIGH" && styles.riskHigh]}>{risk.toLowerCase()} risk</Text>
                  ) : null}
                </View>
                {details ? (
                  <Text style={styles.details} selectable>
                    {details.length > DETAILS_MAX ? `${details.slice(0, DETAILS_MAX)}…` : details}
                  </Text>
                ) : null}
              </View>
            );
          })}
        </ScrollView>
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <View style={styles.buttons}>
          <Pressable
            {...pressWebProps("surface")}
            accessibilityRole="button"
            disabled={!endpoint || busy !== null}
            onPress={() => void answer(false)}
            style={(state) => [styles.button, styles.reject, isPressHot(state) && styles.hot]}
          >
            {busy === "reject" ? (
              <ActivityIndicator color={colors.text} />
            ) : (
              <Text style={styles.rejectText}>Reject</Text>
            )}
          </Pressable>
          <Pressable
            {...pressWebProps("accent")}
            accessibilityRole="button"
            disabled={!endpoint || busy !== null}
            onPress={() => void answer(true)}
            style={(state) => [styles.button, styles.approve, isPressHot(state) && styles.hot]}
          >
            {busy === "accept" ? (
              <ActivityIndicator color={colors.accentForeground} />
            ) : (
              <Text style={styles.approveText}>Approve</Text>
            )}
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: layout.gutter, paddingBottom: space.sm },
  card: {
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  cardHigh: { borderColor: colors.statusError },
  heading: { ...textBase, color: colors.text, fontSize: typeScale.title, fontWeight: "600" },
  list: { maxHeight: 220 },
  listContent: { gap: space.sm },
  item: { gap: 4 },
  itemHead: { flexDirection: "row", alignItems: "center", gap: space.sm },
  itemTitle: { ...textBase, flex: 1, color: colors.text, fontSize: typeScale.meta, fontWeight: "600" },
  risk: { ...textBase, color: colors.muted, fontSize: typeScale.meta },
  riskHigh: { color: colors.statusError, fontWeight: "600" },
  details: {
    ...textBase,
    color: colors.muted,
    fontSize: typeScale.meta,
    fontFamily: "Menlo",
    lineHeight: 18,
  },
  error: { ...textBase, color: colors.statusError, fontSize: typeScale.meta },
  buttons: { flexDirection: "row", gap: space.sm },
  button: { flex: 1, minHeight: 44, borderRadius: radius.md, alignItems: "center", justifyContent: "center" },
  reject: { borderWidth: 1, borderColor: colors.border },
  approve: { backgroundColor: colors.accent },
  hot: { opacity: 0.85 },
  rejectText: { ...textBase, color: colors.text, fontSize: 16, fontWeight: "600" },
  approveText: { ...textBase, color: colors.accentForeground, fontSize: 16, fontWeight: "600" },
});
