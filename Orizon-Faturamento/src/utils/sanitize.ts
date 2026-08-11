/**
 * Remove caracteres invalidos para nome de arquivo (Windows e Unix).
 *
 * Necessario porque o nome da empresa pode conter "/" (ex.: "Bco do Brasil /
 * CASSI (PB)"). Sem tratar, a "/" (ou "\") vira separador de pasta no path.join
 * e a gravacao do XML falha com ENOENT (a subpasta nao existe).
 *
 * Ex.: "Bco do Brasil / CASSI (PB)" -> "Bco do Brasil - CASSI (PB)"
 *
 * Tambem remove PONTO/ESPACO no fim: o Windows nao permite pasta/arquivo terminando
 * em "." ou " " — o Node cria, mas o Explorer nao consegue abrir (parece vazia).
 * Ex.: "LIFE EMPRESARIAL SAUDE LTDA." -> "LIFE EMPRESARIAL SAUDE LTDA"
 */
export function sanitizeForFilename(name: string): string {
  return (
    name
      .replace(/[\\/:*?"<>|]/g, '-') // separadores e chars proibidos -> "-"
      .replace(/\s+/g, ' ') // colapsa espacos
      .trim()
      .replace(/[. ]+$/, '') // remove ponto/espaco final (regra do Windows)
      .trim() || 'sem-nome'
  );
}
