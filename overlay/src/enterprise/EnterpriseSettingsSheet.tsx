import React from "react";
import { ActivityIndicator, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AgentServerError, isRecord, request } from "../api/http";
import type { StoredConnection } from "../storage/connection-store";
import { colors, layout, radius, space, textBase, typeScale } from "../theme";
import { ToggleSwitch } from "../ui/toggle-switch";

type Loose = Record<string, unknown>;

/**
 * `confirmation_mode` belongs to ConversationSettings (SDK settings/model.py);
 * Canvas's Verification page edits it there (routes/verification-settings.tsx).
 * The cloud answer may carry it nested or flat.
 */
function confirmationModeOf(settings: Loose): boolean {
  const conversation = isRecord(settings.conversation_settings) ? settings.conversation_settings : {};
  const value = conversation.confirmation_mode ?? settings.confirmation_mode;
  return value === true;
}

/**
 * The settings gear on Enterprise: the account, Confirmation Mode, a way into
 * the full settings in Canvas, and sign-out.
 */
export function EnterpriseSettingsSheet({
  visible,
  connection,
  onClose,
  onSignOut,
}: {
  visible: boolean;
  connection: StoredConnection;
  onClose: () => void;
  onSignOut: () => void;
}) {
  const [confirmation, setConfirmation] = React.useState<boolean | null>(null);
  const [email, setEmail] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!visible) return;
    setError(null);
    request<Loose>(connection.host, connection.apiKey, "/api/v1/settings")
      .then((settings) => {
        setConfirmation(confirmationModeOf(settings));
        setEmail(typeof settings.email === "string" ? settings.email : null);
      })
      .catch((caught: unknown) =>
        setError(caught instanceof AgentServerError ? caught.message : "Could not load settings."),
      );
  }, [visible, connection]);

  const toggleConfirmation = async (next: boolean) => {
    const previous = confirmation;
    setConfirmation(next);
    setSaving(true);
    setError(null);
    try {
      await request(connection.host, connection.apiKey, "/api/v1/settings", {
        method: "POST",
        body: JSON.stringify({ conversation_settings_diff: { confirmation_mode: next } }),
      });
    } catch (caught) {
      setConfirmation(previous);
      setError(caught instanceof AgentServerError ? caught.message : "Could not save.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
        <View style={styles.header}>
          <Text style={styles.title}>Settings</Text>
          <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button">
            <Text style={styles.link}>Done</Text>
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={styles.body}>
          <Text style={styles.section}>Account</Text>
          <View style={styles.card}>
            <Text style={styles.value}>{email ?? connection.name}</Text>
            <Text style={styles.meta}>{connection.host}</Text>
          </View>

          <Text style={styles.section}>Verification</Text>
          <View style={[styles.card, styles.rowCard]}>
            <View style={styles.rowText}>
              <Text style={styles.value}>Confirmation Mode</Text>
              <Text style={styles.meta}>Ask before the agent runs risky actions. Applies to new conversations.</Text>
            </View>
            {confirmation === null ? (
              <ActivityIndicator color={colors.accent} />
            ) : (
              <ToggleSwitch
                value={confirmation}
                onValueChange={(next) => void toggleConfirmation(next)}
                disabled={saving}
                accessibilityLabel="Confirmation Mode"
              />
            )}
          </View>
          {error ? <Text style={styles.error}>{error}</Text> : null}

          <Pressable style={styles.card} onPress={() => void Linking.openURL(`${connection.host}/canvas/settings`)}>
            <Text style={styles.value}>All settings in Canvas</Text>
            <Text style={styles.meta}>Models, agent profiles, integrations, API keys</Text>
          </Pressable>

          <Pressable style={[styles.card, styles.signOut]} onPress={onSignOut} accessibilityRole="button">
            <Text style={styles.signOutText}>Sign out</Text>
          </Pressable>
        </ScrollView>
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
  body: { paddingHorizontal: layout.gutter, paddingBottom: space.xxl, gap: space.sm },
  section: {
    ...textBase,
    color: colors.muted,
    fontSize: 12,
    fontWeight: "600",
    textTransform: "uppercase",
    marginTop: space.md,
  },
  card: {
    gap: 2,
    padding: space.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  rowCard: { flexDirection: "row", alignItems: "center", gap: space.md },
  rowText: { flex: 1, gap: 2 },
  value: { ...textBase, color: colors.text, fontSize: 16 },
  meta: { ...textBase, color: colors.muted, fontSize: typeScale.meta, lineHeight: 18 },
  error: { ...textBase, color: colors.statusError, fontSize: typeScale.meta },
  signOut: { marginTop: space.lg, alignItems: "center" },
  signOutText: { ...textBase, color: colors.statusError, fontSize: 16, fontWeight: "600" },
});
