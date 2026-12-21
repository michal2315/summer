import { index, jsonb, pgTable, smallint, text, uuid } from 'drizzle-orm/pg-core';
import { createdAt, id } from './columns';
import { users } from './users';

/**
 * Pilot-week feedback tables. Temporary: v2 only, never synced to the old Summer.
 * To remove: drop this file, its export in index.ts, src/pilot-feedback, and add a migration dropping the tables.
 */

const userId = () => uuid().references(() => users.id, { onDelete: 'set null' });

/** Messages sent from the app's feedback button. */
export const pilotFeedback = pgTable(
  'pilot_feedback',
  {
    id: id(),
    userId: userId(),
    /** bug | idea | confusing | other */
    kind: text().notNull(),
    message: text().notNull(),
    /** The page the user was on (path + query), duplicated out of context for easy grouping. */
    route: text().notNull(),
    userAgent: text(),
    /** Everything the client recorded: route params, picked element, recent requests, console errors, clicks, browser. */
    context: jsonb().$type<Record<string, unknown>>().notNull(),
    /** JPEG data URL of the visible screen, picked element outlined. */
    screenshot: text(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.createdAt)],
);

/** Problems the app noticed by itself: errors, failed requests, rage clicks, clicks that did nothing. */
export const pilotSignals = pgTable(
  'pilot_signals',
  {
    id: id(),
    userId: userId(),
    /** error | http | rage-click | dead-click */
    kind: text().notNull(),
    /** Same problem → same fingerprint (ids and numbers stripped), for grouping. */
    fingerprint: text().notNull(),
    message: text().notNull(),
    route: text().notNull(),
    context: jsonb().$type<Record<string, unknown>>().notNull(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.createdAt), index().on(t.fingerprint)],
);

/** 👍 / 👎 after key actions (creating a summary, exporting…), with an optional comment. */
export const pilotReactions = pgTable(
  'pilot_reactions',
  {
    id: id(),
    userId: userId(),
    action: text().notNull(),
    /** 1 like, -1 dislike */
    value: smallint().notNull(),
    comment: text(),
    route: text().notNull(),
    context: jsonb().$type<Record<string, unknown>>().notNull(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.createdAt)],
);

/** Survey answers. Each answer carries its question's text, so the data stays readable as the survey changes. */
export const pilotSurveyResponses = pgTable(
  'pilot_survey_responses',
  {
    id: id(),
    userId: userId(),
    /** Survey version, e.g. pilot-v1. */
    survey: text().notNull(),
    answers: jsonb().$type<Record<string, unknown>[]>().notNull(),
    context: jsonb().$type<Record<string, unknown>>().notNull(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.createdAt)],
);
