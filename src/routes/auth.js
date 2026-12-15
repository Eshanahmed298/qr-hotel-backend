import { Router } from 'express';
import jwt from 'jsonwebtoken';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { config } from '../config.js';
import { db } from '../db/index.js';
import { requireStaff } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler, HttpError } from '../utils/httpError.js';
import { verifyPin } from '../utils/pin.js';

const router = Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: { message: 'Too many attempts. Try again in a few minutes.' } },
});

const loginSchema = z.object({ pin: z.string().min(3).max(12) });

router.post(
  '/login',
  loginLimiter,
  validate(loginSchema),
  asyncHandler(async (req, res) => {
    const { pinHash } = db.doc('settings');
    if (!verifyPin(req.body.pin, pinHash)) throw new HttpError(401, 'That PIN is not right');
    const token = jwt.sign({ role: 'staff' }, config.jwtSecret, { expiresIn: config.tokenTtl });
    res.json({ token });
  }),
);

/** Lets the browser check that its saved token is still valid. */
router.get('/me', requireStaff, (req, res) => res.json({ role: 'staff' }));

export default router;
