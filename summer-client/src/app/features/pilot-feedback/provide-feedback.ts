import { inject, provideAppInitializer } from '@angular/core';
import { APP_CONFIG } from '../../core/config/app-config';
import { FeedbackRecorderService } from './feedback-recorder.service';
import { SignalsService } from './signals.service';

/**
 * Pilot week: starts recording at boot (when `features.feedback` is on), so the first message already has history,
 * and starts reporting problems the app notices by itself.
 */
export const provideFeedback = () =>
  provideAppInitializer(() => {
    if (!inject(APP_CONFIG).features.feedback) return;
    inject(FeedbackRecorderService).start();
    inject(SignalsService).start();
  });
