/** Lê args de linha de comando: --company=<id> | --all, --inicio=..., --fim=... */
export function getCompanyArg(): string | undefined {
  const args = process.argv.slice(2);
  if (args.includes('--all')) return '--all';
  const c = args.find((a) => a.startsWith('--company='));
  return c ? c.split('=')[1] : undefined;
}

export function getPeriodoArgs(): { inicio?: string; fim?: string } {
  const args = process.argv.slice(2);
  const get = (k: string) => {
    const a = args.find((x) => x.startsWith(`--${k}=`));
    return a ? a.split('=').slice(1).join('=') : undefined;
  };
  return { inicio: get('inicio'), fim: get('fim') };
}

export function getCompetenciaArgs(): { competencia?: string; de?: string; ate?: string } {
  const a = process.argv.slice(2); const g = (k: string) => { const x = a.find(v => v.startsWith(`--${k}=`)); return x ? x.split('=').slice(1).join('=') : undefined; };
  return { competencia: g('competencia'), de: g('de'), ate: g('ate') };
}
/**
 * `--pdf-analise` (alias `--pdf`): alem do XML, baixar tambem os PDFs de analise. Fica FORA do
 * padrao porque o PDF so pode ser baixado em serie (1 GET por guia, ~4s cada) enquanto o XML sai
 * num request so; em 54 guias sao ~240s contra ~5s.
 */
export function getFlags(): { pdfAnalise: boolean; status: string; retryFalhas: boolean } {
  const a = process.argv.slice(2); const st = a.find(v => v.startsWith('--status='));
  return {
    pdfAnalise: a.includes('--pdf-analise') || a.includes('--pdf'),
    status: st ? st.split('=')[1] : '',
    retryFalhas: a.includes('--retry-falhas'),
  };
}
