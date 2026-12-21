import { describeElement } from './element-describe';
import type { Problem } from './feedback-recorder.service';

/**
 * Pilot week: clicks that show frustration.
 * - Rage click: 3+ clicks within a second on the same spot (something didn't react fast enough, or at all).
 * - Dead click: a click on something that looks clickable, after which nothing on the page changed for a second.
 */

const RAGE_CLICKS = 3;
const RAGE_WINDOW_MS = 1_000;
const RAGE_RADIUS_PX = 40;
const DEAD_WAIT_MS = 1_000;

const CLICKABLE = 'a[href], button, [role="button"], [role="menuitem"], [role="tab"], [role="option"], [role="checkbox"], [role="switch"], summary, [nz-button], .ant-select-selector';
const DISABLED = '[disabled], [aria-disabled="true"], .ant-btn-disabled, .ant-select-disabled';
/** Changes that happen on any click and say nothing about the app reacting. */
const NOISE = '.ant-tooltip, .feedback-pick-outline, [data-feedback-ignore]';

function looksClickable(el: Element): Element | null {
  const control = el.closest(CLICKABLE);
  if (control) return control;
  return getComputedStyle(el).cursor === 'pointer' ? el : null;
}

function ignored(el: Element): boolean {
  return !!el.closest('[data-feedback-ignore], [data-feedback-hide]') || document.documentElement.classList.contains('feedback-picking');
}

export function watchClicks(report: (p: Problem) => void): void {
  let recent: { t: number; x: number; y: number }[] = [];
  let lastRage = 0;

  document.addEventListener(
    'click',
    (e) => {
      const target = e.target instanceof Element ? e.target : null;
      if (!target || ignored(target)) return;
      const t = performance.now();

      // Rage: count recent clicks near this one.
      recent = recent.filter((c) => t - c.t < RAGE_WINDOW_MS);
      recent.push({ t, x: e.clientX, y: e.clientY });
      const near = recent.filter((c) => Math.hypot(c.x - e.clientX, c.y - e.clientY) <= RAGE_RADIUS_PX);
      if (near.length >= RAGE_CLICKS && t - lastRage > RAGE_WINDOW_MS * 1.5) {
        lastRage = t;
        const d = describeElement(target);
        report({ kind: 'rage-click', message: `${near.length} fast clicks on ${d.summary}`, key: `${d.summary} @ ${location.pathname}`, detail: { element: d } });
      }

      // Dead: watch the page for a second after a click on something clickable.
      const control = looksClickable(target);
      if (!control || control.closest(DISABLED) || (control instanceof HTMLAnchorElement && (control.target === '_blank' || control.hasAttribute('download')))) return;
      const url = location.href;
      let changed = false;
      const observer = new MutationObserver((records) => {
        changed ||= records.some((m) => {
          const el = m.target instanceof Element ? m.target : m.target.parentElement;
          if (el?.closest(NOISE)) return false;
          if (m.type === 'attributes' && m.attributeName?.startsWith('ant-click-animating')) return false; // ng-zorro's click wave
          return true;
        });
        if (changed) observer.disconnect();
      });
      observer.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
      setTimeout(() => {
        observer.disconnect();
        if (changed || location.href !== url || !control.isConnected) return;
        const d = describeElement(control);
        report({ kind: 'dead-click', message: `Nothing happened after clicking ${d.summary}`, key: `${d.summary} @ ${location.pathname}`, detail: { element: d } });
      }, DEAD_WAIT_MS);
    },
    { capture: true },
  );
}
