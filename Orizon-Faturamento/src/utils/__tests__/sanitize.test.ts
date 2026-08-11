import { describe, it, expect } from 'vitest';
import { sanitizeForFilename } from '../sanitize.js';

describe('sanitizeForFilename', () => {
  it('troca "/" por "-" (caso Bco do Brasil / CASSI)', () => {
    expect(sanitizeForFilename('Bco do Brasil / CASSI (PB)')).toBe('Bco do Brasil - CASSI (PB)');
  });

  it('remove todos os chars proibidos de nome de arquivo', () => {
    expect(sanitizeForFilename('a\\b/c:d*e?f"g<h>i|j')).toBe('a-b-c-d-e-f-g-h-i-j');
  });

  it('colapsa espacos e faz trim', () => {
    expect(sanitizeForFilename('  Empresa   XPTO  ')).toBe('Empresa XPTO');
  });

  it('mantem nome normal inalterado', () => {
    expect(sanitizeForFilename('INEP Instituto')).toBe('INEP Instituto');
  });

  it('remove ponto/espaco no fim (Windows nao abre pasta terminada em ".")', () => {
    expect(sanitizeForFilename('LIFE EMPRESARIAL SAUDE LTDA.')).toBe('LIFE EMPRESARIAL SAUDE LTDA');
    expect(sanitizeForFilename('Empresa...')).toBe('Empresa');
    expect(sanitizeForFilename('Nome. ')).toBe('Nome');
  });
});
