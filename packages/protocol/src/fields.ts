import { MAX_SLOTS } from './constants';
import { isJsonObject, isNonNegativeInteger, type Json, type JsonObject } from './json';
import { fail, type Failure } from './result';

/**
 * Reads typed fields from one message's data. The first problem is kept in
 * `failure`; later reads return placeholders, so a parser reads every field
 * and checks `failure` once.
 */
export class Fields {
  failure: Failure | undefined;

  constructor(
    private readonly type: string,
    private readonly data: JsonObject,
  ) {}

  has(key: string): boolean {
    return this.data[key] !== undefined;
  }

  raw(key: string): Json | undefined {
    return this.data[key];
  }

  reject(message: string, code: Failure['code'] = 'invalid_input'): void {
    this.failure ??= fail(code, `${this.type}: ${message}`);
  }

  string(key: string, maxLength: number, pattern?: RegExp): string {
    const value = this.data[key];
    if (typeof value !== 'string' || value.length === 0 || value.length > maxLength || (pattern && !pattern.test(value))) {
      this.reject(`${key} is not a valid string`);
      return '';
    }
    return value;
  }

  oneOf<T extends string>(key: string, values: readonly T[]): T {
    const value = this.data[key];
    if (typeof value !== 'string' || !(values as readonly string[]).includes(value)) {
      this.reject(`${key} must be one of ${values.join(', ')}`);
      return values[0] as T;
    }
    return value as T;
  }

  nonNegativeInteger(key: string): number {
    const value = this.data[key];
    if (!isNonNegativeInteger(value)) {
      this.reject(`${key} is not a non-negative integer`);
      return 0;
    }
    return value;
  }

  slot(key = 'slot'): number {
    const value = this.data[key];
    if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > MAX_SLOTS) {
      this.reject(`${key} is not a slot in 1..${MAX_SLOTS}`);
      return 1;
    }
    return value;
  }

  boolean(key: string): boolean {
    const value = this.data[key];
    if (typeof value !== 'boolean') {
      this.reject(`${key} is not a boolean`);
      return false;
    }
    return value;
  }

  object(key: string): JsonObject {
    const value = this.data[key];
    if (!isJsonObject(value)) {
      this.reject(`${key} is not an object`);
      return {};
    }
    return value;
  }
}
