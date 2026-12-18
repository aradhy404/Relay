import { Router } from 'express';
import { db } from '../db.js';

const router = Router();

router.get('/health', async (req, res) => {
  try {
    await db.query('SELECT 1');
    res.json({ server: 'ok', database: 'ok' });
  } catch (err) {
    console.error(err.message);
    res.status(503).json({ server: 'ok', database: 'down' });
  }
});

export default router;
