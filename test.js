const base = 'http://localhost:3000';

async function show(label, path, options) {
  const res = await fetch(base + path, options);
  const body = await res.json();
  console.log(label, res.status, JSON.stringify(body));
  return body;
}

const signup = {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ email: `test${Date.now()}@example.com` }),
};

const { apiKey } = await show('signup', '/signup', signup);
await show('same email', '/signup', signup);
await show('correct key', '/me', { headers: { 'x-api-key': apiKey } });
await show('wrong key', '/me', { headers: { 'x-api-key': 'wrong' } });
await show('no key', '/me');