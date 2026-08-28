/**
 * Sanitiza um texto para uso como nome de arquivo/pasta.
 *
 * Nomes de empresa costumam ter "/" (ex.: "BCO DO BRASIL / CASSI"), ":" e
 * outros caracteres que o SO trata como separador de caminho ou proibe em
 * nomes de arquivo. Sem isso, path.join interpreta "/" como subpasta e gera
 * ENOENT ao salvar.
 */
export function sanitizeForFilename(name: string): string {
  const sanitized = name
    .replace(/[\\/:*?"<>|]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
  if (!sanitized || sanitized === '.' || sanitized === '..' || /^\.+$/.test(sanitized)) {
    return 'unnamed';
  }
  return sanitized;
}
