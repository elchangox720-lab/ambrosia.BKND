import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { HttpError } from '../utils/httpError.js';

function getJwtSecret() {
  const secret = process.env.JWT_SECRET;

  if (!secret) {
    throw new HttpError(500, 'JWT_SECRET no está configurada en el servidor');
  }

  return secret;
}

export const authenticate = asyncHandler(async (req, _res, next) => {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');

  if (scheme !== 'Bearer' || !token) {
    throw new HttpError(401, 'Inicia sesión para continuar');
  }

  let payload;

  try {
    payload = jwt.verify(token, getJwtSecret());
  } catch {
    throw new HttpError(401, 'La sesión expiró o no es válida');
  }

  if (!payload || typeof payload !== 'object' || !payload.sub) {
    throw new HttpError(401, 'La sesión no es válida');
  }

  const user = await User.findById(payload.sub);

  if (!user || !user.active) {
    throw new HttpError(401, 'El usuario no está autorizado');
  }

  if (user.role !== 'admin') {
    throw new HttpError(403, 'No tienes permisos de administrador');
  }

  req.user = user;
  next();
});

export function requireAdmin(req, _res, next) {
  if (req.user?.role !== 'admin') {
    return next(new HttpError(403, 'No tienes permisos de administrador'));
  }

  return next();
}
