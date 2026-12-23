import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';
import { AppError } from '../lib/errors.js';
import { uid, sha256 } from '../repositories/index.js';

export function createAuthService({ repos, config }) {
  const DUMMY = bcrypt.hashSync('not-a-real-password', 4);
  const issue = (userId) => {
    const token = jwt.sign({ sub: userId, jti: uid() }, config.jwtSecret, { expiresIn: config.jwtExpires });
    return { token, user: repos.users.byId(userId) };
  };
  const unauth = () => new AppError(401, 'UNAUTHENTICATED', 'Your session has expired. Please sign in again.');

  return {
    async register({ email, password, display_name }, ctx) {
      if (repos.users.byEmail(email)) throw new AppError(409, 'EMAIL_TAKEN', 'An account with this email already exists.');
      const id = repos.users.create({ email, password_hash: await bcrypt.hash(password, config.bcryptRounds), display_name });
      repos.audit.add(id, 'account.register', null, ctx.ip);
      repos.notifications.create(id, 'welcome', 'Welcome to LaptopGuard', 'Add your first laptop to get started. Tracking only starts after you give consent.');
      return issue(id);
    },
    async login({ email, password }, ctx) {
      const u = repos.users.byEmail(email);
      const okPw = await bcrypt.compare(password, u ? u.password_hash : DUMMY);
      if (!u || !okPw) { if (u) repos.audit.add(u.id, 'auth.login_failed', null, ctx.ip); throw new AppError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.'); }
      repos.users.touchLogin(u.id);
      repos.audit.add(u.id, 'auth.login', null, ctx.ip);
      return issue(u.id);
    },
    verify(token) {
      let payload;
      try { payload = jwt.verify(token, config.jwtSecret); } catch { throw unauth(); }
      if (repos.tokens.isRevoked(payload.jti)) throw unauth();
      const user = repos.users.byId(payload.sub);
      if (!user) throw unauth();
      return { user, payload };
    },
    logout(payload, ctx) {
      repos.tokens.revoke(payload.jti, new Date(payload.exp * 1000).toISOString());
      repos.audit.add(payload.sub, 'auth.logout', null, ctx.ip);
    },
    forgot({ email }, ctx) {
      const u = repos.users.byEmail(email);
      let devToken;
      if (u) {
        const raw = crypto.randomBytes(9).toString('base64url');
        repos.tokens.createReset(u.id, sha256(raw), new Date(Date.now() + 15 * 60 * 1000).toISOString());
        repos.audit.add(u.id, 'auth.reset_requested', null, ctx.ip);
        // Local mode: no email service. The code is printed to the backend console.
        if (!config.production) console.log(`\n[LaptopGuard] Password reset code for ${email}: ${raw}  (valid 15 minutes)\n`);
        else console.warn('[LaptopGuard] Password reset requested but no email service is configured; the code was not delivered.');
        if (config.devShowResetToken) devToken = raw;
      }
      const message = config.devShowResetToken || process.env.NODE_ENV !== 'production'
        ? 'If that email has an account, a reset code was generated. In local mode, read it in the backend terminal.'
        : 'If that email has an account, a reset was requested. Email delivery is not configured on this server, so contact the administrator.';
      return { message, dev_token: devToken };
    },
    async reset({ token, password }, ctx) {
      const r = repos.tokens.findReset(sha256(token));
      if (!r || r.used_at || Date.parse(r.expires_at) < Date.now()) throw new AppError(400, 'INVALID_RESET', 'That reset code is invalid or has expired.');
      repos.users.setPassword(r.user_id, await bcrypt.hash(password, config.bcryptRounds));
      repos.tokens.useReset(r.id);
      repos.audit.add(r.user_id, 'auth.password_reset', null, ctx.ip);
      return { message: 'Password updated. You can sign in now.' };
    },
    async changePassword(user, { current_password, new_password }, ctx) {
      const raw = repos.users.raw(user.id);
      if (!(await bcrypt.compare(current_password, raw.password_hash))) throw new AppError(400, 'WRONG_PASSWORD', 'Current password is incorrect.');
      repos.users.setPassword(user.id, await bcrypt.hash(new_password, config.bcryptRounds));
      repos.audit.add(user.id, 'auth.password_changed', null, ctx.ip);
    },
    async deleteAccount(user, { password }) {
      const raw = repos.users.raw(user.id);
      if (!(await bcrypt.compare(password, raw.password_hash))) throw new AppError(400, 'WRONG_PASSWORD', 'Password is incorrect.');
      repos.users.remove(user.id);
    },
  };
}
