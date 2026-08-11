/**
 * Utilitarios de linha de comando
 */

/**
 * Retorna o argumento --company se fornecido
 * Exemplo: npm run dev -- --company=ortodoc
 */
export function getCompanyArg(): string | null {
  const args = process.argv.slice(2);

  for (const arg of args) {
    if (arg.startsWith('--company=')) {
      return arg.split('=')[1].toLowerCase();
    }
  }

  return null;
}

/**
 * Verifica se o processo esta sendo executado em modo interativo (terminal)
 */
export function isInteractive(): boolean {
  return process.stdin.isTTY === true;
}
