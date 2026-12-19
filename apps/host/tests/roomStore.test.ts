import { beforeEach, describe, expect, it } from 'vitest';
import { clearRoom, loadRoom, saveRoom } from '../src/roomStore';

const TOKEN = 'host-token-0123456789abcdef';

beforeEach(() => sessionStorage.clear());

describe('roomStore', () => {
  it('keeps the room for a reload of the same tab', () => {
    expect(loadRoom(sessionStorage)).toBeUndefined();
    saveRoom(sessionStorage, { code: 'K7M2Q', hostToken: TOKEN });
    expect(loadRoom(sessionStorage)).toEqual({ code: 'K7M2Q', hostToken: TOKEN });
    clearRoom(sessionStorage);
    expect(loadRoom(sessionStorage)).toBeUndefined();
  });

  it.each(['not json', '{}', '{"code":"K7M2Q","hostToken":"short"}', '{"code":"lower","hostToken":"host-token-0123456789abcdef"}', 'null'])(
    'ignores a broken entry %j',
    (text) => {
      sessionStorage.setItem('pd.host.room', text);
      expect(loadRoom(sessionStorage)).toBeUndefined();
    },
  );
});
