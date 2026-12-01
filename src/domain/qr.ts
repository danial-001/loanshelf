import { assetTagPattern } from './booking';
export function scannedTag(value: string, appOrigin: string) {
  if (assetTagPattern.test(value)) return value;
  try {
    const url = new URL(value);
    const tag = /^\/s\/(LS-\d{4})\/?$/.exec(url.pathname)?.[1];
    return url.origin === new URL(appOrigin).origin && tag ? tag : null;
  } catch {
    return null;
  }
}

const passPattern = /^BK-[A-Z0-9]{5}$/;
/**
 * Where a scanned or typed value should open at the desk: an asset tag, a pickup-pass code,
 * or a LoanShelf label/pass URL from this app's origin. Anything else is rejected.
 */
export function scannedTarget(raw: string, appOrigin: string) {
  const value = raw.trim().toUpperCase();
  if (assetTagPattern.test(value)) return { tag: value };
  if (passPattern.test(value)) return { code: value };
  try {
    const url = new URL(raw.trim());
    if (url.origin !== new URL(appOrigin).origin) return null;
    const tag = /^\/s\/(LS-\d{4})\/?$/.exec(url.pathname)?.[1];
    if (tag) return { tag };
    const code = /^\/p\/(BK-[A-Z0-9]{5})\/?$/.exec(url.pathname)?.[1];
    return code ? { code } : null;
  } catch {
    return null;
  }
}
