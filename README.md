# openhands-mobile

[OpenHands Mobile](https://github.com/OpenHands/openhands-mobile) for **OpenHands Enterprise**.
iOS first.

Upstream's app connects to one agent-server with a host and session key. This
build adds an Enterprise connection: sign in with the server's SSO via the OAuth
device flow, list your Enterprise conversations, and chat with each one in its
own sandbox, which is resumed when it is paused. The direct agent-server path
still works.

## Layout

Upstream is not forked. It is pinned and changed in two ways that never overlap:

| Path | What |
| --- | --- |
| `lib/openhands-mobile/` | Upstream as a git submodule, pinned to a commit on `main` (upstream cuts no tags) |
| `patches/` | quilt series: changes to files that exist upstream. `patches/series` is the apply order |
| `overlay/` | Files upstream does not have. `overlay/<path>` is copied to `lib/openhands-mobile/<path>` |

Every patch header says what was missing, the cause at the pinned commit, the
fix and how to test it. A file belongs to a patch or to the overlay, never both
(`mise run owner <path>` says which).

| Patch | What it does |
| --- | --- |
| `expo-sdk-58` | Expo SDK 58 / React Native 0.88: the scene life cycle iOS 27 requires (SDK 57 builds crash at launch) |
| `enterprise-sign-in` | The connect screen signs in to Enterprise; a connection records its kind |
| `enterprise-conversations` | The list and New Chat go through the connection's backend |
| `enterprise-chat` | History from the app server; socket and messages to the conversation's sandbox; live state in the header |

| Overlay | What it does |
| --- | --- |
| `app.config.ts` | Our bundle id, Apple team, EAS project and the status-bar plugin on top of upstream's `app.json` |
| `src/enterprise/api.ts` | Enterprise app server client: device flow, conversations, start tasks, sandbox resume, events |
| `src/enterprise/backend.ts` | One call per screen action, picking agent-server or Enterprise |
| `src/enterprise/use-sandbox-endpoint.ts` | The live endpoint of a conversation, waiting for its sandbox |
| `src/enterprise/EnterpriseSignIn.tsx` | The sign-in block on the connect screen |

## Setup

```bash
brew install quilt          # not in the mise registry
mise install                # node, cocoapods, eas-cli, bats, linters
git submodule update --init
mise run up                 # apply the series, copy the overlay
```

Xcode comes from the App Store. Put your Apple team in `mise.local.toml` (gitignored):

```toml
[env]
APPLE_TEAM_ID = "ABCDE12345"      # developer.apple.com → Membership
# EAS_PROJECT_ID = "…"            # after `npx eas init` in lib/openhands-mobile
# OHM_IOS_BUNDLE_ID = "…"         # default net.astrateam.openhands
# EXPO_PUBLIC_ENTERPRISE_HOST = "https://…"
```

## Run on an iPhone

```bash
xcrun devicectl list devices         # the phone's UDID
mise run ios:device <udid>           # debug build on that iPhone, Metro stays up
mise run ios:simulator    # same in the Simulator
mise run ios:build        # EAS ad-hoc build for the team's registered devices
```

The first device build registers the phone on the Apple team (Xcode does this
when it may update provisioning; the account must have accepted the current
Program License Agreement). The phone needs Developer Mode on. A debug build
loads its JavaScript from Metro on the Mac, so the phone must reach the Mac on
port 8081; Expo's launcher screen is part of the debug build only.

On first launch, tap **Sign in**. Safari opens the server's device page; sign in
there and approve the code shown on the phone. The app then lists your
conversations.

## Work on it

```bash
mise run owner src/screens/ChatScreen.tsx   # who owns a path
quilt push enterprise-chat.diff             # go to a patch
quilt add lib/openhands-mobile/<file>       # before editing a new file in it
quilt refresh                               # write the edit back to the patch
mise run check                              # series gate, typecheck, lint
mise run down                               # back to pristine upstream
```

New files go in `overlay/`, not in `lib/openhands-mobile/`.

## Upstream bumps

`.github/workflows/update.yaml` runs daily. When upstream `main` moves, it
restacks the series onto it and opens a draft PR. Locally: `mise run bump` (tip
of `main`) or `REF=<sha> mise run bump`. If a patch stops applying, run
`quilt push -f`, fix the `*.rej` hunks, `quilt refresh`, then
`CONTINUE=1 mise run bump`.
