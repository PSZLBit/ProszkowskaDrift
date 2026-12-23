# Protocol (Version 2)

Status: Implemented
Last updated: 2026-12-23

Wire contract of the hosted platform (D-52, D-55, D-56, D-57, D-58, D-59, D-60,
D-61, D-63, D-65, D-72, D-74, [ADR-0006](../05-architecture-decisions/adr-0006-hosted-web-platform.md)).
It is implemented in `packages/protocol` (types, parsers, validators) and used by
`packages/room-core`, `apps/worker`, `packages/sdk`, `apps/host`, and
`apps/controller`. Protocol version 1 of the retired local system (Go server,
Godot game, Android tablets) is removed at the cutover (D-67); its history is in
the decision log. Changing a field or message requires updating this file and, for
breaking changes, bumping the protocol version.

## Transport and Endpoints

- WebSocket over TLS (`wss://`) to the Cloudflare Worker. JSON text frames,
  UTF-8. Maximum frame size: 4096 bytes, counted in UTF-8 bytes; a larger frame
  is rejected with `payload_too_large`. Custom payloads: 1024 bytes (see below).
- `POST /api/rooms` with `{"gameId": "<id>"}` → `201 {"code": "K7M2Q",
  "hostToken": "<random>"}`. Requires the gamemaster session cookie (D-54);
  rate-limited per account (10 per minute). Errors are `{"error": "<code>"}`:
  `401 auth_required`, `429 rate_limited`, `400 invalid_input`,
  `404 game_not_found`, and `403 forbidden` when the `Origin` header is not
  the Worker's own origin (D-58).
- Gamemaster sign-in (D-58, [runbook](gamemaster-accounts.md)):
  `GET /invite/<token>` (a usable invitation redirects to GitHub, otherwise an
  HTML `410` page), `GET /auth/github/start`, `GET /auth/github/callback`
  (sets `__Host-pd_session` and redirects to `/`; HTML `400`/`403`/`502`
  pages on failure), `GET /api/me` → `{"provider": "github", "email": "..."}`
  or `401`, `POST /auth/logout` → `204`, `DELETE /api/account` → `204` (or
  `401`). Logout and account deletion need the same-origin `Origin` header.
  The start, callback, and invitation routes answer `GET` only (`405`
  otherwise, also for `HEAD`) (D-59).
- Per-IP limit (D-59): every request to `/auth/*`, `/invite/*`, `/api/*`, and
  `/ws/host/*` counts against 60 per minute per client IP
  (`CF-Connecting-IP`); over the limit the answer is
  `429 {"error": "rate_limited"}`. `/ws/play/*` and static assets are not
  limited.
- Host socket: `/ws/host/<code>` (session cookie and same-origin `Origin`
  required, else `401` / `403`). The session is checked only at the upgrade:
  logout or account deletion does not close an open host socket (D-59).
  Controller socket: `/ws/play/<code>`. A request without a WebSocket upgrade
  is `426`; a malformed code is `404` before the upgrade. A well-formed code
  of a room that does not exist (never created or already ended) gets the
  upgrade, then `error room_not_found` and a close with `4000`
  `room_not_found`, because a browser cannot read the status of a refused
  upgrade (D-60).
- Protocol `close` effects send `error {code, message}` and then close the
  socket with status `4000` and the error code as the reason. Room end closes
  every socket with `1000` `room_ended`.
- Join page: `/j/<code>` (the QR code target), served by the Worker from the
  controller build under `/play/` (D-60); the page reads the code itself.
- Host page: `/`, served by the Worker from the host build under `/host/`
  (D-61), where GitHub sign-in lands. Both pages are revalidated on every
  visit (`Cache-Control: no-cache`).
- `ping` / `pong` text frames are answered by the Durable Object auto-response
  and are not routed to room logic.

## Envelope

Every message uses the same envelope, with `v: 2`:

```json
{"v": 2, "type": "input", "seq": 42, "data": {}}
```

- `v` must be exactly `2`; anything else (missing, `1`, `2.5`, `"2"`) is
  rejected with the fatal `protocol_mismatch`.
- `type` is a non-empty string. `data` is an object and defaults to `{}`.
  `seq`, when present, is a non-negative integer.
- Unknown envelope and data fields are ignored. Unknown types are dropped
  without an error frame.

## Host → Room

| Type | Data | Notes |
|------|------|-------|
| `resume` | `{hostToken}` | First message on every host socket; also after a reload |
| `select_game` | `{gameId}` | Only between rounds; controllers receive `game_changed`, or `welcome` when they move to another slot (D-72) |
| `host_command` | `{command, slot?}` | `start`, `pause`, `resume`, `reset`, `end`, `kick`; `slot` is required for `kick` and ignored otherwise |
| `phase` | `{phase, timeLeftMs?, roundId}` | Game-reported phase, forwarded to controllers; `ended` is denied; `ready` or `attract` with `roundId` 0 clears the round (D-63) |
| `to_player` | `{slot, payload}` | Game feedback for one player (task, score, state) |
| `broadcast` | `{payload}` | Game feedback for all players |

An unknown `host_command` command is answered with `host_denied` code
`not_authorized`.

## Room → Host

| Type | Data |
|------|------|
| `room_state` | `{code, gameId, phase, roundId, slots: [{slot, label, color, name?, connected, reserved}]}` — `reserved` while a player token holds the slot, connected or not (D-62) |
| `player_joined` / `player_left` | `{slot, label, color, name?}` / `{slot, reason}` |
| `input` | `{slot, seq, axes: {id: number}, buttons: {id: boolean}}` |
| `custom` | `{slot, payload}` |
| `host_command` | `{command, slot?, roundId?}` — accepted command echo |
| `host_denied` | `{command, slot?, code, message}`; `code` is `no_players`, `invalid_phase`, or `not_authorized` |

In room-to-host `input`, `seq` is the controller's envelope sequence, carried in
`data` because one host socket receives input from every slot.

## Controller → Room

| Type | Data | Notes |
|------|------|-------|
| `join` | `{playerToken, appVersion, name?}` | First message; random token from `localStorage`; optional player name (D-65) |
| `input` | `{axes, buttons}` with the envelope `seq` | Sent on change, at most 30 Hz, plus a 4 Hz keepalive while `playing`; the envelope `seq` is required |
| `custom` | `{payload}` | Custom controllers only; ≤1024 bytes |
| `leave` | `{}` | Clean leave; slot stays reserved |

## Room → Controller

| Type | Data |
|------|------|
| `welcome` | `{slot, label, color, name?, phase, game: {id, version, controller}}` — the answer to `join`, and sent again when the player moves to another slot (D-72) |
| `game_changed` | `{game: {id, version, controller}}` |
| `phase` | `{phase, timeLeftMs?, roundId}` |
| `feedback` | `{payload}` (from `to_player` or `broadcast`) |
| `error` | `{code, message}` |

### Layout Feedback (D-63)

For a game with a `layout` controller, the controller shell reads these
`feedback` payload fields; a custom controller gets the raw payload instead:

| Field | Rule | Shell behavior |
|-------|------|----------------|
| `status` | String, at most 64 characters | Shown as one line above the controls; `""` clears it; the line is also cleared when the game changes and kept across a rejoin to the same game. The shell, not the pad, keeps it, so a status sent right after `welcome` is shown |
| `vibrate` | 1–8 integers, each 0–2000 (ms) | Passed to `navigator.vibrate` |

Invalid or unknown fields are ignored, not errors. `parseLayoutFeedback` and
`layoutFeedback` in `packages/protocol` read and build the payload. Every
host message counts against the room's request budget, so games send feedback
only on changes.

## Field Rules

| Field | Rule |
|-------|------|
| `hostToken`, `playerToken` | 16–128 characters from `A–Z a–z 0–9 _ -`; anything else is `auth_failed` |
| `gameId`, manifest `id` | Lowercase kebab-case, starting with a letter, 2–48 characters |
| `version` | `MAJOR.MINOR.PATCH`, digits only |
| `slot` | Integer `1`–`8` (the room enforces the game's `maxPlayers`) |
| `phase` | `attract`, `ready`, `countdown`, `playing`, `paused`, `results`, `ended` |
| `roundId`, `timeLeftMs`, `seq` | Non-negative integers |
| `label`, `color` | Non-empty strings, at most 16 and 32 characters |
| `name` (player) | Optional; normalized to 1–12 code points, otherwise treated as missing (see Player Names) |
| `reason` | Non-empty string, at most 32 characters |
| `appVersion` | Non-empty string, at most 32 characters |
| `message` | Non-empty string, at most 256 characters |
| `payload` | JSON object |
| `code` | One of the error codes below (`error`) or the `host_denied` codes |

## Validation

- `axes` and `buttons` are objects (missing means empty). Axis values are
  finite numbers in `[-1, 1]`; button values are booleans. Out-of-range values
  are rejected, not clamped.
- Every `axes` key and `buttons` key must be declared in the game's input
  schema (see Manifest). Unknown keys or wrong types reject the message with
  `invalid_input`.
- A custom payload whose JSON serialization exceeds 1024 UTF-8 bytes is
  rejected with `payload_too_large`.
- Sequence: input with a `seq` not newer than the last accepted one for the slot
  is dropped; the first input after a join is always accepted.
- Rate: at most 60 input messages per second per slot (expected: up to 30).
- Abuse counters: a connection is closed with `invalid_input` after 10 rejected
  input messages, and with `rate_limited` after 20 rate violations, without an
  accepted input in between. Only an accepted input resets them.
- Phase gating: input is accepted only while the slot is assigned and the phase
  is `playing`. Input outside `playing` is dropped silently: no error, no
  counter, and the sequence stays unconsumed.
- Room-to-host input forwards only validated values. Tokens are never forwarded
  to the host or other controllers.

## Manifest

`games/<id>/manifest.json` (D-51):

| Field | Rule |
|-------|------|
| `id`, `version` | As in Field Rules |
| `name` | 1–64 characters |
| `minPlayers`, `maxPlayers` | Integers with `1 ≤ minPlayers ≤ maxPlayers ≤ 8` |
| `controller` | `{kind: "layout", layout}` or `{kind: "custom", entry, inputSchema}` |
| `screen` | Optional (D-61): the game's screen module for the host page, a relative `.ts` or `.js` path inside the game folder with no `..` segment. Without it the host page shows its built-in test screen |

Layout controller:

- `orientation`: `landscape` or `portrait`.
- `controls`: 1–16 entries `{id, type, zone}` with unique `id`s. A control `id`
  is lowercase, starts with a letter, has no dot, and is at most 32 characters.
- `type`: `button`, `axis-x`, `joystick`, `dpad`, or `slider`.
  `zone`: `left`, `center`, or `right`.
- `stacked` (optional, D-74): a list of different zones whose controls the shell
  places top to bottom in manifest order. The controls of any other zone sit side
  by side and wrap when there is no room. It changes only the look, not the input.

The input schema of a layout is derived from its controls:

| Control type | Input keys |
|--------------|------------|
| `button` | button `<id>` |
| `axis-x`, `slider` | axis `<id>` |
| `joystick` | axes `<id>.x`, `<id>.y` |
| `dpad` | buttons `<id>.up`, `<id>.down`, `<id>.left`, `<id>.right` |

Control values sent by the controller shell (D-60); the room validates only
the `[-1, 1]` range and booleans:

| Control type | Value |
|--------------|-------|
| `button` | `true` while any finger holds it; a press lasts at least 50 ms and the gap before the next at least 40 ms, both longer than the 34 ms send interval, so short and repeated taps are sent |
| `axis-x` | −1 (left) … 1 (right); returns to 0 on release |
| `slider` | 0 … 1 along the track; keeps its value on release |
| `joystick` | `x` right positive, `y` up positive, inside the unit circle; 0.15 dead zone; returns to 0 on release |
| `dpad` | 8-way; a diagonal presses two buttons; all released on lift |

Values are rounded to two decimals. Every message carries the complete state
of every key in the schema.

Custom controller:

- `entry`: a relative `.ts` or `.js` path inside the game folder, with no `..`
  segment.
- `orientation` (optional, D-69): `landscape` or `portrait`. The shell locks the
  phone to it where the browser allows and otherwise asks the player to turn the
  phone, as for a layout. Without it the pad must work in both orientations.
- `inputSchema`: `{axes: [key], buttons: [key]}` with 1–16 unique keys in
  total. A key is a control-style id with an optional `.suffix`
  (`stick.x`).

Unknown manifest fields are ignored.

## Room Lifecycle

- Codes: 5 characters from `ABCDEFGHJKMNPQRSTUVWXYZ23456789`.
- Slots: `1` to the game's `maxPlayers`, labels `P1`–`P8`, colors `red`,
  `blue`, `green`, `yellow`, `orange`, `purple`, `cyan`, `pink` in slot order.
- Host: `resume` with a wrong token closes the socket with `auth_failed`; any
  other host message before `resume` does too. A second host socket while one
  is connected is closed with `token_in_use` (the page retries with backoff).
- Host disconnect: 60 s grace while controllers are connected; the room
  continues if the host resumes with its token. After the grace period,
  controllers receive `error` `host_gone` and the room ends.
- Empty room (no open sockets at all, including a room whose host never
  connected): ends after 5 minutes; this replaces the host grace while nobody
  is connected. Idle room: ends after 2 hours without a round start.
- All-disconnected pause: if no controller is connected for 10 s during
  `countdown` or `playing`, the room pauses the round, sends `host_command`
  `pause` to the host and `phase` `paused` to controllers (D-24).
- Controller disconnect: the room marks the slot disconnected and tells the host
  to stop the car (`player_left`, reason `disconnect`); the slot stays reserved.
  A controller reconnects with `join` and the same `playerToken`, reclaims its
  slot, and receives `welcome` with the current phase. A token whose old socket
  still looks connected gets `token_in_use` and retries with backoff. There is
  no controller idle timeout: `ping` never reaches the room, so a disconnect is
  detected from the socket close (D-56).
- Host reconnect: messages from the gap are lost in both directions, so the game
  reconciles with `room_state`. For its own round it follows a `paused` room and
  reports a phase the room missed. If the room is in `ready` or `attract`, the
  round was reset: the game drops it and reports `ready`.
- `leave` is a clean leave; the slot stays reserved. Kick frees the slot and
  blocks the kicked token for the rest of the room: a reconnect with it gets
  `error` `kicked`. A new token can take a free slot at once. There is no
  cross-room ban list.
- Host `end`: the host gets the `host_command` echo, controllers get `phase`
  `ended`, and the room ends.
- `select_game` is accepted in `attract`, `ready`, and `results` only
  (otherwise `host_denied` `invalid_phase`). An unknown game is
  `host_denied` `not_authorized`. While more players are connected than the
  game's `maxPlayers`, it is `host_denied` `invalid_phase`; the host kicks
  players first.
- Slots work like a list (D-72). Players keep their order, and a free slot is
  closed by moving the players behind it up. This happens between rounds only: at
  once in `attract` and `ready`, and otherwise when the room reaches one of them,
  when the next round starts, or on `select_game`. During a round and its
  `results` nobody moves, because the game's cars and scores are per slot.
- A disconnected player still counts as a place in the list. Only a
  `select_game` to a game without room for everyone gives up such places, those
  in the highest slots first; connected players always stay. The token is not
  blocked: the player can join again when a slot is free.
- After a move, each moved controller gets a `welcome` with its new slot, label,
  and color, and the host gets one `room_state`. For `select_game` that `welcome`
  replaces `game_changed`; for a round start the `room_state` comes before the
  `host_command` echo. The name, the input sequence, and the rate window move
  with the player.
- Room end deletes all stored state.

## Player Names (D-65)

An ephemeral display name, so people in the room know who is who. It is not an
identity: the slot, label, and color still identify a player in the protocol.

New optional fields. A missing field means the player has no name:

| Message | Field |
|---------|-------|
| `join` (controller → room) | `name` |
| `room_state` slots, `player_joined` (room → host) | `name` |
| `welcome` (room → controller) | `name`, the name as the room stored it |

Rules:

- The room normalizes the name: control and format characters are removed,
  runs of whitespace become one space, and the ends are trimmed. The result
  must be 1–12 characters (Unicode code points).
- A missing, empty, or invalid name never rejects `join`.
- The name belongs to the slot's player token. A `join` with the same token and
  a valid name replaces it; without one, the stored name is kept (reconnect,
  page reload, or `leave`, which keeps the slot reserved).
- The name is removed when the player is kicked, when the slot goes to another
  token, and with all room state when the room ends.
- Names may repeat. Screens therefore always show the slot label and color
  together with the name.
- Names go to the host and to their own player only. They are never logged or
  written to D1. The phone does not save the name.
- The host page renders a name as plain text, never as HTML.
- `normalizePlayerName` in `packages/protocol` implements the normalization; the
  parsers of all four messages use it. Games get the name in
  `HostSdk.players()`, `room_state`, and `player_joined`. Proszkowska Drift does
  not show it in its scoreboard and results yet.
- The phone's name field limits typing to 12 UTF-16 units, so a name of only
  emoji is shorter than the 12 code points the room accepts.

## Error Codes

`auth_failed`, `token_in_use`, `invalid_input`, `rate_limited`,
`protocol_mismatch`, `game_unavailable`, `kicked`, `internal_error`,
`room_not_found`, `room_full`, `host_gone`, `game_not_found`,
`payload_too_large`.

Fatal (the client stops reconnecting): `auth_failed`, `kicked`,
`protocol_mismatch`, `room_not_found`, `host_gone`. `token_in_use` and
`room_full` are retried with backoff.
