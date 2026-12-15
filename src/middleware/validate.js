import { HttpError } from '../utils/httpError.js';

/** Validate req.body (or req.query / req.params) with a zod schema and replace it with the parsed value. */
export const validate =
  (schema, part = 'body') =>
  (req, res, next) => {
    const result = schema.safeParse(req[part]);
    if (!result.success) {
      const first = result.error.issues[0];
      const where = first?.path?.length ? `${first.path.join('.')}: ` : '';
      return next(new HttpError(400, `${where}${first?.message ?? 'Invalid request'}`, result.error.flatten()));
    }
    req[part] = result.data;
    return next();
  };
