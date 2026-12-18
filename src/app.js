import express from 'express';
import healthRouter from './routes/health.js';
import signupRouter from './routes/signup.js';
import meRouter from './routes/me.js';
import endpointsRouter from './routes/endpoints.js';
import eventsRouter from './routes/events.js';
import deliveriesRouter from './routes/deliveries.js';

export const app = express();
app.use(express.json());

app.use(healthRouter);
app.use(signupRouter);
app.use(meRouter);
app.use(endpointsRouter);
app.use(eventsRouter);
app.use(deliveriesRouter);

// Last-resort error handler. Must come AFTER all routes.
app.use((err, req, res, next) => {
  console.error(err.message);
  res.status(500).json({ error: 'internal error' });
});
