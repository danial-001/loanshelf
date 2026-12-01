'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { scannedTag } from '@/domain/qr';
import { Icon } from './icons';
type Detector = { detect(video: HTMLVideoElement): Promise<{ rawValue: string }[]> };
type DetectorConstructor = {
  new (options: { formats: string[] }): Detector;
  getSupportedFormats(): Promise<string[]>;
};
export function Scanner({ appUrl }: { appUrl: string }) {
  const video = useRef<HTMLVideoElement>(null),
    stream = useRef<MediaStream | null>(null),
    controls = useRef<{ stop(): void } | null>(null),
    frame = useRef(0),
    active = useRef(false);
  const [scanning, setScanning] = useState(false),
    [message, setMessage] = useState('');
  const router = useRouter();
  const stop = useCallback(() => {
    active.current = false;
    cancelAnimationFrame(frame.current);
    controls.current?.stop();
    controls.current = null;
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    if (video.current) video.current.srcObject = null;
    setScanning(false);
  }, []);
  useEffect(() => () => stop(), [stop]);
  function found(value: string) {
    const tag = scannedTag(value, appUrl);
    if (!tag) {
      setMessage('That QR code isn’t a LoanShelf label. Try the asset tag instead.');
      return;
    }
    stop();
    router.push(`/desk?tag=${encodeURIComponent(tag)}`);
  }
  async function start() {
    setMessage('');
    setScanning(true);
    active.current = true;
    try {
      if (!video.current || !navigator.mediaDevices?.getUserMedia) throw new Error();
      const Native = (window as unknown as { BarcodeDetector?: DetectorConstructor })
        .BarcodeDetector;
      if (Native && (await Native.getSupportedFormats()).includes('qr_code')) {
        const detector = new Native({ formats: ['qr_code'] });
        stream.current = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
        if (!active.current) {
          stream.current.getTracks().forEach((t) => t.stop());
          return;
        }
        video.current.srcObject = stream.current;
        await video.current.play();
        const read = async () => {
          if (!active.current || !video.current) return;
          try {
            const results = await detector.detect(video.current);
            if (results[0]) found(results[0].rawValue);
          } catch {
            /* A frame may not yet be readable. */
          }
          if (active.current) frame.current = requestAnimationFrame(() => void read());
        };
        void read();
      } else {
        const { BrowserQRCodeReader } = await import('@zxing/browser');
        if (!active.current) return;
        controls.current = await new BrowserQRCodeReader().decodeFromConstraints(
          { video: { facingMode: { ideal: 'environment' } }, audio: false },
          video.current,
          (result) => {
            if (active.current && result) found(result.getText());
          },
        );
        if (!active.current) controls.current.stop();
      }
    } catch {
      stop();
      setMessage('Camera unavailable or permission denied. You can type the asset tag below.');
      document.getElementById('desk-tag')?.focus();
    }
  }
  return (
    <div>
      <div className="scanner-controls">
        <button
          className="button secondary"
          type="button"
          onClick={() => (scanning ? stop() : void start())}
        >
          <Icon name="scan" />
          {scanning ? 'Stop camera' : 'Scan a QR label'}
        </button>
        <span className="muted" style={{ fontSize: 11 }}>
          Or use the asset tag
        </span>
      </div>
      <video
        className="camera-preview"
        ref={video}
        hidden={!scanning}
        playsInline
        muted
        aria-label="Camera preview for QR scanning"
      />
      {message && (
        <p className="feedback" role="status" style={{ marginTop: 12 }}>
          {message}
        </p>
      )}
    </div>
  );
}
