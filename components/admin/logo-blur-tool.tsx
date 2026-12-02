'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Eraser, RotateCcw, Trash2, Undo2, X } from 'lucide-react';
import { useUi } from '@/components/providers/app-providers';
import { api } from '@/lib/api/client';
import { errorMessage } from '@/lib/api/errors';

type Box = { x: number; y: number; w: number; h: number };
type Mode = 'blur' | 'pixelate' | 'fill';
type Handle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
type Gesture =
  | { kind: 'draw'; startX: number; startY: number; x: number; y: number }
  | { kind: 'move'; index: number; startX: number; startY: number; origin: Box }
  | { kind: 'resize'; index: number; handle: Handle; startX: number; startY: number; origin: Box };

const HANDLES: Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
const MIN_SIZE = 0.02;

const clamp = (value: number, low = 0, high = 1) => Math.min(high, Math.max(low, value));

/** Keeps a box inside the image and above the minimum size. */
function tidy(box: Box): Box {
  const w = Math.min(Math.max(box.w, MIN_SIZE), 1);
  const h = Math.min(Math.max(box.h, MIN_SIZE), 1);
  return { x: clamp(box.x, 0, 1 - w), y: clamp(box.y, 0, 1 - h), w, h };
}

/** The box after dragging one handle: only the edges that handle owns move. */
function resizeFrom(origin: Box, handle: Handle, dx: number, dy: number): Box {
  let { x, y, w, h } = origin;
  const right = x + w;
  const bottom = y + h;
  if (handle.includes('w')) { const next = clamp(x + dx, 0, right - MIN_SIZE); w = right - next; x = next; }
  if (handle.includes('e')) { w = clamp(right + dx - x, MIN_SIZE, 1 - x); }
  if (handle.includes('n')) { const next = clamp(y + dy, 0, bottom - MIN_SIZE); h = bottom - next; y = next; }
  if (handle.includes('s')) { h = clamp(bottom + dy - y, MIN_SIZE, 1 - y); }
  return tidy({ x, y, w, h });
}

/**
 * The logo tool. The admin drags a box over the brand mark, then resizes or moves it until it sits right, then applies. The server blurs
 * exactly those boxes and returns the cleaned image, which replaces the original in the form (and removes the untouched file from storage).
 *
 * Coordinates are fractions of the image, so a box drawn here lands on the same spot in the full-size file.
 */
export function LogoBlurTool({ images, onReplace, onClose }: { images: string[]; onReplace: (from: string, to: string) => void; onClose: () => void }) {
  const { notify } = useUi();
  const [index, setIndex] = useState(0);
  const [boxes, setBoxes] = useState<Box[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [mode, setMode] = useState<Mode>('blur');
  const [strength, setStrength] = useState(0.17);
  const [erasing, setErasing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [gesture, setGesture] = useState<Gesture | null>(null);
  const frame = useRef<HTMLDivElement | null>(null);
  const source = images[index] ?? '';
  const cleaned = source.includes('/logo-clean/');

  /** Everything about the drawing goes back to zero: this is what "Clear all", Undo and a new image all need. */
  const reset = useCallback(() => {
    setBoxes([]);
    setSelected(null);
    setErasing(false);
    setGesture(null);
    setError('');
  }, []);

  useEffect(() => { reset(); }, [index, source, reset]);

  const point = useCallback((event: React.PointerEvent) => {
    const rect = frame.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return { x: 0, y: 0 };
    return { x: clamp((event.clientX - rect.left) / rect.width), y: clamp((event.clientY - rect.top) / rect.height) };
  }, []);

  const drawDown = (event: React.PointerEvent) => {
    if (busy || erasing) return;
    const p = point(event);
    frame.current?.setPointerCapture(event.pointerId);
    setSelected(null);
    setGesture({ kind: 'draw', startX: p.x, startY: p.y, x: p.x, y: p.y });
  };

  const boxDown = (event: React.PointerEvent, position: number) => {
    event.stopPropagation();
    if (busy) return;
    if (erasing) {
      setBoxes(current => current.filter((_, at) => at !== position));
      setSelected(null);
      return;
    }
    const p = point(event);
    frame.current?.setPointerCapture(event.pointerId);
    setSelected(position);
    setGesture({ kind: 'move', index: position, startX: p.x, startY: p.y, origin: boxes[position] });
  };

  const handleDown = (event: React.PointerEvent, position: number, handle: Handle) => {
    event.stopPropagation();
    if (busy) return;
    const p = point(event);
    frame.current?.setPointerCapture(event.pointerId);
    setSelected(position);
    setGesture({ kind: 'resize', index: position, handle, startX: p.x, startY: p.y, origin: boxes[position] });
  };

  const move = (event: React.PointerEvent) => {
    if (!gesture) return;
    const p = point(event);
    if (gesture.kind === 'draw') {
      setGesture({ ...gesture, x: p.x, y: p.y });
      return;
    }
    const dx = p.x - gesture.startX;
    const dy = p.y - gesture.startY;
    setBoxes(current => current.map((box, at) => {
      if (at !== gesture.index) return box;
      return gesture.kind === 'move'
        ? tidy({ ...gesture.origin, x: gesture.origin.x + dx, y: gesture.origin.y + dy })
        : resizeFrom(gesture.origin, gesture.handle, dx, dy);
    }));
  };

  const up = () => {
    if (!gesture) return;
    if (gesture.kind === 'draw') {
      const box = {
        x: Math.min(gesture.startX, gesture.x), y: Math.min(gesture.startY, gesture.y),
        w: Math.abs(gesture.x - gesture.startX), h: Math.abs(gesture.y - gesture.startY),
      };
      // A stray click is not a box.
      if (box.w >= MIN_SIZE && box.h >= MIN_SIZE) {
        setBoxes(current => {
          const next = [...current.slice(0, 11), tidy(box)];
          setSelected(next.length - 1);
          return next;
        });
      }
    }
    setGesture(null);
    setErasing(false);
  };

  /** Bring the untouched photo back, so a different hiding method can be tried on the same image. */
  const startOver = async () => {
    if (!source || busy) return;
    setBusy(true); setError('');
    try {
      const restored = await api.admin.uploads.restoreOriginal(source);
      onReplace(source, restored.url);
      reset();
      notify('Original photo restored. Draw the boxes again and pick the other method.');
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  };

  const undo = () => {
    setBoxes(current => current.slice(0, -1));
    setSelected(current => (current === null ? null : Math.min(current, boxes.length - 2)));
  };

  const live = useMemo(() => {
    if (!gesture || gesture.kind !== 'draw') return null;
    return {
      x: Math.min(gesture.startX, gesture.x), y: Math.min(gesture.startY, gesture.y),
      w: Math.abs(gesture.x - gesture.startX), h: Math.abs(gesture.y - gesture.startY),
    };
  }, [gesture]);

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
    <div className="logo-tool" role="dialog" aria-modal="true" aria-labelledby="logo-tool-title" onKeyDown={event => {
      if ((event.key === 'Delete' || event.key === 'Backspace') && selected !== null) {
        event.preventDefault();
        setBoxes(current => current.filter((_, at) => at !== selected));
        setSelected(null);
      }
    }}>
      <div className="logo-tool-panel">
        <header className="logo-tool-head">
          <div>
            <span className="eyebrow">Product imagery</span>
            <h2 id="logo-tool-title">Hide a brand mark</h2>
            <p>Drag a box over the logo, then drag its edges or corners to fit it. Repeat for every mark, then apply.</p>
          </div>
          <button type="button" className="admin-quiet-btn" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </header>

        {images.length > 1 && (
          <div className="logo-tool-picker">
            {images.map((url, position) => (
              <button type="button" key={url} className={position === index ? 'active' : ''} onClick={() => setIndex(position)} aria-label={`Image ${position + 1}`}>
                <img src={url} alt="" />
              </button>
            ))}
          </div>
        )}

        <div
          className={`logo-tool-frame${erasing ? ' is-erasing' : ''}`}
          ref={frame}
          onPointerDown={drawDown}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={() => setGesture(null)}
          role="application"
          aria-label="Drag to cover the logo, then adjust the box"
        >
          <img src={source} alt="Product photo" draggable={false} />
          {boxes.map((box, position) => (
            <span
              key={position}
              className={`logo-tool-box${position === selected ? ' is-selected' : ''}${erasing ? ' is-erasable' : ''}`}
              style={{ left: `${box.x * 100}%`, top: `${box.y * 100}%`, width: `${box.w * 100}%`, height: `${box.h * 100}%` }}
              onPointerDown={event => boxDown(event, position)}
            >
              <b>{position + 1}</b>
              {position === selected && !erasing && HANDLES.map(handle => (
                <i
                  key={handle}
                  className={`logo-tool-handle is-${handle}`}
                  onPointerDown={event => handleDown(event, position, handle)}
                  aria-hidden="true"
                />
              ))}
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
          <label className="logo-tool-strength">
            Blur strength
            <input type="range" min={0.06} max={0.32} step={0.01} value={strength} onChange={event => setStrength(Number(event.target.value))} />
            <span>{Math.round((strength / 0.32) * 100)}%</span>
          </label>
        </div>

        <div className="logo-tool-actions">
          <button type="button" className="admin-secondary-btn" onClick={undo} disabled={!boxes.length || busy} title="Remove the last box"><Undo2 size={15} /> Undo</button>
          <button type="button" className="admin-secondary-btn" onClick={() => setSelected(null)} disabled={selected === null || busy}>Done adjusting</button>
          <button
            type="button"
            className={`admin-secondary-btn${erasing ? ' is-on' : ''}`}
            onClick={() => setErasing(value => !value)}
            disabled={!boxes.length || busy}
            aria-pressed={erasing}
            title="Click a box to delete it"
          >
            <Eraser size={15} /> Erase
          </button>
          <button type="button" className="admin-secondary-btn" onClick={reset} disabled={!boxes.length || busy}><Trash2 size={15} /> Clear all</button>
          {cleaned && <button type="button" className="admin-secondary-btn" onClick={() => void startOver()} disabled={busy} title="Restore the untouched photo"><RotateCcw size={15} /> Start over from the original</button>}
          <span className="admin-field-note">{boxes.length} box{boxes.length === 1 ? '' : 'es'}{selected !== null ? ` · box ${selected + 1} selected` : ''}</span>
        </div>

        {erasing && <p className="logo-tool-hint" role="status">Erase is on: click a box to remove it.</p>}
        {selected !== null && !erasing && <p className="logo-tool-hint" role="status">Drag the corners or edges to resize, drag the middle to move. Delete removes it.</p>}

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
