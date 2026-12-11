import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { authenticate } from '../middleware/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { HttpError } from '../utils/httpError.js';

const router = Router();
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Demasiados intentos. Espera unos minutos.' },
});

const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Demasiados registros. Espera un momento.' },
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

function parseRegistration(body) {
  const errors = {};
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  const email =
    typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body?.password === 'string' ? body.password : '';
  const phone = typeof body?.phone === 'string' ? body.phone.trim() : '';

  if (!name) {
    errors.name = 'El nombre es obligatorio';
  } else if (name.length < 2) {
    errors.name = 'El nombre debe tener al menos 2 caracteres';
  } else if (name.length > 80) {
    errors.name = 'El nombre no puede superar los 80 caracteres';
  }

  if (!email) {
    errors.email = 'El correo es obligatorio';
  } else if (!EMAIL_PATTERN.test(email) || email.length > 120) {
    errors.email = 'Escribe un correo válido';
  }

  if (!password) {
    errors.password = 'La contraseña es obligatoria';
  } else if (password.length < 8) {
    errors.password = 'La contraseña debe tener al menos 8 caracteres';
  } else if (password.length > 128) {
    errors.password = 'La contraseña no puede superar los 128 caracteres';
  }

  if (phone.length > 40) {
    errors.phone = 'El teléfono no puede superar los 40 caracteres';
  }

  if (Object.keys(errors).length > 0) {
    throw new HttpError(400, 'Revisa los datos ingresados', errors);
  }

  return { name, email, password, phone };
}

async function ensureEmailAvailable(email) {
  const existing = await User.findOne({ email });

  if (existing) {
    throw new HttpError(409, 'Ya existe una cuenta con este correo');
  }
}

router.post(
  '/register',
  registerLimiter,
  asyncHandler(async (req, res) => {
    const data = parseRegistration(req.body);

    await ensureEmailAvailable(data.email);

    const user = await User.create({
      name: data.name,
      email: data.email,
      password: data.password,
      phone: data.phone,
      role: 'customer',
      active: true,
    });

    res.status(201).json(sessionPayload(user));
  })
);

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

    if (!user || !user.active) {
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
