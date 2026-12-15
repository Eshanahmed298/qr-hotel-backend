import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { db } from '../db/index.js';
import { requireStaff } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler, HttpError } from '../utils/httpError.js';
import { publish } from '../utils/events.js';

const router = Router();

const callLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: { message: 'Please wait a moment before calling again.' } },
});

const TYPES = ['waiter', 'bill'];

/** Public: which requests are still waiting for a table. */
router.get(
  '/pending',
  validate(z.object({ table: z.coerce.number().int().min(1).max(200) }), 'query'),
  (req, res) => {
    const types = db
      .collection('calls')
      .filter((c) => !c.done && c.table === req.query.table)
      .map((c) => c.type);
    res.json({ types });
  },
);

/** Public: a guest calls a waiter or asks for the bill. */
router.post(
  '/',
  callLimiter,
  validate(z.object({ table: z.number().int().min(1).max(200), type: z.enum(TYPES) })),
  asyncHandler(async (req, res) => {
    const { table, type } = req.body;
    await db.transaction((data) => {
      if (table > data.settings.tables) throw new HttpError(400, `Table ${table} does not exist`);
      data.calls = data.calls.filter((c) => !c.done);
      if (!data.calls.some((c) => c.table === table && c.type === type)) {
        data.calls.push({ id: Date.now(), table, type, done: false, createdAt: Date.now() });
      }
    });
    publish('calls');
    res.status(201).json({ ok: true });
  }),
);

router.get('/', requireStaff, (req, res) => {
  res.json(db.collection('calls').filter((c) => !c.done));
});

router.patch(
  '/:id/done',
  requireStaff,
  asyncHandler(async (req, res) => {
    const call = await db.update('calls', Number(req.params.id), { done: true });
    if (!call) throw new HttpError(404, 'Request not found');
    publish('calls');
    res.json(call);
  }),
);

export default router;
