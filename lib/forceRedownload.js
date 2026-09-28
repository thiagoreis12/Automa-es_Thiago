/**
 * Padrão do repositório: ao baixar demonstrativos, re-baixar mesmo se já existir
 * histórico/arquivo (operador cria pastas novas a cada solicitação).
 *
 * FORCE_REDOWNLOAD=false | 0 | no | off  → volta a pular duplicatas onde implementado.
 */
function isForceRedownload() {
  const v = (process.env.FORCE_REDOWNLOAD ?? 'true').trim().toLowerCase();
  return !['0', 'false', 'no', 'off'].includes(v);
}

module.exports = { isForceRedownload };
