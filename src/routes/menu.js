import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import express, { Router } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { db } from '../db/index.js';
import { requireStaff } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler, HttpError } from '../utils/httpError.js';
import { publish } from '../utils/events.js';
import { publicSettings } from '../utils/settings.js';

const router = Router();

/** A photo is either a file uploaded to this server or a link to an image on the web. */
const imageSchema = z
  .string()
  .trim()
  .max(500)
  .refine((v) => v === '' || v.startsWith('/uploads/') || /^https:\/\/\S+$/i.test(v), {
    message: 'Image must be an uploaded photo or an https link',
  });

const itemSchema = z.object({
  name: z.string().trim().min(1).max(80),
  desc: z.string().trim().max(240).default(''),
  price: z.number().int().min(0).max(1_000_000),
  cat: z.string().trim().min(1),
  veg: z.boolean().default(false),
  tag: z.string().trim().max(24).default(''),
  avail: z.boolean().default(true),
  image: imageSchema.default(''),
});

/** Detect the real image type from the first bytes, so a renamed file cannot slip through. */
function sniffImage(buf) {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') return 'webp';
  return null;
}

/** Delete a photo file we stored. Links to other websites are left alone. */
async function removeUpload(image) {
  if (typeof image === 'string' && image.startsWith('/uploads/')) {
    await fs.unlink(path.join(config.uploadsDir, path.basename(image))).catch(() => {});
  }
}

/** Public: the menu and the settings guests need. */
router.get('/', (req, res) => {
  res.json({ settings: publicSettings(db.doc('settings')), items: db.collection('menu') });
});

router.post(
  '/',
  requireStaff,
  validate(itemSchema),
  asyncHandler(async (req, res) => {
    const item = await db.transaction((data) => {
      if (!data.settings.cats.includes(req.body.cat)) throw new HttpError(400, 'Unknown category');
      const created = { id: `m${randomUUID().slice(0, 8)}`, ...req.body };
      data.menu.push(created);
      return created;
    });
    publish('menu');
    res.status(201).json(item);
  }),
);

router.patch(
  '/:id',
  requireStaff,
  validate(itemSchema.partial()),
  asyncHandler(async (req, res) => {
    const patch = Object.fromEntries(Object.entries(req.body).filter(([, v]) => v !== undefined));
    let oldImage = '';
    const item = await db.transaction((data) => {
      if (patch.cat && !data.settings.cats.includes(patch.cat)) throw new HttpError(400, 'Unknown category');
      const found = data.menu.find((m) => m.id === req.params.id);
      if (!found) throw new HttpError(404, 'Dish not found');
      oldImage = found.image ?? '';
      Object.assign(found, patch);
      return found;
    });
    if (patch.image !== undefined && patch.image !== oldImage) await removeUpload(oldImage);
    publish('menu');
    res.json(item);
  }),
);

router.delete(
  '/:id',
  requireStaff,
  asyncHandler(async (req, res) => {
    const existing = db.findById('menu', req.params.id);
    const removed = await db.remove('menu', req.params.id);
    if (!removed) throw new HttpError(404, 'Dish not found');
    await removeUpload(existing?.image);
    publish('menu');
    res.status(204).end();
  }),
);

/** Upload a photo. The browser sends the image bytes as the request body. */
router.post(
  '/:id/image',
  requireStaff,
  express.raw({ type: ['image/jpeg', 'image/png', 'image/webp'], limit: '3mb' }),
  asyncHandler(async (req, res) => {
    const bytes = req.body;
    if (!Buffer.isBuffer(bytes) || bytes.length === 0) throw new HttpError(400, 'Send a JPEG, PNG or WebP image');
    const ext = sniffImage(bytes);
    if (!ext) throw new HttpError(400, 'That file is not a valid JPEG, PNG or WebP image');
    const existing = db.findById('menu', req.params.id);
    if (!existing) throw new HttpError(404, 'Dish not found');

    await fs.mkdir(config.uploadsDir, { recursive: true });
    const file = `${existing.id}-${Date.now().toString(36)}.${ext}`;
    await fs.writeFile(path.join(config.uploadsDir, file), bytes);

    let oldImage = '';
    let item;
    try {
      item = await db.transaction((data) => {
        const found = data.menu.find((m) => m.id === existing.id);
        if (!found) throw new HttpError(404, 'Dish not found');
        oldImage = found.image ?? '';
        found.image = `/uploads/${file}`;
        return found;
      });
    } catch (err) {
      await removeUpload(`/uploads/${file}`);
      throw err;
    }
    await removeUpload(oldImage);
    publish('menu');
    res.json(item);
  }),
);

export default router;
