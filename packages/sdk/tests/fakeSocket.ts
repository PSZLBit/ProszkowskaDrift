import type { SocketLike } from '../src/controllerConnection';

/** A WebSocket stand-in the tests drive by hand. */
export class FakeSocket implements SocketLike {
  static created: FakeSocket[] = [];
  readyState = 0;
  sent: string[] = [];
  closedWith: { code?: number; reason?: string } | undefined;
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onclose: ((event: { code: number; reason: string }) => void) | null = null;
  onerror: (() => void) | null = null;

  constructor(readonly url: string) {
    FakeSocket.created.push(this);
  }

  send(data: string): void {
    this.sent.push(data);
  }

  close(code?: number, reason?: string): void {
    this.closedWith = { ...(code === undefined ? {} : { code }), ...(reason === undefined ? {} : { reason }) };
    this.readyState = 3;
  }

  open(): void {
    this.readyState = 1;
    this.onopen?.();
  }

  receive(type: string, data: object): void {
    this.onmessage?.({ data: JSON.stringify({ v: 2, type, data }) });
  }

  receiveRaw(text: string): void {
    this.onmessage?.({ data: text });
  }

  serverClose(code = 1006, reason = ''): void {
    this.readyState = 3;
    this.onclose?.({ code, reason });
  }

  frames(): Array<{ type: string; seq?: number; data: Record<string, unknown> }> {
    return this.sent.filter((text) => text !== 'ping').map((text) => JSON.parse(text));
  }
}

export const LAYOUT_GAME = {
  id: 'proszkowska-drift',
  version: '1.0.0',
  controller: {
    kind: 'layout',
    layout: { orientation: 'landscape', controls: [{ id: 'forward', type: 'button', zone: 'right' }] },
  },
};
