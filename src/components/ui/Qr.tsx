import qrcode from 'qrcode-generator';
import { useMemo } from 'react';

/** Real, scannable QR code (asset ID / asset URL). */
export function QrCode({ value, size = 120, label }: { value: string; size?: number; label?: string }) {
  const { path, n } = useMemo(() => {
    const qr = qrcode(0, 'M');
    qr.addData(value);
    qr.make();
    const count = qr.getModuleCount();
    let p = '';
    for (let r = 0; r < count; r++) for (let c = 0; c < count; c++) if (qr.isDark(r, c)) p += `M${c},${r}h1v1h-1z`;
    return { path: p, n: count };
  }, [value]);
  return (
    <svg width={size} height={size} viewBox={`-2 -2 ${n + 4} ${n + 4}`} role="img" aria-label={label ?? `QR code for ${value}`} style={{ background: '#fff', borderRadius: 4 }} shapeRendering="crispEdges">
      <path d={path} fill="#0F2D3D" />
    </svg>
  );
}

// Code 128 bar/space widths for symbol values 0–106 (each string = 6 module widths: bar, space, bar, space, bar, space; 106 = stop has 7).
const C128 = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213', '221312', '231212', '112232', '122132', '122231', '113222',
  '123122', '123221', '223211', '221132', '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211', '212123', '212321',
  '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313', '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121',
  '313121', '211331', '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111', '314111', '221411', '431111', '111224',
  '111422', '121124', '121421', '141122', '141221', '112214', '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141', '214121', '412121', '111143', '111341', '131141', '114113',
  '114311', '411113', '411311', '113141', '114131', '311141', '411131', '211412', '211214', '211232', '2331112',
];

/** Encodes printable ASCII as Code 128 set B: start B (104), data, mod-103 checksum, stop. Returns module widths. */
export function code128(value: string): number[] {
  const codes = [104];
  for (const ch of value) {
    const c = ch.charCodeAt(0);
    codes.push(c >= 32 && c <= 126 ? c - 32 : 0);
  }
  const check = codes.reduce((s, c, i) => s + c * (i === 0 ? 1 : i), 0) % 103;
  return [...codes, check, 106].flatMap((c) => C128[c].split('').map(Number));
}

/** Real, scannable Code 128 barcode (USB / Bluetooth handheld scanners) with the asset ID printed under it. */
export function Barcode({ value, height = 34, showText = true }: { value: string; height?: number; showText?: boolean }) {
  const bars = useMemo(() => code128(value), [value]);
  const quiet = 10; // quiet zone in modules on each side, needed by scanners
  let x = quiet;
  const rects: JSX.Element[] = [];
  bars.forEach((w, i) => { if (i % 2 === 0) rects.push(<rect key={i} x={x} y={0} width={w} height={height} />); x += w; });
  const width = x + quiet;
  return (
    <span className="barcode" role="img" aria-label={`Barcode ${value}`} style={{ display: 'block' }}>
      <svg viewBox={`0 0 ${width} ${height}`} width="100%" height={height} preserveAspectRatio="none" shapeRendering="crispEdges" style={{ background: '#fff', display: 'block' }}><g fill="#000">{rects}</g></svg>
      {showText && <span style={{ display: 'block', textAlign: 'center', fontFamily: 'ui-monospace, Menlo, Consolas, monospace', fontSize: 9, letterSpacing: 1, lineHeight: 1.2, color: '#000' }}>{value}</span>}
    </span>
  );
}
