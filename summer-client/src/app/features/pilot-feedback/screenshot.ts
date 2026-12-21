/**
 * Pilot-week feedback: a JPEG of what the user sees, drawn from the DOM by html2canvas-pro (loaded on demand, like
 * the timeline's html2canvas, so it stays out of the main bundle). The picked element, if any, is outlined in pink.
 */

/** Keeps the data URL under the server's 1.4M-character cap. */
const MAX_CHARS = 1_300_000;
const TIMEOUT_MS = 12_000;

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Elements left out of the picture: the feedback button itself, tooltips, and the picker's outline. */
const hidden = (el: Element) => el.hasAttribute('data-feedback-hide') || el.classList.contains('ant-tooltip') || el.classList.contains('feedback-pick-outline');

export async function captureScreen(highlight?: Rect | null): Promise<string | null> {
  try {
    const { default: html2canvas } = await import('html2canvas-pro');
    const scale = Math.min(window.devicePixelRatio || 1, 1.25);
    const render = html2canvas(document.body, {
      x: window.scrollX,
      y: window.scrollY,
      width: window.innerWidth,
      height: window.innerHeight,
      scale,
      useCORS: true,
      logging: false,
      backgroundColor: '#ffffff',
      ignoreElements: hidden,
    });
    const timeout = new Promise<never>((_, reject) => setTimeout(() => reject(new Error('screenshot timed out')), TIMEOUT_MS));
    const canvas = await Promise.race([render, timeout]);

    if (highlight) {
      const ctx = canvas.getContext('2d')!;
      ctx.strokeStyle = '#ff4056';
      ctx.lineWidth = 4 * scale;
      const pad = 4;
      ctx.strokeRect((highlight.x - pad) * scale, (highlight.y - pad) * scale, (highlight.width + pad * 2) * scale, (highlight.height + pad * 2) * scale);
    }

    for (const quality of [0.75, 0.55, 0.4]) {
      const url = canvas.toDataURL('image/jpeg', quality);
      if (url.length <= MAX_CHARS) return url;
    }
    return null;
  } catch (e) {
    // Never blocks feedback: it just goes without a picture. Logged so the next bug report shows why.
    console.warn('[feedback] screenshot failed', e);
    return null;
  }
}
