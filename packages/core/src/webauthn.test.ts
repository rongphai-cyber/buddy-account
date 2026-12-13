import { describe, expect, it } from 'vitest';
import { b64urlToBytes, bytesToB64url, checkClientData, parseAuthData, passkeyDeviceName, rpIdOfOrigin } from './webauthn';

describe('passkey (WebAuthn) — owner 13/12/2569', () => {
  it('base64url round trip, padding and standard base64 accepted, junk rejected', () => {
    for (let n = 0; n < 40; n++) {
      const b = Uint8Array.from({ length: n }, (_, i) => (i * 37 + n) & 255);
      expect(Array.from(b64urlToBytes(bytesToB64url(b))!)).toEqual(Array.from(b));
    }
    expect(bytesToB64url(Uint8Array.from([251, 255]))).toBe('-_8');
    expect(Array.from(b64urlToBytes('+/8=')!)).toEqual([251, 255]);
    expect(b64urlToBytes('ab$c')).toBeNull();
    expect(b64urlToBytes('a')).toBeNull();
  });

  it('authenticator data: flags, sign count, credential id only when attested', () => {
    const base = new Uint8Array(37); base.fill(7, 0, 32); base[32] = 0x05; base.set([0, 0, 1, 2], 33);
    const a = parseAuthData(base)!;
    expect([a.up, a.uv, a.signCount, a.credentialId]).toEqual([true, true, 258, null]);
    const att = new Uint8Array(37 + 16 + 2 + 3); att.set(base); att[32] = 0x45; att[53] = 0; att[54] = 3; att.set([9, 8, 7], 55);
    expect(Array.from(parseAuthData(att)!.credentialId!)).toEqual([9, 8, 7]);
    const big = new Uint8Array(37); big[32] = 1; big.set([0xff, 0xff, 0xff, 0xff], 33);
    expect(parseAuthData(big)!.signCount).toBe(4294967295);
    expect(parseAuthData(new Uint8Array(36))).toBeNull();
    const cut = att.slice(0, 56); expect(parseAuthData(cut)).toBeNull();
    const noUv = base.slice(); noUv[32] = 0x01; expect(parseAuthData(noUv)!.uv).toBe(false);
  });

  it('origin → rp id: https hosts, http only for localhost, no IPs, no paths', () => {
    expect(rpIdOfOrigin('https://app.worktruesolution.net')).toBe('app.worktruesolution.net');
    expect(rpIdOfOrigin('http://localhost:4100')).toBe('localhost');
    expect(rpIdOfOrigin('http://app.worktruesolution.net')).toBeNull();
    expect(rpIdOfOrigin('https://127.0.0.1')).toBeNull();
    expect(rpIdOfOrigin('http://127.0.0.1:4100')).toBeNull();
    expect(rpIdOfOrigin('https://app.worktruesolution.net/login')).toBeNull();
    expect(rpIdOfOrigin('garbage')).toBeNull();
    expect(rpIdOfOrigin(null)).toBeNull();
  });

  it('client data: type, challenge, origin must all match', () => {
    const ok = { type: 'webauthn.get', challenge: 'abc', origin: 'https://app.worktruesolution.net' };
    const want = { type: 'webauthn.get' as const, challenge: 'abc', rpId: 'app.worktruesolution.net' };
    expect(checkClientData(JSON.stringify(ok), want)).toBeNull();
    expect(checkClientData(JSON.stringify({ ...ok, type: 'webauthn.create' }), want)).toMatch(/ชนิด/);
    expect(checkClientData(JSON.stringify({ ...ok, challenge: 'xyz' }), want)).toMatch(/หมดอายุ/);
    expect(checkClientData(JSON.stringify({ ...ok, origin: 'https://evil.example.com' }), want)).toMatch(/เว็บอื่น/);
    expect(checkClientData(JSON.stringify({ ...ok, crossOrigin: true }), want)).not.toBeNull();
    expect(checkClientData('{', want)).not.toBeNull();
  });

  it('device names from user agent', () => {
    expect(passkeyDeviceName('Mozilla/5.0 (Linux; Android 14; CPH2581) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36')).toBe('Android · Chrome');
    expect(passkeyDeviceName('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1')).toBe('iPhone · Safari');
    expect(passkeyDeviceName('Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0 Mobile Safari/537.36')).toBe('Android · Samsung Internet');
    expect(passkeyDeviceName('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 Edg/131.0')).toBe('Windows · Edge');
    expect(passkeyDeviceName('')).toBe('เครื่องนี้');
  });
});
