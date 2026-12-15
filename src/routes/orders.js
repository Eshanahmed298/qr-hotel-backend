import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { db } from '../db/index.js';
import { PAY_METHODS } from '../db/seed.js';
import { requireStaff } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { createOrder, changeStatus } from '../services/orderService.js';
import { asyncHandler } from '../utils/httpError.js';
import { publish } from '../utils/events.js';

const router = Router();

const orderLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: { message: 'Too many orders. Please wait a moment.' } },
});

const createSchema = z.object({
  table: z.number().int().min(1).max(200),
  items: z
    .array(z.object({ id: z.string().min(1).max(40), qty: z.number().int().min(1).max(50) }))
    .min(1)
    .max(40),
  note: z.string().trim().max(300).default(''),
  pay: z.enum(PAY_METHODS).default(PAY_METHODS[0]),
});

/** What a guest may see about an order: no payment details. */
const guestView = (o) => ({
  id: o.id,
  table: o.table,
  items: o.items.map(({ name, qty }) => ({ name, qty })),
  total: o.total,
  status: o.status,
  createdAt: o.createdAt,
});

/* ---------- public ---------- */

router.post(
  '/',
  orderLimiter,
  validate(createSchema),
  asyncHandler(async (req, res) => {
    const order = await createOrder(req.body);
    publish('orders');
    res.status(201).json(guestView(order));
  }),
);

/** Guests follow their own orders by id: /api/orders/track?ids=1001,1002 */
router.get('/track', validate(z.object({ ids: z.string().regex(/^\d+(,\d+){0,29}$/) }), 'query'), (req, res) => {
  const ids = new Set(req.query.ids.split(',').map(Number));
  res.json(
    db
      .collection('orders')
      .filter((o) => ids.has(o.id))
      .sort((a, b) => b.createdAt - a.createdAt)
      .map(guestView),
  );
});

/** A guest can cancel only before the kitchen has started, and only from the same table. */
router.post(
  '/:id/cancel',
  validate(z.object({ table: z.number().int().min(1) })),
  asyncHandler(async (req, res) => {
    const order = await changeStatus(Number(req.params.id), 'cancelled', {
      onlyIf: (o) => ['pending', 'new'].includes(o.status) && o.table === req.body.table,
    });
    publish('orders');
    res.json(guestView(order));
  }),
);

/* ---------- staff ---------- */

router.get('/', requireStaff, (req, res) => {
  res.json(db.collection('orders').sort((a, b) => b.createdAt - a.createdAt).slice(0, 300));
});

router.patch(
  '/:id/status',
  requireStaff,
  validate(z.object({ status: z.enum(['new', 'preparing', 'ready', 'served', 'cancelled']) })),
  asyncHandler(async (req, res) => {
    const order = await changeStatus(Number(req.params.id), req.body.status);
    publish('orders');
    res.json(order);
  }),
);

router.delete(
  '/',
  requireStaff,
  asyncHandler(async (req, res) => {
    await db.transaction((data) => {
      data.orders = [];
      data.calls = [];
    });
    publish('orders');
    publish('calls');
    res.status(204).end();
  }),
);

export default router;
