/** Limits and constants of protocol version 2 (protocol.md, D-52). */

export const PROTOCOL_VERSION = 2;

/** Maximum WebSocket text frame size in UTF-8 bytes. */
export const MAX_FRAME_BYTES = 4096;

/** Maximum serialized size of a custom controller payload in UTF-8 bytes. */
export const MAX_CUSTOM_PAYLOAD_BYTES = 1024;

/** Room code alphabet: no 0, 1, I, L, or O, which are easy to confuse. */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_LENGTH = 5;

/** Upper bound for `maxPlayers` in any game manifest. */
export const MAX_SLOTS = 8;

/** Maximum length of a player's display name in Unicode code points (D-65). */
export const MAX_PLAYER_NAME_LENGTH = 12;

/** Maximum number of controls in a layout and keys in a custom input schema. */
export const MAX_CONTROLS = 16;

/** Host and player tokens: URL-safe characters, 16 to 128 long. */
export const TOKEN_PATTERN = /^[A-Za-z0-9_-]{16,128}$/;

export const AXIS_MIN = -1;
export const AXIS_MAX = 1;

/** Game ids: lowercase kebab-case, 2 to 48 characters. */
export const GAME_ID_PATTERN = /^[a-z][a-z0-9-]{1,47}$/;

/** Game versions: MAJOR.MINOR.PATCH without pre-release tags. */
export const GAME_VERSION_PATTERN = /^\d+\.\d+\.\d+$/;
