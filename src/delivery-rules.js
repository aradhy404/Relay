// The rules for what happens after one delivery attempt.
// Pure functions with no database and no network, so they are easy to test.

export const MAX_ATTEMPTS = 3;          // total tries, including the first one
export const BASE_DELAY_SECONDS = 500;  // wait after the 1st failure; doubles each time
export const REQUEST_TIMEOUT_MS = 10_000;

// Wait before the next try, given how many tries have already happened.
export function retryDelaySeconds(attemptsSoFar) {
  return BASE_DELAY_SECONDS * 2 ** (attemptsSoFar - 1);
}

// Temporary problems are worth retrying. A receiver that rejected the request
// itself (400, 404, a redirect...) would reject it again, so those are not retried.
export function isRetryable(statusCode, error) {
  if (error) return true;                       // timeout or network error
  if (statusCode === 408 || statusCode === 429) return true;
  return statusCode >= 500;
}

// Decide the delivery's next state.
// Returns { status: 'delivered' | 'pending' | 'failed', delaySeconds }.
export function decide({ statusCode, error, attempts }) {
  if (!error && statusCode >= 200 && statusCode < 300) {
    return { status: 'delivered', delaySeconds: 0 };
  }
  if (!isRetryable(statusCode, error) || attempts >= MAX_ATTEMPTS) {
    return { status: 'failed', delaySeconds: 0 };
  }
  return { status: 'pending', delaySeconds: retryDelaySeconds(attempts) };
}
