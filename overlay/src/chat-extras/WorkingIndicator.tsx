import React from "react";
import { Animated, Pressable, StyleSheet, Text, View } from "react-native";
import { AgentServerError } from "../api/http";
import type { AgentEvent } from "../api/types";
import { colors, radius, space, textBase, typeScale } from "../theme";
import { interruptConversation, isWorking, workingLabel } from "./progress";

function Dots() {
  const phases = React.useRef([0, 1, 2].map(() => new Animated.Value(0.3))).current;
  React.useEffect(() => {
    const loop = Animated.loop(
      Animated.stagger(
        160,
        phases.map((value) =>
          Animated.sequence([
            Animated.timing(value, { toValue: 1, duration: 320, useNativeDriver: true }),
            Animated.timing(value, { toValue: 0.3, duration: 320, useNativeDriver: true }),
          ]),
        ),
      ),
    );
    loop.start();
    return () => loop.stop();
  }, [phases]);
  return (
    <View style={styles.dots}>
      {phases.map((opacity, i) => (
        <Animated.View key={i} style={[styles.dot, { opacity }]} />
      ))}
    </View>
  );
}

/**
 * The last row of the transcript while the agent works: what it is doing, with
 * Stop. Hidden when it is idle, finished or waiting for confirmation (the
 * approval card covers that).
 */
export function WorkingIndicator({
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
  const [stopping, setStopping] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const working = isWorking(events, executionStatus);

  React.useEffect(() => {
    if (!working) setStopping(false);
  }, [working]);

  if (!working) return null;

  const stop = async () => {
    if (!endpoint || stopping) return;
    setStopping(true);
    setError(null);
    try {
      await interruptConversation(endpoint, conversationId);
    } catch (caught) {
      setStopping(false);
      setError(caught instanceof AgentServerError ? caught.message : "Could not stop the agent.");
    }
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        <Dots />
        <Text style={styles.label} numberOfLines={1}>
          {stopping ? "Stopping" : workingLabel(events)}…
        </Text>
        {endpoint && (executionStatus ?? "").toLowerCase() === "running" ? (
          <Pressable
            onPress={() => void stop()}
            disabled={stopping}
            accessibilityRole="button"
            accessibilityLabel="Stop the agent"
            hitSlop={10}
            style={({ pressed }) => [styles.stop, (pressed || stopping) && styles.pressed]}
          >
            <View style={styles.stopSquare} />
            <Text style={styles.stopText}>Stop</Text>
          </Pressable>
        ) : null}
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: space.lg, gap: 4 },
  row: { flexDirection: "row", alignItems: "center", gap: space.sm },
  dots: { flexDirection: "row", gap: 4, width: 26 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.text },
  label: { ...textBase, flex: 1, color: colors.muted, fontSize: typeScale.meta },
  stop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: space.md,
    paddingVertical: 6,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.border,
  },
  pressed: { opacity: 0.6 },
  stopSquare: { width: 8, height: 8, borderRadius: 2, backgroundColor: colors.text },
  stopText: { ...textBase, color: colors.text, fontSize: typeScale.meta, fontWeight: "600" },
  error: { ...textBase, color: colors.statusError, fontSize: typeScale.meta },
});
