import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { authenticate } from '../middleware/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { HttpError } from '../utils/httpError.js';

const router = Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Demasiados intentos. Espera unos minutos.' },
});

function jwtSecret() {
  const secret = process.env.JWT_SECRET;

  if (!secret) {
    throw new HttpError(500, 'JWT_SECRET no está configurada en el servidor');
  }

  return secret;
}

function refreshSecret() {
  return process.env.JWT_REFRESH_SECRET || jwtSecret();
}

function signAccessToken(user) {
  return jwt.sign({ sub: String(user._id), type: 'access' }, jwtSecret(), {
    expiresIn: process.env.JWT_EXPIRES_IN || '12h',
  });
}

function signRefreshToken(user) {
  return jwt.sign({ sub: String(user._id), type: 'refresh' }, refreshSecret(), {
    expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '365d',
  });
}

function sessionPayload(user) {
  return {
    token: signAccessToken(user),
    refreshToken: signRefreshToken(user),
    user,
  };
}

router.post(
  '/login',
  loginLimiter,
  asyncHandler(async (req, res) => {
    const email =
      typeof req.body?.email === 'string'
        ? req.body.email.trim().toLowerCase()
        : '';
    const password =
      typeof req.body?.password === 'string' ? req.body.password : '';

    if (!email || !password) {
      throw new HttpError(400, 'Ingresa tu correo y contraseña');
    }

    const user = await User.findOne({ email }).select('+password');

    if (!user || !user.active) {
      throw new HttpError(401, 'Correo o contraseña incorrectos');
    }

    const validPassword = await user.comparePassword(password);

    if (!validPassword) {
      throw new HttpError(401, 'Correo o contraseña incorrectos');
    }

    if (user.role !== 'admin') {
      throw new HttpError(403, 'El acceso está disponible solo para administradores');
    }

    res.json(sessionPayload(user));
  })
);

router.post(
  '/refresh',
  asyncHandler(async (req, res) => {
    const refreshToken =
      typeof req.body?.refreshToken === 'string' ? req.body.refreshToken : '';

    if (!refreshToken) {
      throw new HttpError(401, 'Tu sesión expiró. Inicia sesión de nuevo.');
    }

    let payload;

    try {
      payload = jwt.verify(refreshToken, refreshSecret());
    } catch {
      throw new HttpError(401, 'Tu sesión expiró. Inicia sesión de nuevo.');
    }

    if (
      !payload ||
      typeof payload !== 'object' ||
      payload.type !== 'refresh' ||
      !payload.sub
    ) {
      throw new HttpError(401, 'Tu sesión expiró. Inicia sesión de nuevo.');
    }

    const user = await User.findById(payload.sub);

    if (!user || !user.active || user.role !== 'admin') {
      throw new HttpError(401, 'Tu sesión expiró. Inicia sesión de nuevo.');
    }

    res.json(sessionPayload(user));
  })
);

router.get(
  '/me',
  authenticate,
  asyncHandler(async (req, res) => {
    res.json({
      user: req.user,
      refreshToken: signRefreshToken(req.user),
    });
  })
);

export default router;
