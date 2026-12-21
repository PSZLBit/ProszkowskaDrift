import { describe, expect, it } from 'vitest';
import { connect, createRoomViaApi, openClient, seedSession, type Client } from './helpers';

const PLAYER_TOKEN = 'player-token-0123456789';

async function hostAndRoom(): Promise<{ code: string; host: Client; cookie: string }> {
  const { cookie } = await seedSession();
  const { code, hostToken } = await createRoomViaApi(cookie);
  const host = await openClient(`/ws/host/${code}`, cookie);
  host.send('resume', { hostToken });
  await host.next('room_state');
  return { code, host, cookie };
}

describe('socket routing', () => {
  it('refuses a host socket without a session', async () => {
    const { cookie } = await seedSession();
    const { code } = await createRoomViaApi(cookie);
    const response = await connect(`/ws/host/${code}`);
    expect(response.status).toBe(401);
    expect(response.webSocket).toBeNull();
  });

  it('refuses a request without an upgrade and a malformed code', async () => {
    const { cookie } = await seedSession();
    expect((await connect('/ws/play/bad')).status).toBe(404);
    const { code } = await createRoomViaApi(cookie);
    const { SELF } = await import('cloudflare:test');
    expect((await SELF.fetch(`https://pd.example.com/ws/play/${code}`)).status).toBe(426);
  });

  it('accepts a socket for an unknown room only to close it with room_not_found', async () => {
    // A browser cannot read the status of a failed upgrade, so the fatal code
    // must arrive over an open socket (D-60).
    const phone = await openClient('/ws/play/ZZZZZ');
    expect((await phone.next('error')).data).toMatchObject({ code: 'room_not_found' });
    expect(await phone.waitClosed()).toMatchObject({ code: 4000, reason: 'room_not_found' });
  });
});

describe('room over WebSockets', () => {
  it('resumes the host, joins a controller, and forwards input while playing', async () => {
    const { cookie } = await seedSession();
    const { code, hostToken } = await createRoomViaApi(cookie);
    const host = await openClient(`/ws/host/${code}`, cookie);
    host.send('resume', { hostToken });
    expect((await host.next('room_state')).data).toMatchObject({ code, gameId: 'proszkowska-drift', phase: 'attract' });

    const phone = await openClient(`/ws/play/${code}`);
    phone.send('join', { playerToken: PLAYER_TOKEN, appVersion: '0.1.0' });
    expect((await phone.next('welcome')).data).toMatchObject({
      slot: 1,
      label: 'P1',
      color: 'red',
      game: { id: 'proszkowska-drift' },
    });
    expect((await host.next('player_joined')).data).toEqual({ slot: 1, label: 'P1', color: 'red' });

    host.send('host_command', { command: 'start' });
    expect((await host.next('host_command')).data).toEqual({ command: 'start', roundId: 1 });

    phone.send('input', { axes: {}, buttons: { forward: true } }, 1);
    expect((await host.next('input')).data).toEqual({ slot: 1, seq: 1, axes: {}, buttons: { forward: true } });

    phone.send('input', { axes: {}, buttons: { jump: true } }, 2);
    expect((await phone.next('error')).data).toMatchObject({ code: 'invalid_input' });
  });

  it('passes a normalized player name to the host and back to the player (D-65)', async () => {
    const { code, host } = await hostAndRoom();
    const phone = await openClient(`/ws/play/${code}`);
    phone.send('join', { playerToken: PLAYER_TOKEN, appVersion: '0.1.0', name: '  Ana  Maria ' });
    expect((await phone.next('welcome')).data).toMatchObject({ slot: 1, label: 'P1', name: 'Ana Maria' });
    expect((await host.next('player_joined')).data).toEqual({ slot: 1, label: 'P1', color: 'red', name: 'Ana Maria' });
  });

  it('answers ping with pong without a protocol frame', async () => {
    const { code } = await hostAndRoom();
    const phone = await openClient(`/ws/play/${code}`);
    phone.ws.send('ping');
    expect((await phone.next('pong')).type).toBe('pong');
  });

  it('closes a host with a wrong token', async () => {
    const { cookie } = await seedSession();
    const { code } = await createRoomViaApi(cookie);
    const host = await openClient(`/ws/host/${code}`, cookie);
    host.send('resume', { hostToken: 'wrong-token-0123456789' });
    expect((await host.next('error')).data).toMatchObject({ code: 'auth_failed' });
    expect(await host.waitClosed()).toMatchObject({ code: 4000, reason: 'auth_failed' });
  });

  it('kicks a player and blocks the token', async () => {
    const { code, host } = await hostAndRoom();
    const phone = await openClient(`/ws/play/${code}`);
    phone.send('join', { playerToken: PLAYER_TOKEN, appVersion: '0.1.0' });
    await phone.next('welcome');

    host.send('host_command', { command: 'kick', slot: 1 });
    expect((await phone.next('error')).data).toMatchObject({ code: 'kicked' });
    expect(await phone.waitClosed()).toMatchObject({ reason: 'kicked' });
    expect((await host.next('player_left')).data).toEqual({ slot: 1, reason: 'kicked' });

    const again = await openClient(`/ws/play/${code}`);
    again.send('join', { playerToken: PLAYER_TOKEN, appVersion: '0.1.0' });
    expect((await again.next('error')).data).toMatchObject({ code: 'kicked' });
  });

  it('counts malformed frames and closes after the invalid threshold', async () => {
    const { code } = await hostAndRoom();
    const phone = await openClient(`/ws/play/${code}`);
    phone.ws.send('{"v":2,');
    expect((await phone.next('error')).data).toMatchObject({ code: 'invalid_input' });
    phone.ws.send('{"v":1,"type":"join"}');
    expect((await phone.next('error')).data).toMatchObject({ code: 'protocol_mismatch' });
    expect(await phone.waitClosed()).toMatchObject({ reason: 'protocol_mismatch' });

    const noisy = await openClient(`/ws/play/${code}`);
    for (let i = 0; i < 10; i++) {
      noisy.ws.send('not json');
    }
    expect(await noisy.waitClosed()).toMatchObject({ reason: 'invalid_input' });
  });

  it('reports a disconnected player to the host and lets the token reclaim the slot', async () => {
    const { code, host } = await hostAndRoom();
    const phone = await openClient(`/ws/play/${code}`);
    phone.send('join', { playerToken: PLAYER_TOKEN, appVersion: '0.1.0' });
    await phone.next('welcome');
    await host.next('player_joined');

    phone.ws.close(1000, 'bye');
    expect((await host.next('player_left')).data).toEqual({ slot: 1, reason: 'disconnected' });

    const back = await openClient(`/ws/play/${code}`);
    back.send('join', { playerToken: PLAYER_TOKEN, appVersion: '0.1.0' });
    expect((await back.next('welcome')).data).toMatchObject({ slot: 1 });
  });
});
