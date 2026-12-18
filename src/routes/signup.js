import { Router } from 'express';
import crypto from 'node:crypto';
import { db } from '../db.js';
import { hash } from '../auth.js';

const router = Router();

router.post('/signup', async (req, res) => {
  try {
    const email = req.body?.email;

    if (typeof email !== 'string' || !email.includes('@')) {
      return res.status(400).json({ error: 'valid email required' });
    }

    const key = crypto.randomBytes(32).toString('hex');

    const result = await db.query(
      `WITH u AS (
         INSERT INTO users (email)
         VALUES ($1)
         ON CONFLICT (email) DO NOTHING
         RETURNING id
       )
       INSERT INTO api_keys (user_id, key_hash)
       SELECT id, $2 FROM u
       RETURNING user_id`,
      [email.trim().toLowerCase(), hash(key)]
    );

    if (result.rowCount === 0) {
      return res.status(409).json({
        error: 'email already registered'
      });
    }

    res.status(201).json({ apiKey: key });

  } catch (err) {
    console.error(err.message);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
