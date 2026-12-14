/**
 * Browser e2e: one shared server + client + database for the whole run (src/global-setup.ts), so test files run
 * one at a time (maxWorkers: 1) and each starts from a fresh seed (tests/*: `beforeAll(reseed)` when they write).
 */
module.exports = {
  rootDir: '.',
  testRegex: 'tests/.*\.e2e\.ts$',
  transform: { '^.+\.ts$': ['ts-jest', { tsconfig: 'tsconfig.json' }] },
  testEnvironment: '<rootDir>/src/environment.js',
  globalSetup: '<rootDir>/src/global-setup.ts',
  globalTeardown: '<rootDir>/src/global-teardown.ts',
  maxWorkers: 1,
  testTimeout: 60000,
};
