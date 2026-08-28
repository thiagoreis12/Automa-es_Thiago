/** Resolve pasta de downloads: DOWNLOADS_DIR (absoluto ou relativo ao cwd) ou fallback. */
const path = require('path');

function resolveDownloadsDir(cwd = process.cwd(), fallback = 'downloads') {
  const env = (process.env.DOWNLOADS_DIR || '').trim();
  if (!env) return path.join(cwd, fallback);
  return path.isAbsolute(env) ? env : path.join(cwd, env);
}

module.exports = { resolveDownloadsDir };
