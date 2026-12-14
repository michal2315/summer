/** Pilot-week feedback: a readable description of a DOM element, for click trails and the "point at it" picker. */

export interface ElementDescription {
  /** One line, e.g. `button "שמירה" in app-create-summary`. */
  summary: string;
  tag: string;
  text: string;
  ariaLabel: string | null;
  title: string | null;
  classes: string;
  /** Angular components the element sits in, innermost first. */
  components: string[];
  /** Nearest link above or on the element: its href usually carries the entity id (summary, folder, profile). */
  href: string | null;
  cssPath: string;
  rect: { x: number; y: number; width: number; height: number };
}

const clean = (s: string | null | undefined, max: number) => {
  const t = (s ?? '').replace(/\s+/g, ' ').trim();
  return t.length > max ? t.slice(0, max) + '…' : t;
};

function cssPath(el: Element): string {
  const parts: string[] = [];
  for (let e: Element | null = el; e && e !== document.body && parts.length < 8; e = e.parentElement) {
    let part = e.tagName.toLowerCase();
    if (e.id) {
      parts.unshift(`${part}#${e.id}`);
      break;
    }
    const cls = [...e.classList].filter((c) => !c.startsWith('ng-') && !c.startsWith('cdk-')).slice(0, 2);
    if (cls.length) part += '.' + cls.join('.');
    const parent = e.parentElement;
    if (parent) {
      const same = [...parent.children].filter((c) => c.tagName === e!.tagName);
      if (same.length > 1) part += `:nth-of-type(${same.indexOf(e) + 1})`;
    }
    parts.unshift(part);
  }
  return parts.join(' > ');
}

export function describeElement(el: Element): ElementDescription {
  // Clicks often land on an icon inside the button: describe the control itself.
  const control = el.closest('button, a, [role="button"], [role="menuitem"], [role="tab"], input, select, textarea, label') ?? el;
  const components: string[] = [];
  for (let e: Element | null = control; e && components.length < 5; e = e.parentElement) {
    const tag = e.tagName.toLowerCase();
    if (tag.startsWith('app-')) components.push(tag);
  }
  const tag = control.tagName.toLowerCase();
  const ariaLabel = control.getAttribute('aria-label');
  const title = control.getAttribute('title');
  const text = clean(control instanceof HTMLInputElement ? control.placeholder || control.name : control.textContent, 80);
  const label = ariaLabel || text || title || '';
  const r = control.getBoundingClientRect();
  return {
    summary: `${tag}${label ? ` "${clean(label, 60)}"` : ''}${components[0] ? ` in ${components[0]}` : ''}`,
    tag,
    text,
    ariaLabel,
    title,
    classes: clean(control.getAttribute('class'), 200),
    components,
    href: control.closest('a[href]')?.getAttribute('href') ?? null,
    cssPath: cssPath(control),
    rect: { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) },
  };
}
