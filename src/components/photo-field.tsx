'use client';
import { useId, useState } from 'react';
import { MAX_PHOTO_BYTES, photoMime } from '@/domain/photos';
export function PhotoField({
  required = false,
  label = 'Photo (optional)',
}: {
  required?: boolean;
  label?: string;
}) {
  const id = useId();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function prepare(input: HTMLInputElement) {
    setError('');
    const file = input.files?.[0];
    if (!file) return;
    if (
      file.size > MAX_PHOTO_BYTES ||
      !photoMime(new Uint8Array(await file.slice(0, 16).arrayBuffer()))
    ) {
      input.value = '';
      setError('Choose a JPEG, PNG or WebP photo of up to 5 MB.');
      return;
    }
    // Keep enhanced form requests below Vercel's function payload limit; server verifies again.
    if (file.size <= 3 * 1024 * 1024) return;
    setBusy(true);
    const buttons = input.form?.querySelectorAll<HTMLButtonElement>('button[type="submit"]');
    buttons?.forEach((b) => (b.disabled = true));
    try {
      const image = await createImageBitmap(file);
      const ratio = Math.min(1, 1600 / Math.max(image.width, image.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(image.width * ratio);
      canvas.height = Math.round(image.height * ratio);
      const context = canvas.getContext('2d');
      if (!context) throw new Error();
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      image.close();
      const blob = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error())), 'image/webp', 0.85),
      );
      if (blob.size > 3 * 1024 * 1024) throw new Error();
      const transfer = new DataTransfer();
      transfer.items.add(new File([blob], 'photo.webp', { type: 'image/webp' }));
      input.files = transfer.files;
    } catch {
      input.value = '';
      setError('This photo could not be prepared. Try a smaller photo.');
    } finally {
      setBusy(false);
      buttons?.forEach((b) => (b.disabled = false));
    }
  }
  return (
    <div className="upload-field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        name="photoFile"
        type="file"
        accept="image/jpeg,image/png,image/webp"
        required={required}
        aria-describedby={`${id}-help`}
        aria-invalid={!!error}
        onChange={(e) => void prepare(e.currentTarget)}
      />
      <p id={`${id}-help`} role={error ? 'alert' : undefined}>
        {error || (busy ? 'Preparing photo…' : 'JPEG, PNG or WebP · Up to 5 MB')}
      </p>
    </div>
  );
}
