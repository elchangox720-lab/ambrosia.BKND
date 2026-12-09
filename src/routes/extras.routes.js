import { Router } from 'express';
import mongoose from 'mongoose';
import Extra from '../models/Extra.js';
import { invalidateMenuCache } from '../services/catalog-cache.service.js';
import { authenticate, requireAdmin } from '../middleware/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { HttpError } from '../utils/httpError.js';

const router = Router();

function parseExtra(body, { partial = false } = {}) {
  const data = {};
  const errors = {};

  if (!partial || Object.hasOwn(body, 'name')) {
    const name = String(body.name || '').trim();

    if (name.length < 2 || name.length > 80) {
      errors.name = 'El nombre debe tener entre 2 y 80 caracteres';
    } else {
      data.name = name;
    }
  }

  if (!partial || Object.hasOwn(body, 'price')) {
    const price = Number(body.price);

    if (!Number.isFinite(price) || price < 0) {
      errors.price = 'El precio debe ser un número mayor o igual a 0';
    } else {
      data.price = Math.round(price);
    }
  }

  if (!partial || Object.hasOwn(body, 'kind')) {
    data.kind = body.kind === 'sauce' ? 'sauce' : 'extra';
  }

  if (!partial || Object.hasOwn(body, 'active')) {
    data.active = body.active !== false;
  }

  if (!partial || Object.hasOwn(body, 'soldOut')) {
    data.soldOut = Boolean(body.soldOut);
  }

  if (Object.keys(errors).length > 0) {
    throw new HttpError(422, 'Revisa los campos marcados', errors);
  }

  if (partial && Object.keys(data).length === 0) {
    throw new HttpError(400, 'No hay cambios para guardar');
  }

  return data;
}

function parseId(id) {
  if (!mongoose.isValidObjectId(id)) {
    throw new HttpError(404, 'Extra no encontrado');
  }

  return id;
}

router.get(
  '/',
  asyncHandler(async (_req, res) => {
    const items = await Extra.find({ active: true, soldOut: false })
      .sort({ kind: 1, name: 1 })
      .lean();

    res.json({ count: items.length, items });
  })
);

router.get(
  '/admin',
  authenticate,
  requireAdmin,
  asyncHandler(async (_req, res) => {
    const items = await Extra.find().sort({ kind: 1, name: 1 }).lean();
    res.json({ count: items.length, items });
  })
);

router.post(
  '/',
  authenticate,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const extra = await Extra.create(parseExtra(req.body));
    invalidateMenuCache();
    res.status(201).json({ extra, message: 'Extra creado correctamente' });
  })
);

router.put(
  '/:id',
  authenticate,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const extra = await Extra.findByIdAndUpdate(parseId(req.params.id), parseExtra(req.body, { partial: true }), {
      new: true,
      runValidators: true
    });

    if (!extra) {
      throw new HttpError(404, 'Extra no encontrado');
    }

    invalidateMenuCache();
    res.json({ extra, message: 'Extra actualizado correctamente' });
  })
);

export default router;
