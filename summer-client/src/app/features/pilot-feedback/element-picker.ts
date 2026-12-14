/**
 * Pilot-week feedback: "point at it". Outlines whatever is under the pointer; a click picks it, Escape cancels.
 * The click is swallowed so picking never triggers the thing picked.
 */
export function pickElement(): Promise<Element | null> {
  return new Promise((resolve) => {
    const outline = document.createElement('div');
    outline.className = 'feedback-pick-outline';
    const hint = document.createElement('div');
    hint.className = 'feedback-pick-hint';
    hint.textContent = 'לחצו על החלק במסך שעליו המשוב · Esc לביטול';
    document.body.append(outline, hint);
    document.documentElement.classList.add('feedback-picking');

    let current: Element | null = null;
    const move = (e: PointerEvent) => {
      const el = document.elementFromPoint(e.clientX, e.clientY);
      if (!el || el === outline || el === hint) return;
      current = el;
      const r = el.getBoundingClientRect();
      Object.assign(outline.style, { top: `${r.top - 3}px`, left: `${r.left - 3}px`, width: `${r.width + 6}px`, height: `${r.height + 6}px` });
    };
    const swallow = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
    };
    const click = (e: MouseEvent) => {
      swallow(e);
      finish(document.elementFromPoint(e.clientX, e.clientY) ?? current);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      swallow(e);
      finish(null);
    };
    const finish = (el: Element | null) => {
      document.removeEventListener('pointermove', move, true);
      document.removeEventListener('click', click, true);
      document.removeEventListener('pointerdown', swallow, true);
      document.removeEventListener('mousedown', swallow, true);
      document.removeEventListener('keydown', key, true);
      outline.remove();
      hint.remove();
      document.documentElement.classList.remove('feedback-picking');
      resolve(el === outline || el === hint ? null : el);
    };
    document.addEventListener('pointermove', move, true);
    document.addEventListener('click', click, true);
    document.addEventListener('pointerdown', swallow, true);
    document.addEventListener('mousedown', swallow, true);
    document.addEventListener('keydown', key, true);
  });
}
