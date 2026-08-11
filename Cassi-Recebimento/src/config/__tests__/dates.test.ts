import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { getDateMode, getDateRange, getMonthlySearchRanges, parseDate } from '../dates.js';

describe('dates', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  describe('getDateMode', () => {
    it('deve retornar today por padrao', () => {
      delete process.env.DATE_MODE;
      expect(getDateMode()).toBe('today');
    });

    it('deve retornar custom quando configurado', () => {
      process.env.DATE_MODE = 'custom';
      expect(getDateMode()).toBe('custom');
    });
  });

  describe('getDateRange', () => {
    it('deve retornar data de hoje no modo today', () => {
      delete process.env.DATE_MODE;
      const range = getDateRange();
      expect(range.initial).toBe(range.final);
      expect(range.initial).toMatch(/^\d{2}\/\d{2}\/\d{4}$/);
    });

    it('deve retornar datas customizadas no modo custom', () => {
      process.env.DATE_MODE = 'custom';
      process.env.DATE_INITIAL = '01/01/2025';
      process.env.DATE_FINAL = '31/01/2025';

      const range = getDateRange();
      expect(range.initial).toBe('01/01/2025');
      expect(range.final).toBe('31/01/2025');
    });
  });

  describe('parseDate', () => {
    it('deve parsear data no formato DD/MM/YYYY', () => {
      const date = parseDate('15/06/2025');
      expect(date).toBeInstanceOf(Date);
      expect(date?.getDate()).toBe(15);
      expect(date?.getMonth()).toBe(5); // 0-indexed
      expect(date?.getFullYear()).toBe(2025);
    });

    it('deve parsear data no formato YYYY-MM-DD', () => {
      const date = parseDate('2025-06-15');
      expect(date).toBeInstanceOf(Date);
    });

    it('deve retornar null para string vazia', () => {
      expect(parseDate('')).toBeNull();
    });
  });

  describe('getMonthlySearchRanges', () => {
    beforeEach(() => {
      process.env.DATE_MODE = 'custom';
    });

    it('fatia janeiro..junho em 6 intervalos por mes fechado', () => {
      process.env.DATE_INITIAL = '01/01/2026';
      process.env.DATE_FINAL = '30/06/2026';

      expect(getMonthlySearchRanges()).toEqual([
        { initial: '01/01/2026', final: '31/01/2026' },
        { initial: '01/02/2026', final: '28/02/2026' },
        { initial: '01/03/2026', final: '31/03/2026' },
        { initial: '01/04/2026', final: '30/04/2026' },
        { initial: '01/05/2026', final: '31/05/2026' },
        { initial: '01/06/2026', final: '30/06/2026' },
      ]);
    });

    it('respeita o dia inicial do primeiro mes e o dia final do ultimo', () => {
      process.env.DATE_INITIAL = '15/01/2026';
      process.env.DATE_FINAL = '10/03/2026';

      expect(getMonthlySearchRanges()).toEqual([
        { initial: '15/01/2026', final: '31/01/2026' },
        { initial: '01/02/2026', final: '28/02/2026' },
        { initial: '01/03/2026', final: '10/03/2026' },
      ]);
    });

    it('um unico mes retorna um unico intervalo', () => {
      process.env.DATE_INITIAL = '05/02/2026';
      process.env.DATE_FINAL = '20/02/2026';

      expect(getMonthlySearchRanges()).toEqual([{ initial: '05/02/2026', final: '20/02/2026' }]);
    });

    it('atravessa a virada de ano', () => {
      process.env.DATE_INITIAL = '01/12/2025';
      process.env.DATE_FINAL = '31/01/2026';

      expect(getMonthlySearchRanges()).toEqual([
        { initial: '01/12/2025', final: '31/12/2025' },
        { initial: '01/01/2026', final: '31/01/2026' },
      ]);
    });
  });
});
