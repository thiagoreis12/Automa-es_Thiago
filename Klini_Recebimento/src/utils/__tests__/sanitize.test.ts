import { describe, it, expect } from 'vitest';
import { sanitizeForFilename } from '../sanitize.js';

describe('sanitizeForFilename', () => {
  it('remove barras e caracteres proibidos', () => {
    expect(sanitizeForFilename('A/B:C*?')).not.toMatch(/[/\\:*?]/);
  });
  it('remove ponto/espaco no final (Windows)', () => {
    expect(sanitizeForFilename('LIFE EMPRESARIAL. ')).not.toMatch(/[. ]$/);
  });
});
