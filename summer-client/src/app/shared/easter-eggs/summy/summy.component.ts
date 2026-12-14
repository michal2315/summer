import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * search — magnifying glass, eyes scanning (no search results)
 * empty  — sunglasses, chilling (nothing here yet)
 * error  — dizzy and sweating (server error)
 * lost   — looking around with a question mark (404)
 * locked — holding a padlock (no permission)
 * soldier — helmet on, holding a Tavor (the "tavor" search)
 * target — winking through a red-dot reticle (a search with exactly one hit)
 * pm — ginger curls, big grin, ticking off a clipboard (the "tomer" search)
 * love — beaming, a heart beating beside (👍 after an action)
 * sad — frowning, sweating (👎 after an action)
 * detective — squinting through a magnifying glass (feedback: a bug)
 * confused — one eyebrow up, a wobbly mouth and a question mark (feedback: something unclear)
 * idea — beaming under a lightbulb that glows (feedback: an idea)
 * chatty — smiling, typing dots in a speech bubble (feedback: anything else)
 * pilot — aviator cap, goggles up, scarf in the wind (the pilot feedback viewer's logo: pilot-feedback-viewer/public/summy-pilot.svg)
 */
export type SummyMood =
  | 'search'
  | 'empty'
  | 'error'
  | 'lost'
  | 'locked'
  | 'soldier'
  | 'target'
  | 'pm'
  | 'love'
  | 'sad'
  | 'detective'
  | 'confused'
  | 'idea'
  | 'chatty'
  | 'pilot';

let nextId = 0;

/** Summy, Summer's sun mascot — an animated SVG for empty and error states. */
@Component({
  selector: 'app-summy',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true', '[class]': "'mood-' + mood()", '[style.--size.px]': 'size()' },
  templateUrl: './summy.component.html',
  styleUrl: './summy.component.scss',
})
export class SummyComponent {
  readonly mood = input<SummyMood>('empty');
  readonly size = input(96);
  readonly rays = Array.from({ length: 12 }, (_, i) => i * 30);
  /** Several Summies can share a page (the 👍/👎 pair): each needs its own gradient id. */
  readonly gradientId = `summy-face-${nextId++}`;
}
