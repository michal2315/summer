import { HttpRequest } from '@angular/common/http';

/**
 * Pilot week: which successful API calls count as a "key action" worth a 👍/👎, and what to ask.
 * Matched on the request in the HTTP interceptor, so no feature code knows about reactions.
 */
export interface ReactionRule {
  action: string;
  question: string;
  method: string | string[];
  url: RegExp;
  /** Extra condition on the request (e.g. a search with text, not the list loading). */
  when?: (req: HttpRequest<unknown>) => boolean;
  /** Ask only once the action happened this many times in the session (searching is frequent). */
  after?: number;
}

const path = (req: HttpRequest<unknown>) => req.url.replace(/^https?:\/\/[^/]+/, '').split('?')[0];

export const REACTION_RULES: ReactionRule[] = [
  { action: 'create-summary', question: 'איך היה ליצור תמצית?', method: 'POST', url: /^\/api\/summary$/ },
  { action: 'edit-summary', question: 'איך היה לערוך את התמצית?', method: 'PUT', url: /^\/api\/summary$/ },
  {
    action: 'search',
    question: 'איך החיפוש עובד בשבילכם?',
    method: 'GET',
    url: /^\/api\/summary\/user\/[^/]+$/,
    when: (req) => !!req.params.get('text')?.trim() && !Number(req.params.get('skip')),
    after: 3,
  },
  { action: 'export', question: 'איך היה הייצוא?', method: 'POST', url: /^\/api\/(summary\/download\/(excel|word)|pouch-formats\/docx)$/ },
  { action: 'organize', question: 'איך היה לסדר תמציות בתיקיות?', method: 'POST', url: /^\/api\/(folder\/(create|[^/]+\/(items|move))|legacy\/[^/]+\/items\/move)$/ },
  { action: 'bulk', question: 'איך הייתה הפעולה על כמה תמציות יחד?', method: 'POST', url: /^\/api\/summary\/bulk\// },
  { action: 'running', question: 'איך העבודה עם התמצית הרצה?', method: ['POST', 'PUT'], url: /^\/api\/summary\/[^/]+\/sumaroons/ },
  { action: 'alert', question: 'איך היה להגדיר התראה?', method: ['POST', 'PUT'], url: /^\/api\/queries(\/[^/]+\/alert)?$/ },
  { action: 'comment', question: 'איך היה להגיב על תמצית?', method: 'PUT', url: /^\/api\/comment$/ },
];

export function matchRule(req: HttpRequest<unknown>): ReactionRule | undefined {
  const p = path(req);
  return REACTION_RULES.find((r) => (Array.isArray(r.method) ? r.method : [r.method]).includes(req.method) && r.url.test(p) && (!r.when || r.when(req)));
}
