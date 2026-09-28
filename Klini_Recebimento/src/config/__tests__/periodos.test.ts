import { describe, it, expect } from 'vitest';
import { normalizarCompetencia, getCompetencia, slugCompetencia } from '../periodos.js';

describe('normalizarCompetencia', () => {
  it('MM/AAAA', () => expect(normalizarCompetencia('06/2026')).toBe('06/2026'));
  it('M/AAAA -> zero', () => expect(normalizarCompetencia('6/2026')).toBe('06/2026'));
  it('AAAA-MM', () => expect(normalizarCompetencia('2026-06')).toBe('06/2026'));
  it('lixo', () => expect(normalizarCompetencia('xx')).toBeNull());
  it('mes invalido', () => expect(normalizarCompetencia('13/2026')).toBeNull());
});
describe('getCompetencia', () => {
  it('competencia unica', () => expect(getCompetencia({ competencia: '06/2026' }))
    .toEqual({ mesIni:'06/2026', mesFim:'06/2026', deData:'01/06/2026', ateData:'30/06/2026' }));
  it('de/ate (fev bissexto)', () => { const c=getCompetencia({ de:'02/2024', ate:'03/2024' });
    expect(c.deData).toBe('01/02/2024'); expect(c.ateData).toBe('31/03/2024'); });
});
describe('slugCompetencia', () => {
  it('mesmo mes', () => expect(slugCompetencia({mesIni:'06/2026',mesFim:'06/2026',deData:'01/06/2026',ateData:'30/06/2026'})).toBe('06-2026'));
  it('intervalo', () => expect(slugCompetencia({mesIni:'05/2026',mesFim:'07/2026',deData:'01/05/2026',ateData:'31/07/2026'})).toBe('05-2026_a_07-2026'));
});
