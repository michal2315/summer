import { Body, Controller, Headers, Injectable, Module, PayloadTooLargeException, Post } from '@nestjs/common';
import { z } from 'zod';
import { Me } from '../auth/auth.guard';
import { CurrentUser } from '../auth/identity-provider';
import { parse } from '../common/validation';
import { DatabaseService } from '../database/database.service';
import { pilotFeedback, pilotReactions, pilotSignals, pilotSurveyResponses } from '../database/schema';

/**
 * Pilot week: feedback messages, problems the app notices by itself (signals), 👍/👎 reactions and the survey.
 * Write-only from the app; read with the pilot-feedback-viewer. Temporary — remove with the client's
 * features/pilot-feedback folder once the pilot is over.
 */

/** Caps keeping context + screenshot under the 2mb body limit. */
const MAX_CONTEXT_CHARS = 400_000;
const SMALL_CONTEXT_CHARS = 100_000;
/** A failed request comes with its full payload and response. */
const SIGNAL_CONTEXT_CHARS = 300_000;

const context = (max: number) =>
  z.record(z.string(), z.unknown()).refine((c) => JSON.stringify(c).length <= max, 'context too large');

const feedbackBody = z.object({
  kind: z.enum(['bug', 'idea', 'confusing', 'other']),
  message: z.string().trim().min(1).max(10_000),
  route: z.string().max(2_000),
  context: z.record(z.string(), z.unknown()),
  screenshot: z
    .string()
    .max(1_400_000)
    .regex(/^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/, 'must be an image data URL')
    .nullish(),
});

const signalBody = z.object({
  kind: z.enum(['error', 'http', 'rage-click', 'dead-click']),
  fingerprint: z.string().min(1).max(500),
  message: z.string().max(5_000),
  route: z.string().max(2_000),
  context: context(SIGNAL_CONTEXT_CHARS),
});

const reactionBody = z.object({
  action: z.string().min(1).max(100),
  value: z.union([z.literal(1), z.literal(-1)]),
  comment: z.string().trim().max(2_000).nullish(),
  route: z.string().max(2_000),
  context: context(SMALL_CONTEXT_CHARS),
});

const surveyBody = z.object({
  survey: z.string().min(1).max(100),
  answers: z.array(z.record(z.string(), z.unknown())).max(100),
  context: context(SMALL_CONTEXT_CHARS),
});

/** Who sent it, as the server saw them: kept with the row even if the user is later removed. */
const sender = (me: CurrentUser) => ({ username: me.username, fullName: me.fullName, department: me.department, receivedAt: new Date().toISOString() });

@Injectable()
export class PilotFeedbackRepository {
  constructor(private readonly database: DatabaseService) {}

  async insertFeedback(row: typeof pilotFeedback.$inferInsert): Promise<string> {
    const [{ id }] = await this.database.db.insert(pilotFeedback).values(row).returning({ id: pilotFeedback.id });
    return id;
  }

  async insertSignal(row: typeof pilotSignals.$inferInsert): Promise<void> {
    await this.database.db.insert(pilotSignals).values(row);
  }

  async insertReaction(row: typeof pilotReactions.$inferInsert): Promise<void> {
    await this.database.db.insert(pilotReactions).values(row);
  }

  async insertSurvey(row: typeof pilotSurveyResponses.$inferInsert): Promise<void> {
    await this.database.db.insert(pilotSurveyResponses).values(row);
  }
}

@Controller('feedback')
export class PilotFeedbackController {
  constructor(private readonly repo: PilotFeedbackRepository) {}

  @Post()
  async create(@Me() me: CurrentUser, @Body() body: unknown, @Headers('user-agent') userAgent?: string): Promise<{ id: string }> {
    const { kind, message, route, context, screenshot } = parse(feedbackBody, body);
    if (JSON.stringify(context).length > MAX_CONTEXT_CHARS) throw new PayloadTooLargeException('context too large');
    const id = await this.repo.insertFeedback({
      userId: me.id,
      kind,
      message,
      route,
      userAgent: userAgent?.slice(0, 1_000) ?? null,
      screenshot: screenshot ?? null,
      context: { ...context, server: sender(me) },
    });
    return { id };
  }

  @Post('signals')
  async signal(@Me() me: CurrentUser, @Body() body: unknown): Promise<object> {
    const s = parse(signalBody, body);
    await this.repo.insertSignal({ ...s, userId: me.id, context: { ...s.context, server: sender(me) } });
    return {};
  }

  @Post('reactions')
  async reaction(@Me() me: CurrentUser, @Body() body: unknown): Promise<object> {
    const r = parse(reactionBody, body);
    await this.repo.insertReaction({ ...r, comment: r.comment || null, userId: me.id, context: { ...r.context, server: sender(me) } });
    return {};
  }

  @Post('survey')
  async survey(@Me() me: CurrentUser, @Body() body: unknown): Promise<object> {
    const s = parse(surveyBody, body);
    await this.repo.insertSurvey({ ...s, userId: me.id, context: { ...s.context, server: sender(me) } });
    return {};
  }
}

@Module({
  controllers: [PilotFeedbackController],
  providers: [PilotFeedbackRepository],
})
export class PilotFeedbackModule {}
