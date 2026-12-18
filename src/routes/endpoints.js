import { Router } from 'express';
import crypto from 'node:crypto';
import { db } from '../db.js';
import { requireApiKey } from '../auth.js';
import { wrap } from '../util.js';

const router = Router();

router.post('/endpoints', requireApiKey, wrap(async (req, res) => {
  const url = req.body?.url;
  if (typeof url !== 'string') {
    return res.status(400).json({ error: 'url required' });
  }

  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return res.status(400).json({ error: 'url is not valid' });
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return res.status(400).json({ error: 'url must start with http:// or https://' });
  }

  const signingSecret = crypto.randomBytes(32).toString('hex');
  try {
    const { rows } = await db.query(
      `INSERT INTO endpoints (user_id, url, signing_secret)
       VALUES ($1, $2, $3)
       RETURNING id, url, created_at`,
      [req.userId, parsed.href, signingSecret]
    );
    res.status(201).json({ ...rows[0], signingSecret }); // secret shown only here
  } catch (err) {
    // 23505 = unique violation: this customer already registered this URL
    if (err.code === '23505') {
      return res.status(409).json({ error: 'endpoint already registered' });
    }
    throw err;
  }
}));

router.get('/endpoints', requireApiKey, wrap(async (req, res) => {
  const { rows } = await db.query(
    'SELECT id, url, created_at AS "createdAt" FROM endpoints WHERE user_id = $1 ORDER BY id',
    [req.userId]
  );
  res.json({ endpoints: rows });
}));

export default router;
