import { describe, it, expect } from 'vitest';
import { parseSetCookiePair, buildCookieHeader } from '../HttpClient.js';

describe('parseSetCookiePair', () => {
  it('extrai nome=valor ignorando atributos', () => {
    expect(parseSetCookiePair('PHPSESSID=abc123; path=/; HttpOnly')).toEqual(['PHPSESSID', 'abc123']);
  });
  it('retorna null se sem =', () => {
    expect(parseSetCookiePair('Secure')).toBeNull();
  });
});

describe('buildCookieHeader', () => {
  it('junta pares com "; "', () => {
    const m = new Map([['A', '1'], ['B', '2']]);
    expect(buildCookieHeader(m)).toBe('A=1; B=2');
  });
});
