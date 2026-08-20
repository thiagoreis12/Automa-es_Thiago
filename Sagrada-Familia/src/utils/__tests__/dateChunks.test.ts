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
  it('divide o periodo em meses', () => {
    const chunks = fatiarPorMes('15/06/2026', '10/08/2026');
    expect(chunks).toEqual([
      { inicio: '15/06/2026', fim: '30/06/2026' },
      { inicio: '01/07/2026', fim: '31/07/2026' },
      { inicio: '01/08/2026', fim: '10/08/2026' },
    ]);
  });

  it('periodo dentro do mesmo mes gera uma janela', () => {
    const chunks = fatiarPorMes('01/07/2026', '31/07/2026');
    expect(chunks).toHaveLength(1);
    expect(chunks[0]).toEqual({ inicio: '01/07/2026', fim: '31/07/2026' });
  });
});
