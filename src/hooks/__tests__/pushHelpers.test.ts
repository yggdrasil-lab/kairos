import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { urlBase64ToUint8Array } from '../usePushNotifications';

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return globalThis.btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

describe('urlBase64ToUint8Array', () => {
  beforeEach(() => {
    vi.stubGlobal('window', { atob: globalThis.atob });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('decodes base64url strings across padding lengths and URL-safe characters', () => {
    const samples = [
      new Uint8Array([]),
      new Uint8Array([0xfb, 0xff]),
      new Uint8Array([0xfb, 0xef, 0xbe]),
      new Uint8Array([1, 2, 3, 4]),
    ];

    for (const sample of samples) {
      const encoded = bytesToBase64Url(sample);
      const decoded = urlBase64ToUint8Array(encoded);
      expect(decoded).toBeInstanceOf(Uint8Array);
      expect(decoded.buffer).toBeInstanceOf(ArrayBuffer);
      expect(Array.from(decoded)).toEqual(Array.from(sample));
    }
  });

  it('decodes a synthetic 65-byte uncompressed P-256 VAPID key accurately', () => {
    const keyBytes = new Uint8Array(65);
    keyBytes[0] = 0x04;
    for (let i = 1; i < keyBytes.length; i += 1) {
      keyBytes[i] = (i * 17) % 256;
    }

    const encoded = bytesToBase64Url(keyBytes);
    const decoded = urlBase64ToUint8Array(encoded);
    expect(decoded.byteLength).toBe(65);
    expect(decoded[0]).toBe(0x04);
    expect(Array.from(decoded)).toEqual(Array.from(keyBytes));
  });
});
