import { ChangeDetectionStrategy, Component } from '@angular/core';
import { FeedbackButtonComponent } from '../feedback-button/feedback-button.component';
import { ReactionCardComponent } from '../reactions/reaction-card/reaction-card.component';

/** Pilot week: everything the pilot adds to the page — the feedback button and the 👍/👎 card (the survey button is hidden for now). */
@Component({
  selector: 'app-pilot-widgets',
  imports: [FeedbackButtonComponent, ReactionCardComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './pilot-widgets.component.html',
})
export class PilotWidgetsComponent {}
