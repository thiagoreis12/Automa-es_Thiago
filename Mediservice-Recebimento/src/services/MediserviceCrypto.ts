import CryptoJS from 'crypto-js';

const SALT = CryptoJS.enc.Base64.parse('bTNkMVMmcnZpY2VfUzRMdA==');

/** Descriptografa respostas AES do portal Mediservice (mesmo algoritmo do Angular). */
export function decryptMediserviceAES(encrypted: string, keyStr: string): string {
  const normalizedKey = keyStr.replace(/^"|"$/g, '').trim();
  const t = CryptoJS.enc.Utf8.parse(atob(normalizedKey));
  const derived = CryptoJS.PBKDF2(t, SALT, { keySize: 12, iterations: 1000, hasher: CryptoJS.algo.SHA1 });
  const hex = CryptoJS.enc.Hex.stringify(derived);
  const aesKey = CryptoJS.enc.Hex.parse(hex.substring(0, 64));
  const iv = CryptoJS.enc.Hex.parse(hex.substring(64));
  const dec = CryptoJS.AES.decrypt(encrypted, aesKey, { iv });
  return CryptoJS.enc.Utf16LE.stringify(dec);
}

export function parseMediserviceKeyResponse(body: string): string {
  try {
    const parsed = JSON.parse(body) as unknown;
    if (typeof parsed === 'string') return parsed;
    if (parsed && typeof parsed === 'object') {
      const obj = parsed as Record<string, string>;
      return obj.key || obj.data || obj.Key || body;
    }
  } catch {
    /* texto puro */
  }
  return body.trim();
}
