import type { ConfigContext, ExpoConfig } from "expo/config";

// Expo reads app.json first and hands it here as `config`, so upstream's app.json
// stays untouched and only our identity is layered on. Values come from mise.toml
// [env], overridable in mise.local.toml.
//
//   OHM_IOS_BUNDLE_ID    bundle id under our Apple team (upstream's is OpenHands')
//   APPLE_TEAM_ID        signing team for `expo run:ios --device` and prebuild
//   EAS_PROJECT_ID       from `eas init`; only EAS builds need it
//   OHM_EAS_OWNER        the Expo account that owns that project
//
// `eas init` writes both into app.json; that edit is reverted, since app.json is
// upstream's and these come from here.
//
// The Enterprise host prefilled on the sign-in screen is EXPO_PUBLIC_ENTERPRISE_HOST,
// which Metro inlines into the bundle; it is not part of this config.

export default ({ config }: ConfigContext): ExpoConfig => {
  const env = process.env;
  const extra = { ...(config.extra ?? {}) };
  if (env.EAS_PROJECT_ID) {
    extra.eas = { ...(extra.eas ?? {}), projectId: env.EAS_PROJECT_ID };
  }

  // SDK 58 configures the status bar through its config plugin (`expo install
  // --check` asks for it); upstream's app.json predates that.
  const plugins = [...(config.plugins ?? [])];
  const named = (entry: unknown) => (Array.isArray(entry) ? entry[0] : entry);
  if (!plugins.some((entry) => named(entry) === "expo-status-bar")) {
    plugins.push("expo-status-bar");
  }

  return {
    ...config,
    plugins,
    ...(env.OHM_EAS_OWNER ? { owner: env.OHM_EAS_OWNER } : {}),
    name: config.name ?? "OpenHands",
    slug: config.slug ?? "openhands-mobile",
    ios: {
      ...config.ios,
      bundleIdentifier: env.OHM_IOS_BUNDLE_ID ?? config.ios?.bundleIdentifier,
      // Only standard HTTPS/TLS: exempt from export documentation, so TestFlight
      // and the App Store skip the encryption question.
      infoPlist: { ...(config.ios?.infoPlist ?? {}), ITSAppUsesNonExemptEncryption: false },
      ...(env.APPLE_TEAM_ID ? { appleTeamId: env.APPLE_TEAM_ID } : {}),
    },
    extra,
  };
};
