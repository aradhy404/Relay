import express from 'express';
import crypto from 'node:crypto';
import pg from 'pg';

const db = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const app = express();
app.use(express.json());

const hash = (key) => crypto.createHash('sha256').update(key).digest('hex');

app.get('/health', async (req, res) => {
  try {
    await db.query('SELECT 1');
    res.json({ server: 'ok', database: 'ok' });
  } catch (err) {
    console.error(err.message);
    res.status(503).json({ server: 'ok', database: 'down' });
  }
});

app.post('/signup', async (req, res) => {
  const email = req.body?.email;
  if (typeof email !== 'string' || !email.includes('@')) {
    return res.status(400).json({ error: 'valid email required' });
  }

  const key = crypto.randomBytes(32).toString('hex');
  const result = await db.query(
    `WITH u AS (
       INSERT INTO users (email) VALUES ($1)
       ON CONFLICT (email) DO NOTHING RETURNING id
     )
     INSERT INTO api_keys (user_id, key_hash)
     SELECT id, $2 FROM u RETURNING user_id`,
    [email.trim().toLowerCase(), hash(key)]
  );

  if (result.rowCount === 0) {
    return res.status(409).json({ error: 'email already registered' });
  }
  res.status(201).json({ apiKey: key }); // shown only once
});

async function requireApiKey(req, res, next) {
  const key = req.get('x-api-key');
  if (!key) return res.status(401).json({ error: 'API key missing' });

  const { rows } = await db.query(
    'SELECT user_id FROM api_keys WHERE key_hash = $1',
    [hash(key)]
  );
  if (!rows[0]) return res.status(401).json({ error: 'invalid API key' });

  req.userId = rows[0].user_id;
  next();
}

app.get('/me', requireApiKey, (req, res) => res.json({ userId: req.userId }));

app.listen(3000, () => console.log('listening on 3000'));