import { describe, it, expect } from 'vitest';
import { rangeMeses, resolverOverride, normalizar } from '../periodos.js';

describe('normalizar', () => {
  it('aceita YYYYMM e MM/YYYY', () => {
    expect(normalizar('202606')).toBe('202606');
    expect(normalizar('06/2026')).toBe('202606');
    expect(normalizar('lixo')).toBeNull();
  });
});

describe('rangeMeses', () => {
  it('gera o intervalo inclusive, cruzando o ano', () => {
    expect(rangeMeses('202605', '202606')).toEqual(['202605', '202606']);
    expect(rangeMeses('202511', '202602')).toEqual(['202511', '202512', '202601', '202602']);
    expect(rangeMeses('202606', '202606')).toEqual(['202606']);
  });
});

describe('resolverOverride', () => {
  it('inicio+fim -> intervalo', () => {
    expect(resolverOverride({ inicio: '202605', fim: '202606' })).toEqual(['202605', '202606']);
  });
  it('periodo -> um mes (aceita MM/YYYY)', () => {
    expect(resolverOverride({ periodo: '06/2026' })).toEqual(['202606']);
  });
  it('so inicio -> um mes', () => {
    expect(resolverOverride({ inicio: '202606' })).toEqual(['202606']);
  });
  it('vazio -> []', () => {
    expect(resolverOverride({})).toEqual([]);
  });
});
