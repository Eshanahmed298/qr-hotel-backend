import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { HttpError } from '../utils/httpError.js';

/** Only lets requests with a valid staff token through. */
export function requireStaff(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return next(new HttpError(401, 'Staff login required'));
  try {
    jwt.verify(token, config.jwtSecret);
    return next();
  } catch {
    return next(new HttpError(401, 'Session expired. Please log in again.'));
  }
}
