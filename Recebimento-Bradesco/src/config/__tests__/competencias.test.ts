import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  getCompetenciaInicial,
  getCompetenciaFinal,
  getCompetenciasRange,
  getQuinzenas,
  formatCompetenciaDisplay,
  Competencia
} from '../competencias.js';

describe('competencias', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    vi.resetModules();
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  describe('getCompetenciaInicial (modo custom)', () => {
    it('deriva a competencia inicial de DATE_INITIAL', () => {
      process.env.DATE_MODE = 'custom';
      process.env.DATE_INITIAL = '01/01/2026';
      process.env.DATE_FINAL = '30/06/2026';

      const result = getCompetenciaInicial();
      expect(result.formatted).toBe('01/2026');
      expect(result.mes).toBe(1);
      expect(result.ano).toBe(2026);
    });
  });

  describe('getCompetenciaFinal (modo custom)', () => {
    it('deriva a competencia final de DATE_FINAL', () => {
      process.env.DATE_MODE = 'custom';
      process.env.DATE_INITIAL = '01/01/2026';
      process.env.DATE_FINAL = '30/06/2026';

      const result = getCompetenciaFinal();
      expect(result.formatted).toBe('06/2026');
      expect(result.mes).toBe(6);
      expect(result.ano).toBe(2026);
    });

    it('usa o mes/ano exatos de DATE_FINAL mesmo em outro ano', () => {
      process.env.DATE_MODE = 'custom';
      process.env.DATE_INITIAL = '11/11/2025';
      process.env.DATE_FINAL = '15/02/2026';

      const result = getCompetenciaFinal();
      expect(result.formatted).toBe('02/2026');
    });
  });

  describe('getCompetenciasRange (modo custom)', () => {
    it('gera o intervalo inclusivo entre DATE_INITIAL e DATE_FINAL', () => {
      process.env.DATE_MODE = 'custom';
      process.env.DATE_INITIAL = '01/01/2026';
      process.env.DATE_FINAL = '30/06/2026';

      const result = getCompetenciasRange();

      expect(result.map((c) => c.formatted)).toEqual([
        '01/2026',
        '02/2026',
        '03/2026',
        '04/2026',
        '05/2026',
        '06/2026',
      ]);
    });

    it('lida com virada de ano', () => {
      process.env.DATE_MODE = 'custom';
      process.env.DATE_INITIAL = '01/11/2024';
      process.env.DATE_FINAL = '28/02/2025';

      const result = getCompetenciasRange();

      expect(result.map((c) => c.formatted)).toEqual([
        '11/2024',
        '12/2024',
        '01/2025',
        '02/2025',
      ]);
    });

    it('retorna uma unica competencia quando inicio e fim sao o mesmo mes', () => {
      process.env.DATE_MODE = 'custom';
      process.env.DATE_INITIAL = '05/05/2025';
      process.env.DATE_FINAL = '20/05/2025';

      const result = getCompetenciasRange();

      expect(result).toHaveLength(1);
      expect(result[0].formatted).toBe('05/2025');
    });

    it('retorna vazio quando o fim e anterior ao inicio', () => {
      process.env.DATE_MODE = 'custom';
      process.env.DATE_INITIAL = '01/06/2026';
      process.env.DATE_FINAL = '01/03/2026';

      const result = getCompetenciasRange();

      expect(result).toHaveLength(0);
    });
  });

  describe('getQuinzenas', () => {
    it('retorna as quinzenas 1 e 2', () => {
      const result = getQuinzenas();
      expect(result).toEqual(['1', '2']);
    });
  });

  describe('formatCompetenciaDisplay', () => {
    it('formata Janeiro', () => {
      const competencia: Competencia = { mes: 1, ano: 2025, formatted: '01/2025' };
      expect(formatCompetenciaDisplay(competencia)).toBe('Janeiro/2025');
    });

    it('formata Dezembro', () => {
      const competencia: Competencia = { mes: 12, ano: 2024, formatted: '12/2024' };
      expect(formatCompetenciaDisplay(competencia)).toBe('Dezembro/2024');
    });

    it('formata Marco', () => {
      const competencia: Competencia = { mes: 3, ano: 2025, formatted: '03/2025' };
      expect(formatCompetenciaDisplay(competencia)).toBe('Marco/2025');
    });
  });
});
