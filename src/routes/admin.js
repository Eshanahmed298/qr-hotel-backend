import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/index.js';
import { requireStaff } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { overview } from '../services/orderService.js';
import { asyncHandler } from '../utils/httpError.js';
import { hashPin } from '../utils/pin.js';
import { publish } from '../utils/events.js';
import { staffSettings } from '../utils/settings.js';

const router = Router();
router.use(requireStaff);

const settingsSchema = z
  .object({
    name: z.string().trim().min(1).max(60),
    tables: z.number().int().min(1).max(60),
    tax: z.number().min(0).max(30),
    requireApproval: z.boolean(),
    publicUrl: z.union([z.literal(''), z.string().trim().url().max(300)]),
    pin: z.string().regex(/^\d{4,8}$/, 'PIN must be 4 to 8 digits'),
  })
  .partial();

router.get('/stats/overview', (req, res) => res.json(overview()));

router.get('/settings', (req, res) => res.json(staffSettings(db.doc('settings'))));

router.put(
  '/settings',
  validate(settingsSchema),
  asyncHandler(async (req, res) => {
    const { pin, ...rest } = req.body;
    const settings = await db.transaction((data) => {
      Object.assign(data.settings, rest);
      if (pin) data.settings.pinHash = hashPin(pin);
      return data.settings;
    });
    publish('settings');
    publish('menu');
    res.json(staffSettings(settings));
  }),
);

/** Wipe everything and load the demo menu again. */
router.post(
  '/reset',
  asyncHandler(async (req, res) => {
    await db.reset();
    ['menu', 'orders', 'calls', 'settings'].forEach(publish);
    res.status(204).end();
  }),
);

export default router;
