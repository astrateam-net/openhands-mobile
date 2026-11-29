import React from "react";
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { AgentServerError, normalizeHost } from "../api/http";
import { saveConnection, type StoredConnection } from "../storage/connection-store";
import { colors, radius, space, textBase } from "../theme";
import { isPressHot, pressWebProps } from "../ui/press-style";
import { pollDeviceToken, searchAppConversations, startDeviceAuthorization } from "./api";

const DEFAULT_HOST = process.env.EXPO_PUBLIC_ENTERPRISE_HOST ?? "";

function hostLabel(host: string): string {
  try {
    return new URL(host).hostname;
  } catch {
    return "OpenHands Enterprise";
  }
}

/**
 * Sign in to OpenHands Enterprise with the device flow: the phone gets a code,
 * the browser signs in with the server's SSO and approves it, and the phone
 * receives an API key for this device. No key is typed or scanned.
 */
export function EnterpriseSignIn({ onConnected }: { onConnected: (connection: StoredConnection) => void }) {
  const [host, setHost] = React.useState(DEFAULT_HOST);
  const [userCode, setUserCode] = React.useState<string | null>(null);
  const [verifyUrl, setVerifyUrl] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const signalRef = React.useRef<{ cancelled: boolean } | null>(null);

  React.useEffect(
    () => () => {
      if (signalRef.current) signalRef.current.cancelled = true;
    },
    [],
  );

  const onSignIn = async () => {
    const base = normalizeHost(host.trim().replace(/^http:\/\//i, "https://"));
    if (!base) {
      setError("Enter the Enterprise address, for example https://openhands.example.com");
      return;
    }
    setError(null);
    setBusy(true);
    const signal = { cancelled: false };
    signalRef.current = signal;
    try {
      const authorization = await startDeviceAuthorization(base);
      setUserCode(authorization.userCode);
      setVerifyUrl(authorization.verificationUriComplete);
      await Linking.openURL(authorization.verificationUriComplete);
      const apiKey = await pollDeviceToken(base, authorization, signal);
      // Proves the key before it is stored.
      await searchAppConversations(base, apiKey, { limit: 1 });
      const connection = await saveConnection({
        name: hostLabel(base),
        host: base,
        apiKey,
        kind: "enterprise",
      });
      onConnected(connection);
    } catch (caught) {
      if (!signal.cancelled) {
        console.warn("Enterprise sign-in failed", caught);
        setError(
          caught instanceof AgentServerError || caught instanceof Error
            ? caught.message
            : "Could not sign in.",
        );
      }
    } finally {
      if (signalRef.current === signal) signalRef.current = null;
      setBusy(false);
      setUserCode(null);
      setVerifyUrl(null);
    }
  };

  const onCancel = () => {
    if (signalRef.current) signalRef.current.cancelled = true;
  };

  return (
    <View style={styles.box}>
      <Text style={styles.label}>OpenHands Enterprise</Text>
      <TextInput
        value={host}
        onChangeText={setHost}
        placeholder="https://openhands.example.com"
        placeholderTextColor={colors.muted}
        style={styles.input}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        editable={!busy}
      />

      {userCode ? (
        <View style={styles.code}>
          <Text style={styles.copy}>Approve this code in the browser:</Text>
          <Text style={styles.codeText} selectable>
            {userCode}
          </Text>
          <View style={styles.row}>
            <ActivityIndicator color={colors.accent} />
            <Text style={styles.copy}>Waiting for approval…</Text>
          </View>
          <View style={styles.row}>
            {verifyUrl ? (
              <Pressable onPress={() => void Linking.openURL(verifyUrl)}>
                <Text style={styles.link}>Open browser again</Text>
              </Pressable>
            ) : null}
            <Pressable onPress={onCancel}>
              <Text style={styles.link}>Cancel</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {error ? <Text style={styles.error}>{error}</Text> : null}

      {!userCode ? (
        <Pressable
          {...pressWebProps("accent")}
          onPress={() => void onSignIn()}
          disabled={busy}
          style={(state) => [styles.button, !busy && isPressHot(state) && styles.hot, busy && styles.disabled]}
        >
          {busy ? (
            <ActivityIndicator color={colors.accentForeground} />
          ) : (
            <Text style={styles.buttonText}>Sign in</Text>
          )}
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: space.sm, marginBottom: space.lg },
  label: { ...textBase, color: colors.muted, fontSize: 13, marginTop: space.xs },
  input: {
    ...textBase,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.md,
    color: colors.text,
    paddingHorizontal: space.md,
    paddingVertical: 12,
    fontSize: 16,
  },
  code: {
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.md,
    borderColor: colors.border,
    borderWidth: 1,
    backgroundColor: colors.surface,
  },
  codeText: { ...textBase, color: colors.text, fontSize: 28, fontWeight: "600", letterSpacing: 4 },
  row: { flexDirection: "row", alignItems: "center", gap: space.md },
  copy: { ...textBase, color: colors.muted, fontSize: 15, lineHeight: 22 },
  link: { ...textBase, color: colors.accent, fontSize: 15, fontWeight: "600" },
  error: { ...textBase, color: colors.danger, fontSize: 14 },
  button: {
    backgroundColor: colors.accent,
    borderRadius: radius.md,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  hot: { opacity: 0.85 },
  disabled: { opacity: 0.6 },
  buttonText: { ...textBase, color: colors.accentForeground, fontSize: 16, fontWeight: "600" },
});
