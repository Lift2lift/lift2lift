'use client';

import { Button, useTheme, type PickedPhoto } from '@lift2lift/app';
import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';

/** The saved photo's side, at most. Plenty for a profile picture, small to upload. */
const OUT_SIDE = 800;
const MAX_ZOOM = 4;
/** Corner rounding of the preview, matching how community photos are shown (CommunityBadge). */
const CORNER = 0.28;

type Job = { url: string; width: number; height: number; image: HTMLImageElement; done: (photo: PickedPhoto | null) => void };

// The one <CropHost /> on the page registers itself here, so the device layer (not a component) can open it.
let open: ((job: Job) => void) | null = null;

/**
 * Opens the move-and-zoom step for a picked file and resolves with the square JPEG, or null if cancelled.
 * Rejects when the browser can't read the image (some HEIC files), so the caller can upload it as it is.
 */
export function cropSquare(file: File): Promise<PickedPhoto | null> {
  return new Promise((resolve, reject) => {
    if (!open) return reject(new Error('No cropper on this page.'));
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      if (!open || !image.naturalWidth || !image.naturalHeight) {
        URL.revokeObjectURL(url);
        return reject(new Error("Couldn't read that image."));
      }
      open({
        url,
        image,
        width: image.naturalWidth,
        height: image.naturalHeight,
        done: (photo) => {
          URL.revokeObjectURL(url);
          resolve(photo);
        },
      });
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Couldn't read that image."));
    };
    image.src = url;
  });
}

/** Mounted once, in Providers. Shows nothing until a photo needs cropping. */
export function CropHost() {
  const t = useTheme();
  const [job, setJob] = useState<Job | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const [saving, setSaving] = useState(false);
  const [side, setSide] = useState(300);
  const drag = useRef<{ id: number; startX: number; startY: number; x: number; y: number } | null>(null);

  useEffect(() => {
    open = (next) => {
      const v = Math.max(200, Math.min(320, window.innerWidth - 88, window.innerHeight - 330));
      const fit = v / Math.min(next.width, next.height);
      setSide(v);
      setZoom(1);
      // Start centered.
      setPos({ x: (v - next.width * fit) / 2, y: (v - next.height * fit) / 2 });
      setSaving(false);
      setJob(next);
    };
    return () => {
      open = null;
    };
  }, []);

  // At zoom 1 the photo's short side fills the square.
  const fit = job ? side / Math.min(job.width, job.height) : 1;
  const shownW = job ? job.width * fit * zoom : 0;
  const shownH = job ? job.height * fit * zoom : 0;
  /** Keeps the photo covering the whole square. */
  const clamp = useCallback(
    (x: number, y: number, w: number, h: number) => ({ x: Math.min(0, Math.max(side - w, x)), y: Math.min(0, Math.max(side - h, y)) }),
    [side],
  );

  /** Zooms around the middle of the square, so what's centered stays centered. */
  const zoomTo = useCallback(
    (next: number) => {
      if (!job) return;
      const z = Math.min(MAX_ZOOM, Math.max(1, next));
      const ratio = z / zoom;
      const w = job.width * fit * z;
      const h = job.height * fit * z;
      setPos((p) => clamp(side / 2 - (side / 2 - p.x) * ratio, side / 2 - (side / 2 - p.y) * ratio, w, h));
      setZoom(z);
    },
    [job, zoom, fit, side, clamp],
  );

  const cancel = useCallback(() => {
    job?.done(null);
    setJob(null);
  }, [job]);

  useEffect(() => {
    if (!job) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') cancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [job, cancel]);

  if (!job) return null;

  const onDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id: e.pointerId, startX: e.clientX, startY: e.clientY, x: pos.x, y: pos.y };
  };
  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    setPos(clamp(d.x + e.clientX - d.startX, d.y + e.clientY - d.startY, shownW, shownH));
  };
  const onUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (drag.current?.id === e.pointerId) drag.current = null;
  };

  async function use() {
    if (!job || saving) return;
    setSaving(true);
    const scale = fit * zoom;
    const source = side / scale; // the square, in the photo's own pixels
    const out = Math.max(1, Math.min(OUT_SIDE, Math.round(source)));
    const canvas = document.createElement('canvas');
    canvas.width = out;
    canvas.height = out;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      // White behind transparent PNGs, which would otherwise turn black as a JPEG.
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, out, out);
      ctx.drawImage(job.image, -pos.x / scale, -pos.y / scale, source, source, 0, 0, out, out);
    }
    const blob = ctx ? await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.85)) : null;
    job.done(blob ? { body: blob, contentType: 'image/jpeg', ext: 'jpg', previewUri: URL.createObjectURL(blob) } : null);
    setJob(null);
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Move and zoom your photo"
      style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(7,13,24,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}
    >
      <div style={{ width: '100%', maxWidth: 420, boxSizing: 'border-box', background: t.surface, borderRadius: 18, padding: 22, display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div>
          <div style={{ color: t.ink, fontSize: 24, fontWeight: 900 }}>Move and zoom</div>
          <div style={{ color: t.muted, fontSize: 15, lineHeight: '22px', marginTop: 6 }}>Drag the photo to place it. What's inside the square is what people see.</div>
        </div>

        <div
          tabIndex={0}
          aria-label="Photo. Drag to move it, or use the arrow keys."
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          onWheel={(e) => zoomTo(zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08))}
          onKeyDown={(e) => {
            const step = e.shiftKey ? 30 : 10;
            const move = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[e.key];
            if (!move) return;
            e.preventDefault();
            setPos((p) => clamp(p.x + move[0], p.y + move[1], shownW, shownH));
          }}
          style={{
            width: side,
            height: side,
            alignSelf: 'center',
            position: 'relative',
            overflow: 'hidden',
            borderRadius: side * CORNER,
            background: t.bg,
            cursor: 'grab',
            touchAction: 'none',
            userSelect: 'none',
            outlineColor: t.link,
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={job.url}
            alt=""
            draggable={false}
            style={{ position: 'absolute', left: pos.x, top: pos.y, width: shownW, height: shownH, maxWidth: 'none', pointerEvents: 'none' }}
          />
        </div>

        <label style={{ display: 'flex', alignItems: 'center', gap: 12, color: t.muted, fontSize: 12, fontWeight: 700, letterSpacing: 0.8 }}>
          ZOOM
          <input
            type="range"
            min={1}
            max={MAX_ZOOM}
            step={0.01}
            value={zoom}
            onChange={(e) => zoomTo(Number(e.target.value))}
            aria-label="Zoom"
            style={{ flex: 1, accentColor: t.accent, height: 28 }}
          />
        </label>

        <Button title="Use photo" loading={saving} onPress={use} />
        <Button title="Cancel" variant="ghost" onPress={cancel} />
      </div>
    </div>
  );
}
