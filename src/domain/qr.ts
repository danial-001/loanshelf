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
