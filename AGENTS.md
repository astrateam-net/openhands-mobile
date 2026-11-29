# openhands-mobile

OpenHands Mobile (Expo / React Native) built for OpenHands Enterprise. Upstream
is `lib/openhands-mobile` (submodule, pinned commit). We change it only through
`patches/` (quilt) and `overlay/`. See README.md for the layout and tasks.

## Rules

- Never commit edits made directly under `lib/openhands-mobile/`. An edit to a
  file upstream has goes into a patch (`quilt add` before editing, `quilt refresh`
  after). A new file goes into `overlay/<same path>`. `mise run owner <path>`
  says which.
- A path belongs to exactly one owner: upstream, a patch, or the overlay
  (`mise run overlay --check`).
- Patch names describe the capability, not the position. The order lives in
  `patches/series` only.
- Every patch header has: a title line; the gap; `At <rev>` with the cause at the
  pinned commit; the fix, naming files and functions; `To test`. The series gate
  checks the parts it can.
- Keep patches small. Logic goes in overlay modules; the patch only wires them in.
- `.quiltrc` is in the repo (reached through `QUILTRC` in mise.toml) so the diffs
  are byte-stable. Run quilt through `mise run`/`mise x`, or export `QUILTRC`.
- Before pushing: `mise run check` (series gate, then `tsc` on the assembled
  tree, then shell lint).

## Contracts the overlay relies on

Checked against Enterprise `1.100.0` and agent-server `1.63.1`.

- Auth: Enterprise reads the user's API key from `X-Session-API-Key`
  (`server/auth/saas_user_auth.py`, `get_api_key_from_header`), the header
  upstream's client already sends.
- Sign-in: `POST /oauth/device/authorize`, then `POST /oauth/device/token`
  (form `device_code`) returns the per-device API key as `access_token`.
- Conversations: `GET /api/v1/app-conversations/search`, `GET
  /api/v1/app-conversations?ids=`, `POST /api/v1/app-conversations` → start task,
  `GET /api/v1/app-conversations/start-tasks?ids=` until `READY`.
- Sandbox: `POST /api/v1/sandboxes/{id}/resume` (idempotent); the agent-server
  host is `conversation_url` up to `/api/conversations`, and the key is
  `session_api_key`.
- History: `GET /api/v1/conversation/{id}/events/search`, which works while the sandbox is paused.
- Live: the sandbox's legacy `/sockets/events/{id}` with the auth frame.
