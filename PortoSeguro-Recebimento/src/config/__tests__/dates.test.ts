import { describe, it, expect, afterEach } from 'vitest';
import { getPeriodo, getPeriodos } from '../dates.js';

describe('getPeriodo (um mes)', () => {
  const OLD = { ...process.env };
  afterEach(() => {
    process.env = { ...OLD };
  });

  it('faz parse de PERIODO=MM/YYYY', () => {
    process.env.PERIODO = '02/2026';
    const p = getPeriodo();
    expect(p).toMatchObject({ mes: 2, ano: 2026, competencia: '202602', display: '02/2026' });
  });

  it('lanca para PERIODO invalido', () => {
    process.env.PERIODO = '13/2026';
    expect(() => getPeriodo()).toThrow();
  });
});

describe('getPeriodos (intervalo mes a mes)', () => {
  const OLD = { ...process.env };
  afterEach(() => {
    process.env = { ...OLD };
  });

  it('sem PERIODO_INICIAL/FINAL retorna um unico periodo (PERIODO)', () => {
    delete process.env.PERIODO_INICIAL;
    delete process.env.PERIODO_FINAL;
    process.env.PERIODO = '03/2026';
    const ps = getPeriodos();
    expect(ps).toHaveLength(1);
    expect(ps[0]).toMatchObject({ mes: 3, ano: 2026, display: '03/2026' });
  });

  it('expande 01/2026..06/2026 em 6 meses', () => {
    process.env.PERIODO_INICIAL = '01/2026';
    process.env.PERIODO_FINAL = '06/2026';
    const ps = getPeriodos();
    expect(ps.map((p) => p.display)).toEqual([
      '01/2026',
      '02/2026',
      '03/2026',
      '04/2026',
      '05/2026',
      '06/2026',
    ]);
  });

  it('atravessa a virada de ano', () => {
    process.env.PERIODO_INICIAL = '11/2025';
    process.env.PERIODO_FINAL = '02/2026';
    const ps = getPeriodos();
    expect(ps.map((p) => p.display)).toEqual(['11/2025', '12/2025', '01/2026', '02/2026']);
  });

  it('intervalo de um unico mes', () => {
    process.env.PERIODO_INICIAL = '05/2026';
    process.env.PERIODO_FINAL = '05/2026';
    expect(getPeriodos().map((p) => p.display)).toEqual(['05/2026']);
  });
});
