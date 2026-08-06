import { describe, it, expect } from 'vitest';
import { buildMonthRange } from './dates.js';

describe('buildMonthRange', () => {
  it('gera os meses de 01/2026 ate 06/2026', () => {
    const result = buildMonthRange('01/2026', '06/2026');
    expect(result.map((r) => r.label)).toEqual([
      '01/2026',
      '02/2026',
      '03/2026',
      '04/2026',
      '05/2026',
      '06/2026',
    ]);
  });

  it('vira o ano corretamente', () => {
    const result = buildMonthRange('11/2025', '02/2026');
    expect(result.map((r) => r.label)).toEqual([
      '11/2025',
      '12/2025',
      '01/2026',
      '02/2026',
    ]);
  });

  it('lanca erro quando o intervalo esta invertido', () => {
    expect(() => buildMonthRange('06/2026', '01/2026')).toThrow();
  });

  it('lanca erro para formato de data invalido', () => {
    expect(() => buildMonthRange('13/2026', '01/2026')).toThrow();
  });
});
