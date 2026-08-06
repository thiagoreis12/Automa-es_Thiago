import { describe, it, expect } from 'vitest';
import { fatiarPeriodo } from '../dateChunks.js';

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
