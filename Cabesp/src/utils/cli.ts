export type TipoDownload = 'all' | 'analise' | 'pagamento';

export function getPeriodoArgs(): { inicio?: string; fim?: string } {
  const args = process.argv.slice(2);
  const get = (k: string) => {
    const a = args.find((x) => x.startsWith(`--${k}=`));
    return a ? a.split('=').slice(1).join('=') : undefined;
  };
  return { inicio: get('inicio'), fim: get('fim') };
}

export function getTipoArg(): TipoDownload {
  const args = process.argv.slice(2);
  const a = args.find((x) => x.startsWith('--tipo='));
  const v = a ? a.split('=')[1] : undefined;
  if (v === 'analise' || v === 'pagamento') return v;
  return 'all';
}
