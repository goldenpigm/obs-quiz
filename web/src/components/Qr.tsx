import qrcode from 'qrcode-generator';
import { useMemo } from 'preact/hooks';

function qrPath(url: string) {
  const qr = qrcode(0, 'M');
  qr.addData(url);
  qr.make();
  const n = qr.getModuleCount();
  let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
  return { n, d };
}

interface QrProps {
  url: string;
  margin?: number;
  label?: string;
}

export function Qr({ url, margin = 0, label }: QrProps) {
  const { n, d } = useMemo(() => qrPath(url), [url]);
  const size = n + margin * 2;
  return (
    <svg viewBox={`${-margin} ${-margin} ${size} ${size}`} shape-rendering="crispEdges" role={label ? 'img' : undefined} aria-label={label}>
      <path d={d} fill="#14102b" />
    </svg>
  );
}
