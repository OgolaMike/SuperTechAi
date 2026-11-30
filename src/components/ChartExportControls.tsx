import { useState } from 'react';
import { Download, Share2 } from 'lucide-react';

type ChartDetail = { label: string; value: string };
type Props = {
  svgRef: React.RefObject<SVGSVGElement>;
  filename: string;
  title: string;
  shareText: string;
  details: ChartDetail[];
};

export function ChartExportControls({ svgRef, filename, title, shareText, details }: Props) {
  const [busy, setBusy] = useState(false);

  async function exportImage(share: boolean) {
    const svg = svgRef.current;
    if (!svg || busy) return;
    setBusy(true);
    let svgUrl = '';
    try {
      const clone = svg.cloneNode(true) as SVGSVGElement;
      clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      const box = svg.viewBox.baseVal;
      const width = Math.max(1, Math.round(box.width || 1440));
      const height = Math.max(1, Math.round(box.height || 620));
      clone.setAttribute('width', String(width));
      clone.setAttribute('height', String(height));
      svgUrl = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(clone)], { type: 'image/svg+xml;charset=utf-8' }));
      const chartImage = new Image();
      chartImage.decoding = 'async';
      chartImage.src = svgUrl;
      await new Promise<void>((resolve, reject) => {
        chartImage.onload = () => resolve();
        chartImage.onerror = () => reject(new Error('Chart could not be prepared for export.'));
      });

      const headerHeight = 184;
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height + headerHeight;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Image export is unavailable on this device.');
      context.fillStyle = '#080d18';
      context.fillRect(0, 0, canvas.width, canvas.height);

      const logo = new Image();
      logo.decoding = 'async';
      logo.src = new URL('/supertechai-logo.png', window.location.origin).toString();
      await new Promise<void>((resolve, reject) => {
        logo.onload = () => resolve();
        logo.onerror = () => reject(new Error('The official SuperTech AI logo could not be loaded.'));
      });
      const scale = Math.min(84 / logo.naturalWidth, 84 / logo.naturalHeight);
      context.drawImage(logo, 24, 14, logo.naturalWidth * scale, logo.naturalHeight * scale);
      context.fillStyle = '#f8fafc';
      context.font = '800 27px Arial, sans-serif';
      context.fillText('SUPERTECH AI', 126, 43);
      context.fillStyle = '#93c5fd';
      context.font = '14px Arial, sans-serif';
      context.fillText('Be part of the AI revolution.', 128, 68);

      const columns = Math.min(4, Math.max(1, details.length));
      const cellWidth = (width - 48) / columns;
      details.forEach((detail, index) => {
        const row = Math.floor(index / columns);
        const col = index % columns;
        const x = 24 + col * cellWidth;
        const y = 111 + row * 42;
        context.fillStyle = '#94a3b8';
        context.font = '700 10px Arial, sans-serif';
        context.fillText(detail.label.toUpperCase(), x, y);
        context.fillStyle = '#f8fafc';
        context.font = '700 15px Arial, sans-serif';
        context.fillText(detail.value, x, y + 19, cellWidth - 12);
      });
      context.drawImage(chartImage, 0, headerHeight, width, height);
      const png = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Could not create the chart image.')), 'image/png');
      });
      const file = new File([png], filename, { type: 'image/png' });
      if (share && navigator.share && (!navigator.canShare || navigator.canShare({ files: [file] }))) {
        await navigator.share({ title, text: shareText, files: [file] });
      } else {
        const downloadUrl = URL.createObjectURL(png);
        const link = document.createElement('a');
        link.href = downloadUrl;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(downloadUrl);
      }
    } catch (error) {
      console.error('SuperTech AI chart export failed:', error);
    } finally {
      if (svgUrl) URL.revokeObjectURL(svgUrl);
      setBusy(false);
    }
  }

  return <div className="flex flex-wrap items-center gap-2 border-t border-white/10 bg-[#0c1423] px-4 py-3">
    <button type="button" onClick={() => void exportImage(true)} disabled={busy} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-amber-300/40 bg-amber-300/10 px-3 py-2 text-xs font-semibold text-amber-100 hover:bg-amber-300/20 disabled:opacity-50">
      <Share2 className="h-4 w-4" />{busy ? 'Preparing image…' : 'Share image'}
    </button>
    <button type="button" onClick={() => void exportImage(false)} disabled={busy} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-white/20 bg-white/[0.04] px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10 disabled:opacity-50">
      <Download className="h-4 w-4" />Download
    </button>
  </div>;
}
