
import express from 'express';
import crypto from 'node:crypto';
import pg from 'pg';

const db = new pg.Pool({
  connectionString: process.env.DATABASE_URL
});

const app = express();
app.use(express.json());

const hash = (key) =>
  crypto.createHash('sha256').update(key).digest('hex');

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

async function requireApiKey(req, res, next) {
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
app.get('/me', requireApiKey, (req, res) => {
  res.json({
    userId: req.userId,
    email: req.email,
    createdAt: req.time
  });
});


const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);

app.post('/endpoints', requireApiKey, wrap(async (req, res) => {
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
  const { rows } = await db.query(
    `INSERT INTO endpoints (user_id, url, signing_secret)
     VALUES ($1, $2, $3)
     RETURNING id, url, created_at`,
    [req.userId, parsed.href, signingSecret]
  );

  res.status(201).json({ ...rows[0], signingSecret }); // secret shown only here
}));

app.get('/endpoints', requireApiKey, wrap(async (req, res) => {
  const { rows } = await db.query(
    'SELECT id, url, created_at AS "createdAt" FROM endpoints WHERE user_id = $1 ORDER BY id',
    [req.userId]
  );
  res.json({ endpoints: rows });
}));

app.post('/events', requireApiKey, wrap(async (req, res) => {
  const payload = req.body;
  const isObject = payload && typeof payload === 'object' && !Array.isArray(payload);
  if (!isObject || Object.keys(payload).length === 0) {
    return res.status(400).json({ error: 'JSON object body required' });
  }

  const { rows } = await db.query(
    'INSERT INTO events (user_id, payload) VALUES ($1, $2) RETURNING id, created_at',
    [req.userId, payload]
  );

  res.status(202).json({ eventId: rows[0].id, receivedAt: rows[0].created_at });
}));

app.use((err, req, res, next) => {
  console.error(err.message);
  res.status(500).json({ error: 'internal error' });
});


app.listen(3000, () => {
  console.log('listening on 3000');
});
