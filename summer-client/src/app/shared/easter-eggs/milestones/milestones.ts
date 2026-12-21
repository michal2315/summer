import { SUMMARY_COLORS } from '../../models/colors';

/**
 * Display data for the profile milestones, in display order. Whether each is earned is decided by the server
 * (summer-server src/milestones/milestones.repository.ts), over the author's published, non-deleted summaries — keep
 * the ids in sync.
 */
export interface Milestone {
  id: string;
  emoji: string;
  title: string;
  /** How to earn it — shown in the tooltip, also while still locked. */
  hint: string;
}

export const MILESTONES: Milestone[] = [
  // ---- how much, how often ----
  { id: 'm2-five-hundred', emoji: '🏆', title: 'חמש מאות', hint: '500 תמציות שפורסמו' },
  { id: 'm2-month-streak', emoji: '🔥', title: 'חודש ברצף', hint: 'תמציות ב-30 ימים רצופים' },
  { id: 'm2-forty-weeks', emoji: '📆', title: '40 שבועות', hint: 'תמצית ב-40 שבועות שונים באותה שנה' },
  { id: 'm2-busy-day', emoji: '⚡', title: 'יום עמוס', hint: '15 תמציות באותו יום' },
  { id: 'm2-year-streak', emoji: '🗓️', title: 'שנה ברצף', hint: 'תמציות ב-12 חודשים רצופים' },
  { id: 'm2-night-shift', emoji: '🦉', title: 'משמרת לילה', hint: '5 תמציות שפורסמו בין חצות ל-1:00' },

  // ---- what ----
  { id: 'm2-every-type', emoji: '🧩', title: 'כל הסוגים, לעומק', hint: 'לפחות 10 תמציות מכל סוג תוכן' },
  { id: 'm2-every-color', emoji: '🎨', title: 'כל הצבעים', hint: `תמציות בכל ${SUMMARY_COLORS.length} הצבעים` },
  { id: 'm2-attached', emoji: '📎', title: 'הכול מתועד', hint: '20 תמציות עם קובץ מצורף' },
  { id: 'm2-hundred-run', emoji: '🏃', title: 'מאה בריצה אחת', hint: 'תמצית רצף עם 100 תמציתוניות' },
  { id: 'm2-ten-runs', emoji: '🔁', title: 'עשרה רצפים', hint: '10 תמציות רצף עם 20 תמציתוניות לפחות בכל אחת' },

  // ---- people ----
  { id: 'm2-crowd-favorite', emoji: '⭐', title: 'אהובת הקהל', hint: 'תמצית ש-50 משתמשים שונים סימנו כמועדפת' },
  { id: 'm2-followers', emoji: '👥', title: 'קהל עוקבים', hint: '25 עוקבים' },
  { id: 'm2-discussion', emoji: '💬', title: 'דיון סוער', hint: 'תמצית עם 30 תגובות מ-10 אנשים שונים לפחות' },
  { id: 'm2-tagged', emoji: '🏷️', title: 'כולם מתייגים', hint: 'תיוג בתמציות של 30 משתמשים שונים' },
];
