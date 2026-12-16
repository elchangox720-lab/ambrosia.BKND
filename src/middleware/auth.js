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

function readBearerToken(req) {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');
  return scheme === 'Bearer' && token ? token : '';
}

async function findUserFromToken(token) {
  const payload = jwt.verify(token, getJwtSecret());

  if (
    !payload ||
    typeof payload !== 'object' ||
    !payload.sub ||
    payload.type === 'refresh'
  ) {
    return null;
  }

  const user = await User.findById(payload.sub);
  return user && user.active && user.role === 'admin' ? user : null;
}

export const authenticate = asyncHandler(async (req, _res, next) => {
  const token = readBearerToken(req);

  if (!token) {
    throw new HttpError(401, 'Inicia sesión para continuar');
  }

  let user;

  try {
    user = await findUserFromToken(token);
  } catch {
    throw new HttpError(401, 'La sesión expiró o no es válida');
  }

  if (!user) {
    throw new HttpError(401, 'El usuario no está autorizado');
  }

  req.user = user;
  next();
});

export const optionalAuth = asyncHandler(async (req, _res, next) => {
  const token = readBearerToken(req);

  if (!token) {
    return next();
  }

  try {
    const user = await findUserFromToken(token);
    if (user) req.user = user;
  } catch {
    // Un pedido público puede continuar como invitado.
  }

  return next();
});

export function requireAdmin(req, _res, next) {
  if (req.user?.role !== 'admin') {
    return next(new HttpError(403, 'No tienes permisos de administrador'));
  }

  return next();
}
