/**
 * Pilot-week feedback: lets the feedback button be clicked without the page noticing, so an open dropdown, select or
 * menu stays open (and lands in the screenshot). Overlays close on clicks outside them, and Angular CDK listens for
 * those on <body> in the capture phase, before the click reaches the button. Window capture comes first: stop the
 * button's pointer events there, and keep mousedown from moving focus (a blurred select closes too).
 * Covers the mouse, the keyboard (Enter/Space give a click) and Alt+K (AltKeysService calls .click()).
 * Returns the cleanup.
 */
export function shieldClicks(isButton: (target: EventTarget | null) => boolean, activate: () => void): () => void {
  const swallow = (e: Event) => {
    if (!isButton(e.target)) return;
    e.stopPropagation();
    if (e.type === 'mousedown' || e.type === 'pointerdown') e.preventDefault();
    if (e.type === 'click') activate();
  };
  const types = ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'touchstart', 'touchend', 'click'];
  for (const t of types) window.addEventListener(t, swallow, true);
  return () => types.forEach((t) => window.removeEventListener(t, swallow, true));
}
