import test from 'node:test';
import assert from 'node:assert/strict';
import { decide, isRetryable, retryDelaySeconds, MAX_ATTEMPTS } from '../src/delivery-rules.js';

test('a 2xx response is delivered', () => {
  assert.deepEqual(decide({ statusCode: 200, error: null, attempts: 1 }), { status: 'delivered', delaySeconds: 0 });
  assert.equal(decide({ statusCode: 204, error: null, attempts: 3 }).status, 'delivered');
});

test('a 500 is retried with a wait, until the attempts run out', () => {
  assert.deepEqual(decide({ statusCode: 500, error: null, attempts: 1 }), { status: 'pending', delaySeconds: 500 });
  assert.deepEqual(decide({ statusCode: 503, error: null, attempts: 2 }), { status: 'pending', delaySeconds: 1000 });
  assert.equal(decide({ statusCode: 500, error: null, attempts: MAX_ATTEMPTS }).status, 'failed');
});

test('a timeout or network error is retried like a 500', () => {
  assert.equal(decide({ statusCode: null, error: 'timeout', attempts: 1 }).status, 'pending');
  assert.equal(decide({ statusCode: null, error: 'ECONNREFUSED', attempts: 1 }).status, 'pending');
});

test('a 400 fails straight away, with no retry', () => {
  assert.equal(decide({ statusCode: 400, error: null, attempts: 1 }).status, 'failed');
  assert.equal(decide({ statusCode: 404, error: null, attempts: 1 }).status, 'failed');
});

test('408 and 429 are temporary, other 4xx and redirects are not', () => {
  assert.equal(isRetryable(408, null), true);
  assert.equal(isRetryable(429, null), true);
  assert.equal(isRetryable(401, null), false);
  assert.equal(isRetryable(301, null), false);
});

test('the wait doubles each time', () => {
  assert.deepEqual([1, 2, 3].map(retryDelaySeconds), [500, 1000, 2000]);
});
