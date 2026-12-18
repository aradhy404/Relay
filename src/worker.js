import { db } from './db.js';
import { MAX_ATTEMPTS, REQUEST_TIMEOUT_MS, decide } from './delivery-rules.js';

const POLL_MS = 2000;      // how long to sleep when there is nothing due
const BATCH_SIZE = 10;     // rows taken per round
const LEASE_SECONDS = 60;  // how long a worker owns a row; must be longer than REQUEST_TIMEOUT_MS

// Take due rows. This one statement is the whole queue:
//  - 'pending' rows whose time has come
//  - 'in_progress' rows whose lease ran out (their worker crashed)
// FOR UPDATE SKIP LOCKED means two workers never take the same row.
// attempts is bumped here, so a crashed try still counts.
const CLAIM_SQL = `
  UPDATE deliveries d
  SET status = 'in_progress',
      attempts = d.attempts + 1,
      locked_until = now() + make_interval(secs => $1::double precision)
  WHERE d.id IN (
    SELECT id FROM deliveries
    WHERE (status = 'pending' AND next_attempt_at <= now())
       OR (status = 'in_progress' AND locked_until < now())
    ORDER BY next_attempt_at
    LIMIT $2
    FOR UPDATE SKIP LOCKED
  )
  RETURNING d.id`;

const LOAD_SQL = `
  SELECT d.id, d.attempts, ev.id AS event_id, ev.payload, ep.url
  FROM deliveries d
  JOIN events ev ON ev.id = d.event_id
  JOIN endpoints ep ON ep.id = d.endpoint_id
  WHERE d.id = ANY($1::int[])`;

// Log the try and update the delivery in ONE statement, so they cannot disagree.
const FINISH_SQL = `
  WITH log AS (
    INSERT INTO delivery_attempts (delivery_id, attempt_no, status_code, error, duration_ms)
    VALUES ($1, $2, $3, $4, $5)
  )
  UPDATE deliveries
  SET status = $6::text,
      last_status_code = $3,
      locked_until = NULL,
      next_attempt_at = CASE WHEN $6::text = 'pending'
                             THEN now() + make_interval(secs => $7::double precision)
                             ELSE next_attempt_at END
  WHERE id = $1`;

async function send(job) {
  const started = Date.now();
  let statusCode = null;
  let error = null;
  try {
    const res = await fetch(job.url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-relay-event-id': String(job.event_id),     // same on every retry: the receiver uses it to spot repeats
        'x-relay-delivery-id': String(job.id),
        'x-relay-attempt': String(job.attempts)
      },
      body: JSON.stringify(job.payload),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      redirect: 'manual'                              // never follow a redirect to somewhere else
    });
    statusCode = res.status;
    await res.body?.cancel();
  } catch (err) {
    error = err.name === 'TimeoutError' ? 'timeout' : (err.cause?.code ?? err.message);
  }
  return { statusCode, error, durationMs: Date.now() - started };
}

async function deliver(job) {
  // Crashed on the last allowed try: the outcome is unknown and there are no tries left.
  if (job.attempts > MAX_ATTEMPTS) {
    await db.query(FINISH_SQL, [job.id, job.attempts, null,
      'worker stopped during the final attempt; gave up', null, 'failed', 0]);
    return;
  }

  const result = await send(job);
  const next = decide({ ...result, attempts: job.attempts });
  await db.query(FINISH_SQL, [job.id, job.attempts, result.statusCode, result.error,
    result.durationMs, next.status, next.delaySeconds]);
}

// One round: claim, load, deliver. Returns how many rows it handled.
export async function runOnce() {
  const claimed = await db.query(CLAIM_SQL, [LEASE_SECONDS, BATCH_SIZE]);
  if (claimed.rowCount === 0) return 0;

  const ids = claimed.rows.map((r) => r.id);
  const { rows } = await db.query(LOAD_SQL, [ids]);

  await Promise.all(rows.map((job) =>
    deliver(job).catch((err) => console.error(`delivery ${job.id}:`, err.message))
  ));
  return rows.length;
}

export function startWorker() {
  let stopping = false;
  let timer = null;
  let current = Promise.resolve();

  async function tick() {
    let handled = 0;
    try {
      handled = await runOnce();
    } catch (err) {
      console.error('worker:', err.message);
    }
    if (!stopping) timer = setTimeout(() => { current = tick(); }, handled === BATCH_SIZE ? 0 : POLL_MS);
  }

  current = tick();

  return {
    // Stop taking new work and wait for the round in progress to finish.
    async stop() {
      stopping = true;
      clearTimeout(timer);
      await current;
    }
  };
}
