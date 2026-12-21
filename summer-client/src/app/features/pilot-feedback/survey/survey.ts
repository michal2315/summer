/**
 * Pilot week: the survey — edit the questions here. Each answer is stored with its question's text and type, so
 * the viewer can show results even after questions change. Bump SURVEY_ID when changing it substantially.
 *
 * Types: rating (1–5), nps (0–10), choice (one of), multi (any of), text (free text).
 */

export const SURVEY_ID = 'pilot-v1';

export type QuestionType = 'rating' | 'nps' | 'choice' | 'multi' | 'text';

export interface SurveyQuestion {
  id: string;
  type: QuestionType;
  text: string;
  hint?: string;
  options?: string[];
  /** Labels under the ends of a rating / nps scale. */
  low?: string;
  high?: string;
  required?: boolean;
}

export const SURVEY_TITLE = 'סקר על Summer החדש';
export const SURVEY_INTRO = 'כמה דקות שיעזרו לנו להחליט איך ממשיכים. אפשר לדלג על כל שאלה שאינה מסומנת בכוכבית.';

export const SURVEY: SurveyQuestion[] = [
  { id: 'overall', type: 'rating', text: 'באופן כללי, כמה אתם מרוצים מ-Summer החדש?', low: 'בכלל לא', high: 'מאוד', required: true },
  {
    id: 'vs-old',
    type: 'choice',
    text: 'בהשוואה ל-Summer הישן, החדש…',
    options: ['הרבה פחות טוב', 'פחות טוב', 'בערך אותו דבר', 'יותר טוב', 'הרבה יותר טוב'],
    required: true,
  },
  { id: 'find', type: 'rating', text: 'כמה קל למצוא תמציות שאתם מחפשים?', low: 'קשה מאוד', high: 'קל מאוד' },
  { id: 'create', type: 'rating', text: 'כמה קל לכתוב ולערוך תמצית?', low: 'קשה מאוד', high: 'קל מאוד' },
  { id: 'speed', type: 'rating', text: 'כמה מהירה המערכת מרגישה?', low: 'איטית מאוד', high: 'מהירה מאוד' },
  {
    id: 'used',
    type: 'multi',
    text: 'באילו חלקים השתמשתם השבוע?',
    options: ['חיפוש', 'תיקיות', 'תמציות רצות', 'ייצוא לאקסל / וורד', 'ציר זמן', 'התראות על חיפושים', 'תוסף לדפדפן', 'מיון לקטים מ-Summer הישן'],
  },
  { id: 'best', type: 'text', text: 'מה הדבר שהכי אהבתם?' },
  { id: 'worst', type: 'text', text: 'מה הכי הפריע לכם או חסר לכם?' },
  {
    id: 'switch',
    type: 'choice',
    text: 'הייתם רוצים לעבור ל-Summer החדש באופן קבוע?',
    options: ['כן, כבר עכשיו', 'כן, אחרי כמה תיקונים', 'עדיין לא', 'לא'],
    required: true,
  },
  { id: 'nps', type: 'nps', text: 'עד כמה הייתם ממליצים על Summer החדש לחבר לעבודה?', low: 'בכלל לא', high: 'בהחלט' },
];
