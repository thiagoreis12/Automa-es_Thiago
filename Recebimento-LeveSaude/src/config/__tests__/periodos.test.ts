import { describe, it, expect, beforeEach } from 'vitest';
import { normalizarData, getPeriodo, slugPeriodo } from '../periodos.js';

describe('normalizarData', () => {
  it('aceita DD/MM/AAAA', () => expect(normalizarData('01/06/2026')).toBe('01/06/2026'));
  it('converte AAAA-MM-DD para DD/MM/AAAA', () => expect(normalizarData('2026-06-30')).toBe('30/06/2026'));
  it('rejeita lixo', () => expect(normalizarData('xx')).toBeNull());
});

describe('getPeriodo', () => {
  beforeEach(() => { delete process.env.PERIODO_INICIAL; delete process.env.PERIODO_FINAL; });
  it('CLI tem prioridade', () => {
    const p = getPeriodo({ inicio: '01/06/2026', fim: '30/06/2026' });
    expect(p).toEqual({ dtInicial: '01/06/2026', dtFinal: '30/06/2026' });
  });
  it('cai no .env quando sem CLI', () => {
    process.env.PERIODO_INICIAL = '2026-01-01';
    process.env.PERIODO_FINAL = '2026-01-31';
    expect(getPeriodo()).toEqual({ dtInicial: '01/01/2026', dtFinal: '31/01/2026' });
  });
});

describe('slugPeriodo', () => {
  it('troca barras por hifen', () => {
    expect(slugPeriodo('01/06/2026', '30/06/2026')).toBe('01-06-2026_a_30-06-2026');
  });
});
