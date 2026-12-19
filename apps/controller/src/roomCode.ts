import { isRoomCode } from '@pd/protocol';

/** The room code from `/j/<code>`, upper-cased, or undefined if it is not a valid code. */
export function roomCodeFromPath(pathname: string): string | undefined {
  const match = /^\/j\/([^/]+)\/?$/.exec(pathname);
  const code = match?.[1]?.toUpperCase();
  return code && isRoomCode(code) ? code : undefined;
}
