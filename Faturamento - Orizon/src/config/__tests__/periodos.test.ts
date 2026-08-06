import { describe, it, expect } from 'vitest';
import { normalizarData } from '../periodos.js';

describe('normalizarData', () => {
  it('aceita AAAA-MM-DD', () => {
    expect(normalizarData('2026-06-24')).toBe('2026-06-24');
  });
  it('converte DD/MM/AAAA -> AAAA-MM-DD', () => {
    expect(normalizarData('24/06/2026')).toBe('2026-06-24');
  });
  it('rejeita lixo', () => {
    expect(normalizarData('24-06-26')).toBeNull();
    expect(normalizarData('abc')).toBeNull();
  });
});
