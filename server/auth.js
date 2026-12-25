import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { db, sanitizeUser } from './db.js';

const JWT_SECRET = process.env.JWT_SECRET || 'exam-companion-dev-secret-change-in-production';
export const COOKIE_NAME = 'ec_token';

export function hashPassword(password) {
  return bcrypt.hashSync(password, 10);
}

export function verifyPassword(password, hash) {
  return bcrypt.compareSync(password, hash);
}

export function signToken(userId) {
  return jwt.sign({ uid: userId }, JWT_SECRET, { expiresIn: '14d' });
}

export function setAuthCookie(res, token) {
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: false,
    maxAge: 14 * 24 * 60 * 60 * 1000
  });
}

export function clearAuthCookie(res) {
  res.clearCookie(COOKIE_NAME);
}

export function requireAuth(req, res, next) {
  try {
    let token = req.cookies?.[COOKIE_NAME];
    if (!token && req.headers.authorization?.startsWith('Bearer ')) {
      token = req.headers.authorization.slice(7).trim();
    }
    if (!token) {
      return res.status(401).json({ error: 'يرجى تسجيل الدخول للمتابعة' });
    }
    const payload = jwt.verify(token, JWT_SECRET);
    const user = db.prepare(`SELECT * FROM users WHERE id = ?`).get(payload.uid);
    if (!user) {
      return res.status(401).json({ error: 'الحساب غير موجود' });
    }
    req.user = user;
    req.safeUser = sanitizeUser(user);
    next();
  } catch {
    return res.status(401).json({ error: 'انتهت صلاحية الجلسة، يرجى تسجيل الدخول مجددًا' });
  }
}
