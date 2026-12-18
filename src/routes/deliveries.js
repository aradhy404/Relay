import { Router } from 'express';
import { db } from '../db.js';
import { requireApiKey } from '../auth.js';
import { wrap } from '../util.js';

const router = Router();

const STATUSES = ['pending', 'in_progress', 'delivered', 'failed'];

// Every query joins through events and filters on events.user_id,
// so a customer can only ever see or touch their own deliveries.

router.get('/deliveries', requireApiKey, wrap(async (req, res) => {
  const { status, eventId } = req.query;

  const limit = req.query.limit === undefined ? 100:Number(req.query.limit);
  if(!Number.isInteger(limit)|| 1>limit||500<limit){
    return res.status(400).json({ error: 'Limit must be a number ans should be under 500' });
  }
  if (status !== undefined && !STATUSES.includes(status)) {
    return res.status(400).json({ error: `status must be one of: ${STATUSES.join(', ')}` });
  }
  if (eventId !== undefined && !/^\d+$/.test(eventId)) {
    return res.status(400).json({ error: 'eventId must be a number' });
  }

  const { rows } = await db.query(
    `SELECT d.id,
            d.event_id AS "eventId",
            d.endpoint_id AS "endpointId",
            ep.url,
            d.status,
            d.attempts,
            d.next_attempt_at AS "nextAttemptAt",
            d.last_status_code AS "lastStatusCode",
            d.created_at AS "createdAt"
     FROM deliveries d
     JOIN events ev ON ev.id = d.event_id
     JOIN endpoints ep ON ep.id = d.endpoint_id
     WHERE ev.user_id = $1
       AND ($2::text IS NULL OR d.status = $2)
       AND ($3::int IS NULL OR d.event_id = $3)
     ORDER BY d.id DESC
     LIMIT  $4`,
    [req.userId, status ?? null, eventId ?? null, limit]
  );
  res.json({ deliveries: rows });
}));

// Returns the delivery row if it belongs to the caller, otherwise undefined.
async function findOwned(deliveryId, userId) {
  const { rows } = await db.query(
    `SELECT d.id, d.status
     FROM deliveries d
     JOIN events ev ON ev.id = d.event_id
     WHERE d.id = $1 AND ev.user_id = $2`,
    [deliveryId, userId]
  );
  return rows[0];
}

router.get('/deliveries/:id/attempts', requireApiKey, wrap(async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) {
    return res.status(400).json({ error: 'id must be a number' });
  }
  // 404 (not 403) for someone else's delivery: don't reveal that it exists.
  if (!(await findOwned(req.params.id, req.userId))) {
    return res.status(404).json({ error: 'delivery not found' });
  }

  const { rows } = await db.query(
    `SELECT attempt_no AS "attemptNo",
            status_code AS "statusCode",
            error,
            duration_ms AS "durationMs",
            created_at AS "createdAt"
     FROM delivery_attempts
     WHERE delivery_id = $1
     ORDER BY id`,
    [req.params.id]
  );
  res.json({ attempts: rows });
}));

// Replay: put a FAILED delivery back in the queue with a fresh set of tries.
router.post('/deliveries/:id/replay', requireApiKey, wrap(async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) {
    return res.status(400).json({ error: 'id must be a number' });
  }
  const delivery = await findOwned(req.params.id, req.userId);
  if (!delivery) {
    return res.status(404).json({ error: 'delivery not found' });
  }
  if (delivery.status !== 'failed') {
    return res.status(409).json({ error: `only failed deliveries can be replayed (this one is ${delivery.status})` });
  }

  // AND status = 'failed' again: if two replays race, only one wins.
  const { rows } = await db.query(
    `UPDATE deliveries
     SET status = 'pending', attempts = 0, next_attempt_at = now(), locked_until = NULL
     WHERE id = $1 AND status = 'failed'
     RETURNING id, status`,
    [delivery.id]
  );
  if (rows.length === 0) {
    return res.status(409).json({ error: 'delivery is no longer failed' });
  }
  res.status(202).json(rows[0]);
}));

export default router;
