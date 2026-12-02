'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Eraser, Undo2, X } from 'lucide-react';
import { useUi } from '@/components/providers/app-providers';
import { api } from '@/lib/api/client';
import { errorMessage } from '@/lib/api/errors';

type Box = { x: number; y: number; w: number; h: number };
type Mode = 'blur' | 'pixelate' | 'fill';

/**
 * The logo tool. The admin drags boxes over the brand mark on the photo they can see; the server blurs exactly those areas and returns the
 * cleaned image, which replaces the original in the form (and removes the untouched file from storage).
 *
 * Coordinates are fractions of the image, so a box drawn here lands on the same spot in the full-size file.
 */
export function LogoBlurTool({ images, onReplace, onClose }: { images: string[]; onReplace: (from: string, to: string) => void; onClose: () => void }) {
  const { notify } = useUi();
  const [index, setIndex] = useState(0);
  const [boxes, setBoxes] = useState<Box[]>([]);
  const [mode, setMode] = useState<Mode>('blur');
  const [strength, setStrength] = useState(0.17);
  const [erasing, setErasing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [drag, setDrag] = useState<{ startX: number; startY: number; x: number; y: number } | null>(null);
  const frame = useRef<HTMLDivElement | null>(null);
  const source = images[index] ?? '';

  useEffect(() => { setBoxes([]); setError(''); }, [index]);

  const point = useCallback((event: React.PointerEvent) => {
    const rect = frame.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)),
      y: Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height)),
    };
  }, []);

  const down = (event: React.PointerEvent) => {
    if (busy || erasing) return;
    const p = point(event);
    frame.current?.setPointerCapture(event.pointerId);
    setDrag({ startX: p.x, startY: p.y, x: p.x, y: p.y });
  };

  const move = (event: React.PointerEvent) => {
    if (!drag) return;
    const p = point(event);
    setDrag({ ...drag, x: p.x, y: p.y });
  };

  const up = () => {
    if (!drag) return;
    const box = {
      x: Math.min(drag.startX, drag.x), y: Math.min(drag.startY, drag.y),
      w: Math.abs(drag.x - drag.startX), h: Math.abs(drag.y - drag.startY),
    };
    setDrag(null);
    // A stray click is not a box.
    if (box.w < 0.01 || box.h < 0.01) return;
    setBoxes(current => [...current.slice(0, 11), box]);
    setErasing(false);
  };

  const live = useMemo(() => {
    if (!drag) return null;
    return {
      x: Math.min(drag.startX, drag.x), y: Math.min(drag.startY, drag.y),
      w: Math.abs(drag.x - drag.startX), h: Math.abs(drag.y - drag.startY),
    };
  }, [drag]);

  const apply = async () => {
    if (!source || boxes.length === 0 || busy) return;
    setBusy(true); setError('');
    try {
      const result = await api.admin.uploads.blurLogo(source, boxes.map(box => ({ ...box, mode, strength })));
      onReplace(source, result.url);
      notify('Logo hidden. The cleaned image replaced the original.');
      onClose();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  };

  if (!images.length) return null;

  return (
    <div className="logo-tool" role="dialog" aria-modal="true" aria-labelledby="logo-tool-title">
      <div className="logo-tool-panel">
        <header className="logo-tool-head">
          <div>
            <span className="eyebrow">Product imagery</span>
            <h2 id="logo-tool-title">Hide a brand mark</h2>
            <p>Drag a box over the logo. Repeat for every mark on the photo, then apply.</p>
          </div>
          <button type="button" className="admin-quiet-btn" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </header>

        {images.length > 1 && (
          <div className="logo-tool-picker">
            {images.map((url, position) => (
              <button key={url} type="button" className={position === index ? 'active' : ''} onClick={() => setIndex(position)} aria-label={`Image ${position + 1}`}>
                <img src={url} alt="" />
              </button>
            ))}
          </div>
        )}

        <div
          className="logo-tool-frame"
          ref={frame}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={() => setDrag(null)}
          role="application"
          aria-label="Drag to cover the logo"
        >
          <img src={source} alt="Product photo" draggable={false} />
          {boxes.map((box, position) => (
            <span key={position} className={`logo-tool-box${erasing ? ' is-erasable' : ''}`} onClick={erasing ? () => setBoxes(current => current.filter((_, index) => index !== position)) : undefined} style={{ left: `${box.x * 100}%`, top: `${box.y * 100}%`, width: `${box.w * 100}%`, height: `${box.h * 100}%` }}>
              <b>{position + 1}</b>
            </span>
          ))}
          {live && <span className="logo-tool-box is-live" style={{ left: `${live.x * 100}%`, top: `${live.y * 100}%`, width: `${live.w * 100}%`, height: `${live.h * 100}%` }} />}
        </div>

        <div className="logo-tool-controls">
          <label>
            How to hide it
            <select value={mode} onChange={event => setMode(event.target.value as Mode)}>
              <option value="blur">Blur</option>
              <option value="pixelate">Pixelate</option>
              <option value="fill">Fill with the cloth colour</option>
            </select>
          </label>
          <button type="button" className="admin-secondary-btn" onClick={() => setBoxes(current => current.slice(0, -1))} disabled={!boxes.length || busy} title="Remove the last box"><Undo2 size={15} /> Undo</button>
          <button type="button" className={`admin-secondary-btn${erasing ? ' is-on' : ''}`} onClick={() => setErasing(value => !value)} disabled={!boxes.length || busy} aria-pressed={erasing}><Eraser size={15} /> {erasing ? 'Erasing: tap a box' : 'Erase a box'}</button>
          <button type="button" className="admin-secondary-btn" onClick={() => setBoxes([])} disabled={!boxes.length || busy}>Clear all</button>
          <label className="logo-tool-strength">
            Blur strength
            <input type="range" min={0.06} max={0.32} step={0.01} value={strength} onChange={event => setStrength(Number(event.target.value))} />
            <span>{Math.round((strength / 0.32) * 100)}%</span>
          </label>
          <span className="admin-field-note">{boxes.length} box{boxes.length === 1 ? '' : 'es'} drawn</span>
        </div>

        {error && <p className="form-error-banner" role="alert">{error}</p>}

        <footer className="logo-tool-foot">
          <button type="button" className="admin-primary-btn" onClick={() => void apply()} disabled={!boxes.length || busy}>
            <Check size={15} /> {busy ? 'Working…' : 'Apply and replace the image'}
          </button>
          <button type="button" className="admin-quiet-btn" onClick={onClose} disabled={busy}>Cancel</button>
        </footer>
      </div>
    </div>
  );
}
