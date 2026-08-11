import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { getDateMode, getSearchDates, getMonthlySearchRanges } from '../dates.js';

describe('dates', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    vi.resetModules();
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  describe('getDateMode', () => {
    it('should return "today" when DATE_MODE is not set', () => {
      delete process.env.DATE_MODE;
      expect(getDateMode()).toBe('today');
    });

    it('should return "today" when DATE_MODE is "today"', () => {
      process.env.DATE_MODE = 'today';
      expect(getDateMode()).toBe('today');
    });

    it('should return "custom" when DATE_MODE is "custom"', () => {
      process.env.DATE_MODE = 'custom';
      expect(getDateMode()).toBe('custom');
    });

    it('should return "custom" when DATE_MODE is "CUSTOM" (case insensitive)', () => {
      process.env.DATE_MODE = 'CUSTOM';
      expect(getDateMode()).toBe('custom');
    });

    it('should return "today" for invalid DATE_MODE values', () => {
      process.env.DATE_MODE = 'invalid';
      expect(getDateMode()).toBe('today');
    });
  });

  describe('getSearchDates', () => {
    it('should return today date for both fields when mode is "today"', () => {
      process.env.DATE_MODE = 'today';
      const result = getSearchDates();

      const today = new Date();
      const expectedDay = String(today.getDate()).padStart(2, '0');
      const expectedMonth = String(today.getMonth() + 1).padStart(2, '0');
      const expectedYear = today.getFullYear();
      const expectedDate = `${expectedDay}/${expectedMonth}/${expectedYear}`;

      expect(result.initial).toBe(expectedDate);
      expect(result.final).toBe(expectedDate);
    });

    it('should return custom dates when mode is "custom"', () => {
      process.env.DATE_MODE = 'custom';
      process.env.DATE_INITIAL = '01/01/2024';
      process.env.DATE_FINAL = '31/12/2024';

      const result = getSearchDates();

      expect(result.initial).toBe('01/01/2024');
      expect(result.final).toBe('31/12/2024');
    });

    it('should throw error when custom mode is set but dates are missing', () => {
      process.env.DATE_MODE = 'custom';
      delete process.env.DATE_INITIAL;
      delete process.env.DATE_FINAL;

      expect(() => getSearchDates()).toThrow('DATE_MODE=custom requer DATE_INITIAL e DATE_FINAL no .env');
    });

    it('should throw error when custom mode is set but only initial date is provided', () => {
      process.env.DATE_MODE = 'custom';
      process.env.DATE_INITIAL = '01/01/2024';
      delete process.env.DATE_FINAL;

      expect(() => getSearchDates()).toThrow('DATE_MODE=custom requer DATE_INITIAL e DATE_FINAL no .env');
    });
  });

  describe('getMonthlySearchRanges', () => {
    it('fatia o periodo em meses fechados (01/01 a 30/06)', () => {
      process.env.DATE_MODE = 'custom';
      process.env.DATE_INITIAL = '01/01/2026';
      process.env.DATE_FINAL = '30/06/2026';

      const ranges = getMonthlySearchRanges();

      expect(ranges).toEqual([
        { initial: '01/01/2026', final: '31/01/2026' },
        { initial: '01/02/2026', final: '28/02/2026' },
        { initial: '01/03/2026', final: '31/03/2026' },
        { initial: '01/04/2026', final: '30/04/2026' },
        { initial: '01/05/2026', final: '31/05/2026' },
        { initial: '01/06/2026', final: '30/06/2026' },
      ]);
    });

    it('respeita o dia de inicio no primeiro mes e o dia de fim no ultimo', () => {
      process.env.DATE_MODE = 'custom';
      process.env.DATE_INITIAL = '15/01/2026';
      process.env.DATE_FINAL = '20/03/2026';

      const ranges = getMonthlySearchRanges();

      expect(ranges).toEqual([
        { initial: '15/01/2026', final: '31/01/2026' },
        { initial: '01/02/2026', final: '28/02/2026' },
        { initial: '01/03/2026', final: '20/03/2026' },
      ]);
    });

    it('trata ano bissexto (fevereiro de 2028 com 29 dias)', () => {
      process.env.DATE_MODE = 'custom';
      process.env.DATE_INITIAL = '01/02/2028';
      process.env.DATE_FINAL = '31/03/2028';

      const ranges = getMonthlySearchRanges();

      expect(ranges[0]).toEqual({ initial: '01/02/2028', final: '29/02/2028' });
    });

    it('lida com virada de ano', () => {
      process.env.DATE_MODE = 'custom';
      process.env.DATE_INITIAL = '10/11/2025';
      process.env.DATE_FINAL = '05/01/2026';

      const ranges = getMonthlySearchRanges();

      expect(ranges).toEqual([
        { initial: '10/11/2025', final: '30/11/2025' },
        { initial: '01/12/2025', final: '31/12/2025' },
        { initial: '01/01/2026', final: '05/01/2026' },
      ]);
    });

    it('retorna um unico range quando inicio e fim estao no mesmo mes', () => {
      process.env.DATE_MODE = 'custom';
      process.env.DATE_INITIAL = '05/03/2026';
      process.env.DATE_FINAL = '27/03/2026';

      const ranges = getMonthlySearchRanges();

      expect(ranges).toEqual([{ initial: '05/03/2026', final: '27/03/2026' }]);
    });

    it('retorna vazio quando o fim e anterior ao inicio', () => {
      process.env.DATE_MODE = 'custom';
      process.env.DATE_INITIAL = '01/06/2026';
      process.env.DATE_FINAL = '01/03/2026';

      expect(getMonthlySearchRanges()).toHaveLength(0);
    });
  });
});
