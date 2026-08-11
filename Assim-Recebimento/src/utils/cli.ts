export function getCompanyArg(): string | null {
  const args = process.argv.slice(2);

  for (const arg of args) {
    if (arg.startsWith('--company=')) {
      return arg.split('=')[1] || null;
    }
    if (arg === '--company' || arg === '-c') {
      const index = args.indexOf(arg);
      return args[index + 1] || null;
    }
  }

  return null;
}

/** Lê um argumento --nome=valor (ou "--nome valor"). */
export function getArg(nome: string): string | null {
  const args = process.argv.slice(2);
  for (const a of args) {
    if (a.startsWith(`--${nome}=`)) return a.split('=').slice(1).join('=') || null;
  }
  const i = args.indexOf(`--${nome}`);
  if (i >= 0) return args[i + 1] || null;
  return null;
}

/** Args de competencia: --periodo / --inicio / --fim (YYYYMM ou MM/YYYY). */
export function getPeriodoArgs(): { periodo: string | null; inicio: string | null; fim: string | null } {
  return { periodo: getArg('periodo'), inicio: getArg('inicio'), fim: getArg('fim') };
}

export function isInteractive(): boolean {
  return process.stdin.isTTY === true && process.env.NODE_ENV !== 'production';
}

export function isDevelopment(): boolean {
  return process.env.NODE_ENV !== 'production';
}
