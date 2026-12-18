import crypto from 'node:crypto';
import { db } from './db.js';

export const hash = (key) =>
  crypto.createHash('sha256').update(key).digest('hex');

export async function requireApiKey(req, res, next) {
  try {
    const key = req.get('x-api-key');

    if (!key) {
      return res.status(401).json({ error: 'API key missing' });
    }

    const { rows } = await db.query(
      `SELECT
         users.id,
         users.email,
         users.created_at AS time
       FROM api_keys
       JOIN users ON api_keys.user_id = users.id
       WHERE api_keys.key_hash = $1`,
      [hash(key)]
    );

    if (rows.length === 0) {
      return res.status(401).json({ error: 'invalid API key' });
    }

    req.email = rows[0].email;
    req.userId = rows[0].id;
    req.time = rows[0].time;

    next();

  } catch (err) {
    console.error(err.message);
    res.status(500).json({ error: 'Internal server error' });
  }
}
