import { describe, it, expect } from 'vitest';
import { fatiarPeriodo, fatiarPorMes } from '../dateChunks.js';

describe('fatiarPeriodo', () => {
  it('divide em janelas de 90 dias', () => {
    const chunks = fatiarPeriodo('01/01/2025', '31/07/2026', 90);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks[0].inicio).toBe('01/01/2025');
    expect(chunks[chunks.length - 1].fim).toBe('31/07/2026');
  });

  it('periodo curto gera uma janela', () => {
    const chunks = fatiarPeriodo('01/01/2025', '15/01/2025', 90);
    expect(chunks).toHaveLength(1);
    expect(chunks[0]).toEqual({ inicio: '01/01/2025', fim: '15/01/2025' });
  });
});

describe('fatiarPorMes', () => {
  it('gera uma janela por mes-calendario, sem cruzar a virada', () => {
    const meses = fatiarPorMes('01/07/2025', '10/09/2026');
    expect(meses).toHaveLength(15);
    expect(meses[0]).toEqual({ inicio: '01/07/2025', fim: '31/07/2025' });
    expect(meses[1]).toEqual({ inicio: '01/08/2025', fim: '31/08/2025' });
    expect(meses[7]).toEqual({ inicio: '01/02/2026', fim: '28/02/2026' });
    expect(meses[14]).toEqual({ inicio: '01/09/2026', fim: '10/09/2026' });
  });

  it('respeita o dia inicial no primeiro mes', () => {
    const meses = fatiarPorMes('15/03/2025', '20/04/2025');
    expect(meses).toEqual([
      { inicio: '15/03/2025', fim: '31/03/2025' },
      { inicio: '01/04/2025', fim: '20/04/2025' },
    ]);
  });

  it('mesmo mes gera uma janela', () => {
    expect(fatiarPorMes('05/01/2025', '25/01/2025')).toEqual([
      { inicio: '05/01/2025', fim: '25/01/2025' },
    ]);
  });
});
