import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/index.js';
import { requireStaff } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler, HttpError } from '../utils/httpError.js';
import { publish } from '../utils/events.js';

const router = Router();
router.use(requireStaff);

router.post(
  '/',
  validate(z.object({ name: z.string().trim().min(1).max(40) })),
  asyncHandler(async (req, res) => {
    const cats = await db.transaction((data) => {
      if (data.settings.cats.includes(req.body.name)) throw new HttpError(409, 'That category already exists');
      data.settings.cats.push(req.body.name);
      return data.settings.cats;
    });
    publish('menu');
    res.status(201).json({ cats });
  }),
);

router.delete(
  '/:name',
  asyncHandler(async (req, res) => {
    const cats = await db.transaction((data) => {
      const { name } = req.params;
      if (!data.settings.cats.includes(name)) throw new HttpError(404, 'Category not found');
      if (data.menu.some((m) => m.cat === name)) throw new HttpError(409, 'Move or delete its dishes first');
      if (data.settings.cats.length === 1) throw new HttpError(409, 'Keep at least one category');
      data.settings.cats = data.settings.cats.filter((c) => c !== name);
      return data.settings.cats;
    });
    publish('menu');
    res.json({ cats });
  }),
);

export default router;
