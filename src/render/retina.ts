import Phaser from 'phaser';

/**
 * Retina / high-DPR rendering support.
 *
 * Every scene in this game is written in CSS pixels: a 390 px wide phone lays
 * out its UI in a 390 unit wide world. Those same numbers are kept, but the
 * canvas backing store is allocated at CSS × DPR (e.g. 1170 × 2532 on a 3x
 * iPhone) and the camera is zoomed by DPR. One world unit is therefore drawn
 * with DPR device pixels, so text, vector graphics and sprites stay sharp.
 *
 * A zoomed Phaser camera draws scrollFactor(0) objects around the centre of the
 * camera, which shifts them by
 *
 *     offset = cam.width / 2 - cam.width / (2 * zoom)
 *
 * in world units. Fixed screens (title, class select, battle) cancel that shift
 * by anchoring the camera at `-offset`; the scrolling world scenes pin their UI
 * layer to `scroll + offset`, which is exactly the camera's worldView origin.
 */

export interface ViewSize {
  /** Layout width in CSS pixels. */
  width: number;
  /** Layout height in CSS pixels. */
  height: number;
  /** Device pixel ratio we render at (1, 2 or 3). */
  dpr: number;
}

export const view: ViewSize = { width: 390, height: 844, dpr: 1 };

/** Reads the current viewport, in CSS pixels, and the DPR we render at. */
export function syncView(): ViewSize {
  const raw = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  view.dpr = Math.min(3, Math.max(1, Math.round(raw)));
  view.width = Math.max(1, Math.round(typeof window !== 'undefined' ? window.innerWidth : 390));
  view.height = Math.max(1, Math.round(typeof window !== 'undefined' ? window.innerHeight : 844));
  return view;
}

/** Canvas backing-store size in physical pixels. */
export function pixelWidth(): number {
  return Math.round(view.width * view.dpr);
}

export function pixelHeight(): number {
  return Math.round(view.height * view.dpr);
}

/** Scale that maps a texture baked at `w * dpr` back to `w` world units. */
export function textureScale(): number {
  return 1 / view.dpr;
}

/** Constant shift a zoomed camera applies to scrollFactor(0) objects. */
export function cameraOffset(cam: Phaser.Cameras.Scene2D.Camera): { x: number; y: number } {
  return {
    x: cam.width / 2 - cam.width / (2 * cam.zoomX),
    y: cam.height / 2 - cam.height / (2 * cam.zoomY),
  };
}

/**
 * Applies the DPR camera zoom to a scene whose camera never scrolls, and
 * anchors it so that CSS coordinates land on their CSS screen position.
 */
export function applyRetinaCamera(scene: Phaser.Scene): void {
  const cam = scene.cameras.main;
  cam.setZoom(view.dpr);
  const offset = cameraOffset(cam);
  cam.setScroll(-offset.x, -offset.y);
}

/**
 * Re-renders Phaser's Text objects at device resolution. Without this, glyphs
 * are rasterised once at CSS resolution and then magnified by the camera zoom,
 * which is the main source of the "blurry text" look on Retina screens.
 */
export function enableHiDpiText(): void {
  const factory = Phaser.GameObjects.GameObjectFactory.prototype as unknown as Record<string, unknown>;
  const original = factory.text as (...args: unknown[]) => unknown;

  factory.text = function (this: Phaser.GameObjects.GameObjectFactory, x: number, y: number, content: string, style?: unknown) {
    if (typeof style === 'string') {
      return original.call(this, x, y, content, { fontFamily: style, resolution: view.dpr });
    }
    const source = (style ?? {}) as Record<string, unknown>;
    if (source.resolution === undefined) {
      return original.call(this, x, y, content, { ...source, resolution: view.dpr });
    }
    return original.call(this, x, y, content, source);
  };
}
