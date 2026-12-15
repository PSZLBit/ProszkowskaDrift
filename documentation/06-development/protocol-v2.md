# Protocol Version 2 (Hosted Platform)

Status: Draft
Last updated: 2026-12-15

Draft wire contract for the hosted platform (D-50,
[ADR-0006](../05-architecture-decisions/adr-0006-hosted-web-platform.md)).
Version 1 in [`protocol.md`](protocol.md) stays the implemented contract until
the cutover (H8). This draft is finalized in H1, where `packages/protocol`
implements it with tests.

## Transport and Endpoints

- WebSocket over TLS (`wss://`) to the Cloudflare Worker. JSON text frames,
  UTF-8. Maximum frame size: 4 KB (custom payloads: 1 KB).
- `POST /api/rooms` with `{"gameId": "<id>"}` → `{"code": "K7M2Q", "hostToken":
  "<random>"}`. Rate-limited per client.
- Host socket: `/ws/host/<code>`. Controller socket: `/ws/play/<code>`.
- Join page: `/j/<code>` (the QR code target).
- `ping` / `pong` text frames are answered by the Durable Object auto-response
  and are not routed to room logic.

## Envelope

Unchanged from version 1, with `v: 2`:

```json
{"v": 2, "type": "input", "seq": 42, "data": {}}
```

Unknown fields are ignored; unknown types are dropped. A different `v` is
rejected with `protocol_mismatch`.

## Host → Room

| Type | Data | Notes |
|------|------|-------|
| `resume` | `{hostToken}` | First message on every host socket; also after a reload |
| `select_game` | `{gameId}` | Only between rounds; controllers receive `game_changed` |
| `host_command` | `{command, slot?}` | `start`, `pause`, `resume`, `reset`, `end`, `kick` |
| `phase` | `{phase, timeLeftMs?, roundId}` | Game-reported phase, forwarded to controllers |
| `to_player` | `{slot, payload}` | Game feedback for one player (task, score, state) |
| `broadcast` | `{payload}` | Game feedback for all players |

## Room → Host

| Type | Data |
|------|------|
| `room_state` | `{code, gameId, phase, roundId, slots: [{slot, label, color, connected}]}` |
| `player_joined` / `player_left` | `{slot, label, color}` / `{slot, reason}` |
| `input` | `{slot, seq, axes: {id: number}, buttons: {id: boolean}}` |
| `custom` | `{slot, payload}` |
| `host_command` | Accepted command echo, as in version 1 |
| `host_denied` | `{command, slot?, code, message}` |

## Controller → Room

| Type | Data | Notes |
|------|------|-------|
| `join` | `{playerToken, appVersion}` | First message; random token from `localStorage` |
| `input` | `{seq, axes, buttons}` | Sent on change, at most 30 Hz, plus a 4 Hz keepalive while `playing` |
| `custom` | `{payload}` | Custom controllers only; ≤1 KB |
| `leave` | `{}` | Clean leave; slot stays reserved |

## Room → Controller

| Type | Data |
|------|------|
| `welcome` | `{slot, label, color, phase, game: {id, version, controller}}` |
| `game_changed` | `{game: {id, version, controller}}` |
| `phase` | `{phase, timeLeftMs?, roundId}` |
| `feedback` | `{payload}` (from `to_player` or `broadcast`) |
| `error` | `{code, message}` |

## Validation

- `axes` keys and `buttons` keys must be declared in the game's controller
  schema. Axis values are finite numbers in `[-1, 1]`; button values are
  booleans. Unknown keys or wrong types reject the message.
- Sequence, rate (60 messages per second per slot), the abuse counters, and
  phase gating follow version 1.
- Room-to-host input forwards only validated values. Tokens are never forwarded
  to the host or other controllers.

## Room Lifecycle

- Codes: 5 characters from `ABCDEFGHJKMNPQRSTUVWXYZ23456789`.
- Host disconnect: 60 s grace; the room continues if the host resumes with its
  token. After the grace period, controllers receive `error` `host_gone` and
  the room ends.
- Empty room (no host, no controllers): ends after 5 minutes. Idle room: ends
  after 2 hours without a round.
- Controller disconnect, reconnect, kick, and the all-disconnected pause follow
  version 1 and ADR-0003 (D-24).
- Room end deletes all stored state.

## Error Codes

Version 1 codes plus: `room_not_found`, `room_full` (replaces `session_full`),
`host_gone`, `game_not_found`, `payload_too_large`.
