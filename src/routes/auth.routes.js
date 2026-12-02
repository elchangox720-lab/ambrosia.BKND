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

    const secret = process.env.JWT_SECRET;

    if (!secret) {
      throw new HttpError(500, 'JWT_SECRET no está configurada en el servidor');
    }

    const token = jwt.sign(
      { sub: String(user._id), role: user.role },
      secret,
      { expiresIn: process.env.JWT_EXPIRES_IN || '12h' }
    );

    res.json({ token, user });
  })
);

router.get(
  '/me',
  authenticate,
  asyncHandler(async (req, res) => {
    res.json({ user: req.user });
  })
);

export default router;
