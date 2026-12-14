import { Routes } from '@angular/router';

export default [
  { path: ':id', loadComponent: () => import('../features/running/running-page/running-page.component').then((m) => m.RunningPageComponent), title: 'Summer · תמצית רצף' },
  // A sumaroon used to have a page of its own; old links open its running summary.
  { path: ':id/s/:sumaroonId', redirectTo: ':id' },
] satisfies Routes;
