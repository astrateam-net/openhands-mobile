import type { ConfigContext, ExpoConfig } from "expo/config";

// Expo reads app.json first and hands it here as `config`, so upstream's app.json
// stays untouched and only our identity is layered on. Values come from mise.toml
// [env], overridable in mise.local.toml.
//
//   OHM_IOS_BUNDLE_ID    bundle id under our Apple team (upstream's is OpenHands')
//   APPLE_TEAM_ID        signing team for `expo run:ios --device` and prebuild
//   EAS_PROJECT_ID       from `npx eas init`; only EAS builds need it
//
// The Enterprise host prefilled on the sign-in screen is EXPO_PUBLIC_ENTERPRISE_HOST,
// which Metro inlines into the bundle; it is not part of this config.

export default ({ config }: ConfigContext): ExpoConfig => {
  const env = process.env;
  const extra = { ...(config.extra ?? {}) };
  if (env.EAS_PROJECT_ID) {
    extra.eas = { ...(extra.eas ?? {}), projectId: env.EAS_PROJECT_ID };
  }

  return {
    ...config,
    name: config.name ?? "OpenHands",
    slug: config.slug ?? "openhands-mobile",
    ios: {
      ...config.ios,
      bundleIdentifier: env.OHM_IOS_BUNDLE_ID ?? config.ios?.bundleIdentifier,
      ...(env.APPLE_TEAM_ID ? { appleTeamId: env.APPLE_TEAM_ID } : {}),
    },
    extra,
  };
};
