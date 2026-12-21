export default async function globalTeardown(): Promise<void> {
  const state = globalThis.__SUMMER_E2E__;
  if (!state) return;
  await new Promise<void>((r) => state.web.close(() => r()));
  state.server.kill();
  await state.db.stop();
}
