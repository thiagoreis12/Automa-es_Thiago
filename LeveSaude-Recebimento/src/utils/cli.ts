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
