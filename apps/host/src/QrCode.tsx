import qrcode from 'qrcode-generator';
import { useMemo } from 'preact/hooks';

const QUIET_ZONE = 4;

/** The QR code's dark modules as one SVG path, one unit per module. */
export function qrPath(text: string): { size: number; path: string } {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const size = qr.getModuleCount();
  let path = '';
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      if (qr.isDark(row, col)) {
        path += `M${col} ${row}h1v1h-1z`;
      }
    }
  }
  return { size, path };
}

/** The join QR code (`qrcode-generator`, ADR-0006), drawn as SVG with a quiet zone. */
export function QrCode({ text }: { text: string }) {
  const { size, path } = useMemo(() => qrPath(text), [text]);
  const extent = size + 2 * QUIET_ZONE;
  return (
    <svg class="qr" viewBox={`${-QUIET_ZONE} ${-QUIET_ZONE} ${extent} ${extent}`} role="img" aria-label={`QR code for ${text}`} data-text={text}>
      <rect x={-QUIET_ZONE} y={-QUIET_ZONE} width={extent} height={extent} fill="#fff" />
      <path d={path} fill="#0B1440" shape-rendering="crispEdges" />
    </svg>
  );
}
