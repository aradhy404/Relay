import { Router } from 'express';
import { db } from '../db.js';
import { requireApiKey } from '../auth.js';
import { wrap } from '../util.js';

const router = Router();

// Store the event AND its delivery rows in one transaction, and only then reply 202.
// Either everything is saved or nothing is, so an accepted event can never be left without its deliveries.
router.post('/events', requireApiKey, wrap(async (req, res) => {
  const payload = req.body;
  const isObject = payload && typeof payload === 'object' && !Array.isArray(payload);
  if (!isObject || Object.keys(payload).length === 0) {
    return res.status(400).json({ error: 'JSON object body required' });
  }

  const client = await db.connect();
  try {
    await client.query('BEGIN');

    const { rows } = await client.query(
      'INSERT INTO events (user_id, payload) VALUES ($1, $2) RETURNING id, created_at',
      [req.userId, payload]
    );

    // One delivery per endpoint this customer has registered right now.
    await client.query(
      'INSERT INTO deliveries (event_id, endpoint_id) SELECT $1, id FROM endpoints WHERE user_id = $2',
      [rows[0].id, req.userId]
    );

    await client.query('COMMIT');
    res.status(202).json({ eventId: rows[0].id, receivedAt: rows[0].created_at });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}));

export default router;
