const LETTERS = 'abcdefghijkmnpqrstuvwxyz23456789'; // 32, without the easily confused l, o, 0 and 1

export type MakeId = () => string;

/** A permanent ID: 10 random characters. */
export const makeId: MakeId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(10)), (byte) => LETTERS[byte & 31]).join('');

export const isId = (value: unknown): value is string => typeof value === 'string' && /^[a-z0-9]{1,32}$/.test(value);
