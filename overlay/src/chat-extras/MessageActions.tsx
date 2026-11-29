import * as Clipboard from "expo-clipboard";
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { formatTimeDelta } from "../lib/format-time-delta";
import { colors, radius, space, textBase, typeScale } from "../theme";

/** Copies `text` and reports it for a moment; the same for button and long-press. */
export function useCopy(text: string): { copied: boolean; copy: () => void } {
  const [copied, setCopied] = React.useState(false);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  React.useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const copy = React.useCallback(() => {
    void Clipboard.setStringAsync(text).then(() => {
      setCopied(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 1500);
    });
  }, [text]);
  return { copied, copy };
}

/** Canvas's copy control at the top right of an agent reply. */
export function CopyButton({ copied, onPress }: { copied: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={10}
      accessibilityRole="button"
      accessibilityLabel={copied ? "Copied" : "Copy message"}
      style={({ pressed }) => [styles.copy, pressed && styles.pressed]}
    >
      {copied ? (
        <Text style={styles.copiedText}>Copied</Text>
      ) : (
        <View style={styles.icon}>
          <View style={[styles.sheet, styles.back]} />
          <View style={[styles.sheet, styles.front]} />
        </View>
      )}
    </Pressable>
  );
}

/** "1 minute ago" under a message, as Canvas shows it. */
export function MessageTime({ at }: { at?: string }) {
  const delta = at ? formatTimeDelta(at) : "";
  return delta ? <Text style={styles.time}>{delta} ago</Text> : null;
}

const styles = StyleSheet.create({
  copy: {
    minWidth: 32,
    height: 28,
    paddingHorizontal: 6,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  pressed: { opacity: 0.6 },
  copiedText: { ...textBase, color: colors.statusSuccess, fontSize: 12, fontWeight: "600" },
  icon: { width: 14, height: 14 },
  sheet: { position: "absolute", width: 10, height: 10, borderRadius: 2, borderWidth: 1.5, borderColor: colors.text },
  back: { top: 0, left: 0 },
  front: { top: 4, left: 4, backgroundColor: colors.bg },
  time: { ...textBase, color: colors.muted, fontSize: 12, marginTop: space.xs },
});
