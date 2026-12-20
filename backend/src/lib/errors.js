export class AppError extends Error {
  constructor(status, code, message, details) { super(message); this.status = status; this.code = code; this.details = details; }
}
export const notFound = (m = 'Not found') => new AppError(404, 'NOT_FOUND', m);
export const forbidden = (code, m) => new AppError(403, code, m);
export const conflict = (code, m) => new AppError(409, code, m);
