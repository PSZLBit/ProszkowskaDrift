import { describe, expect, it } from 'vitest';
import { MAX_FRAME_BYTES, encodeFrame, parseFrame, utf8ByteLength } from '../src/index';

describe('parseFrame', () => {
  it('parses a valid envelope', () => {
    const result = parseFrame('{"v":2,"type":"input","seq":42,"data":{"a":1}}');
    expect(result).toEqual({ ok: true, value: { type: 'input', seq: 42, data: { a: 1 } } });
  });

  it('defaults a missing data payload to an empty object and omits a missing seq', () => {
    const result = parseFrame('{"v":2,"type":"leave"}');
    expect(result).toEqual({ ok: true, value: { type: 'leave', data: {} } });
  });

  it('ignores unknown envelope fields', () => {
    const result = parseFrame('{"v":2,"type":"leave","data":{},"extra":true}');
    expect(result.ok && result.value).toEqual({ type: 'leave', data: {} });
  });

  it('rejects malformed JSON', () => {
    const result = parseFrame('{"v":2,');
    expect(result).toMatchObject({ ok: false, code: 'invalid_input', fatal: false });
  });

  it.each(['[]', '"text"', '42', 'null'])('rejects a non-object frame %s', (text) => {
    expect(parseFrame(text)).toMatchObject({ ok: false, code: 'invalid_input' });
  });

  it.each([
    ['missing', '{"type":"leave"}'],
    ['version 1', '{"v":1,"type":"leave"}'],
    ['version 3', '{"v":3,"type":"leave"}'],
    ['fractional', '{"v":2.5,"type":"leave"}'],
    ['string', '{"v":"2","type":"leave"}'],
  ])('rejects a %s version as a fatal protocol mismatch', (_name, text) => {
    expect(parseFrame(text)).toMatchObject({ ok: false, code: 'protocol_mismatch', fatal: true });
  });

  it.each(['{"v":2}', '{"v":2,"type":""}', '{"v":2,"type":7}'])('rejects a bad type in %s', (text) => {
    expect(parseFrame(text)).toMatchObject({ ok: false, code: 'invalid_input' });
  });

  it.each(['[]', 'null', '"x"', '3'])('rejects data %s that is not an object', (data) => {
    expect(parseFrame(`{"v":2,"type":"leave","data":${data}}`)).toMatchObject({
      ok: false,
      code: 'invalid_input',
    });
  });

  it.each(['-1', '1.5', '"3"', 'null'])('rejects seq %s', (seq) => {
    expect(parseFrame(`{"v":2,"type":"leave","seq":${seq}}`)).toMatchObject({
      ok: false,
      code: 'invalid_input',
    });
  });

  it('rejects a frame larger than the frame limit, counted in UTF-8 bytes', () => {
    const padding = 'ż'.repeat(MAX_FRAME_BYTES / 2);
    const text = `{"v":2,"type":"leave","data":{"p":"${padding}"}}`;
    expect(text.length).toBeLessThan(MAX_FRAME_BYTES * 2);
    expect(parseFrame(text)).toMatchObject({ ok: false, code: 'payload_too_large' });
  });
});

describe('encodeFrame', () => {
  it('round-trips through parseFrame', () => {
    const text = encodeFrame('input', { axes: { steer: 0.5 } }, 7);
    expect(JSON.parse(text)).toEqual({ v: 2, type: 'input', seq: 7, data: { axes: { steer: 0.5 } } });
    expect(parseFrame(text)).toEqual({
      ok: true,
      value: { type: 'input', seq: 7, data: { axes: { steer: 0.5 } } },
    });
  });

  it('omits seq when not given', () => {
    expect(JSON.parse(encodeFrame('leave', {}))).toEqual({ v: 2, type: 'leave', data: {} });
  });
});

describe('utf8ByteLength', () => {
  it.each([
    ['', 0],
    ['abc', 3],
    ['ż', 2],
    ['€', 3],
    ['😀', 4],
  ])('counts %j as %i bytes', (text, bytes) => {
    expect(utf8ByteLength(text)).toBe(bytes);
  });
});
