// What a chip's memory holds, as base64.

export function encodeBytes(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}

/** Bytes from base64, padded with 0xFF (an erased EEPROM) to `size`. */
export function decodeBytes(data: string | undefined, size: number): Uint8Array {
  const out = new Uint8Array(size).fill(0xff);
  if (!data) return out;
  try {
    const s = atob(data);
    for (let i = 0; i < Math.min(size, s.length); i++) out[i] = s.charCodeAt(i);
  } catch {
    // Not base64: leave it erased.
  }
  return out;
}
