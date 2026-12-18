import { Router } from 'express';
import { requireApiKey } from '../auth.js';

const router = Router();

router.get('/me', requireApiKey, (req, res) => {
  res.json({
    userId: req.userId,
    email: req.email,
    createdAt: req.time
  });
});

export default router;
