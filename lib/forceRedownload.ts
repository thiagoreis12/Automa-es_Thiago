/** Ver lib/forceRedownload.js */
export function isForceRedownload(): boolean {
  const v = (process.env.FORCE_REDOWNLOAD ?? 'true').trim().toLowerCase();
  return !['0', 'false', 'no', 'off'].includes(v);
}
