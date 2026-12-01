import { describe, expect, it } from 'vitest';
import { photoMime } from '../../src/domain/photos';
import { scannedTag } from '../../src/domain/qr';
describe('QR label boundary', () => {
  it('accepts typed tags and own-origin label URLs', () => {
    expect(scannedTag('LS-0001', 'https://loanshelf.example')).toBe('LS-0001');
    expect(scannedTag('https://loanshelf.example/s/LS-0042', 'https://loanshelf.example')).toBe(
      'LS-0042',
    );
  });
  it.each([
    'https://other.example/s/LS-0001',
    'https://loanshelf.example/items/LS-0001',
    'javascript:alert(1)',
    'LS-123',
    'LS-0001/../../desk',
  ])('rejects unrelated/invalid QR contents %s', (value) =>
    expect(scannedTag(value, 'https://loanshelf.example')).toBeNull(),
  );
});
describe('photo magic bytes', () => {
  it('recognizes all permitted formats', () => {
    expect(photoMime(Uint8Array.from([255, 216, 255]))).toBe('image/jpeg');
    expect(photoMime(Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]))).toBe('image/png');
    expect(photoMime(new TextEncoder().encode('RIFF1234WEBP'))).toBe('image/webp');
  });
  it.each(['<svg onload="alert(1)"/>', '<html>image.jpg</html>', 'RIFFnotwebp', ''])(
    'rejects renamed or incomplete files',
    (data) => expect(photoMime(new TextEncoder().encode(data))).toBeNull(),
  );
});
