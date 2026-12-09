import type { SocketLike } from '../../src/net/serverConnection';

/** In-memory WebSocket stand-in. The test drives open, messages, and close. */
export class FakeSocket implements SocketLike {
  readyState = 0;
  readonly sent: string[] = [];
  closed: { code?: number; reason?: string } | null = null;
  onopen: ((ev: unknown) => void) | null = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onclose: ((ev: { code: number; reason: string }) => void) | null = null;

  constructor(readonly url: string) {}

  send(data: string): void {
    if (this.readyState !== 1) {
      throw new Error('socket is not open');
    }
    this.sent.push(data);
  }

  close(code?: number, reason?: string): void {
    this.closed = { code, reason };
    this.readyState = 3;
  }

  /** Browser-like open event. */
  open(): void {
    this.readyState = 1;
    this.onopen?.({});
  }

  /** Delivers one server message as a text frame. */
  receive(envelope: object): void {
    this.onmessage?.({ data: JSON.stringify(envelope) });
  }

  /** Server closes the connection, optionally with a reason string. */
  serverClose(code: number, reason: string): void {
    this.readyState = 3;
    this.onclose?.({ code, reason });
  }

  /** Every message the game has sent, parsed. */
  messages(): { v: number; type: string; data: Record<string, unknown> }[] {
    return this.sent.map((text) => JSON.parse(text));
  }
}
