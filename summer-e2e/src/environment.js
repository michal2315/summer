// Jest's node environment, plus a flag the browser helpers read in afterEach to save a screenshot + trace when a
// test failed (Jest has no "did this test fail" API inside hooks).
const { TestEnvironment } = require('jest-environment-node');

class E2EEnvironment extends TestEnvironment {
  async handleTestEvent(event) {
    if (event.name === 'test_start') this.global.__E2E_TEST_FAILED__ = false;
    if (event.name === 'test_fn_failure') this.global.__E2E_TEST_FAILED__ = true;
  }
}

module.exports = E2EEnvironment;
