import { ZodError } from 'zod';
import { AppError } from '../lib/errors.js';

export const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
export const ok = (res, data, status = 200) => res.status(status).json({ ok: true, data });
export const parse = (schema, data) => schema.parse(data ?? {});
export const ctxOf = (req) => ({ ip: req.ip });
const bearer = (req) => { const h = req.headers.authorization || ''; return h.startsWith('Bearer ') ? h.slice(7).trim() : null; };

export const requireUser = (auth) => (req, res, next) => {
  try { const t = bearer(req); if (!t) throw new AppError(401, 'UNAUTHENTICATED', 'Sign in to continue.'); const r = auth.verify(t); req.user = r.user; req.jwt = r.payload; next(); } catch (e) { next(e); }
};
export const requireAdmin = (req, res, next) => next(req.user?.is_admin ? undefined : new AppError(403, 'FORBIDDEN', 'Administrator access is required.'));
export const requireAgent = (tracking) => (req, res, next) => {
  try { const t = bearer(req); if (!t || !t.startsWith('lga_')) throw new AppError(401, 'AGENT_UNAUTHENTICATED', 'Missing or invalid agent token.'); req.agent = tracking.authenticateAgent(t); next(); } catch (e) { next(e); }
};
export const requireDetector = (ble) => (req, res, next) => {
  try { const t = bearer(req); if (!t || !t.startsWith('lgd_')) throw new AppError(401, 'DETECTOR_UNAUTHENTICATED', 'Missing or invalid detector token.'); req.detector = ble.authenticateDetector(t); next(); } catch (e) { next(e); }
};

export function errorHandler(err, req, res, _next) {
  if (err instanceof ZodError) {
    return res.status(400).json({ ok: false, error: { code: 'VALIDATION_ERROR', message: 'Please fix the highlighted fields.', details: err.issues.map((i) => ({ field: i.path.join('.') || '_', message: i.message })) } });
  }
  if (err instanceof AppError) return res.status(err.status).json({ ok: false, error: { code: err.code, message: err.message, details: err.details } });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ ok: false, error: { code: 'BAD_JSON', message: 'Request body is not valid JSON.' } });
  if (err.type === 'entity.too.large') return res.status(413).json({ ok: false, error: { code: 'TOO_LARGE', message: 'The request or file is too large (files: 5 MB maximum).' } });
  console.error('[error]', err);
  return res.status(500).json({ ok: false, error: { code: 'SERVER_ERROR', message: 'Something went wrong on the server.' } });
}
