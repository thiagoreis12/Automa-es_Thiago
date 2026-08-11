export function sanitizeForFilename(nome: string): string {
  return nome
    .replace(/[/\\:*?"<>|]+/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '') || 'sem-nome';
}
