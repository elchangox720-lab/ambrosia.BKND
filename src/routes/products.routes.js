import { Router } from 'express';
import mongoose from 'mongoose';
import Extra from '../models/Extra.js';
import Product from '../models/Product.js';
import { defaultCustomizationGroups } from '../data/defaultCustomizations.js';
import {
  hydrateProductCustomizations,
  hydrateProductsCustomizations,
  linkCustomizationExtras
} from '../services/customizations.service.js';
import {
  invalidateMenuCache,
  readMenuCache,
  writeMenuCache
} from '../services/catalog-cache.service.js';
import { authenticate, requireAdmin } from '../middleware/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { HttpError } from '../utils/httpError.js';

const router = Router();

const CATEGORIES = [
  'hamburguesas',
  'perros',
  'salchipapas',
  'papas',
  'alitas',
  'combos',
  'bebidas',
];
const ALLERGENS = [
  'gluten',
  'lacteos',
  'huevo',
  'soya',
  'mani',
  'frutos_secos',
  'pescado',
  'mariscos',
  'ajonjoli',
  'mostaza',
  'sulfitos',
  'apio',
];
const DIETARY = ['vegetariano', 'vegano', 'sin_gluten', 'sin_lacteos', 'picante', 'sin_azucar'];
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const IMAGE_PATTERN = /^data:image\/(jpeg|jpg|png|webp);base64,([a-z0-9+/=\r\n]+)$/i;

function validateImage(image) {
  if (typeof image !== 'string' || !image.trim()) {
    return { ok: false, message: 'La imagen es obligatoria' };
  }

  const match = IMAGE_PATTERN.exec(image.trim());

  if (!match) {
    return { ok: false, message: 'La imagen debe estar en formato JPG, PNG o WEBP' };
  }

  const base64 = match[2].replace(/\s/g, '');
  const padding = (base64.match(/=*$/)?.[0] || '').length;
  const bytes = Math.floor((base64.length * 3) / 4) - padding;

  if (bytes <= 0) {
    return { ok: false, message: 'La imagen no es válida' };
  }

  if (bytes > MAX_IMAGE_BYTES) {
    return { ok: false, message: 'La imagen no puede superar los 4 MB' };
  }

  return { ok: true };
}

function uniqueId(value, fallback, used) {
  const base = slugify(value) || fallback;
  let id = String(value || '').trim().slice(0, 80) || base;
  let suffix = 2;

  while (used.has(id)) {
    id = `${base}-${suffix}`;
    suffix += 1;
  }

  used.add(id);
  return id;
}

function normalizeCustomizationGroups(value) {
  if (value === undefined) return undefined;

  if (!Array.isArray(value)) {
    throw new HttpError(422, 'Revisa la personalización del producto', {
      customizationGroups: 'La personalización debe ser una lista'
    });
  }

  const groups = [];
  const groupIds = new Set();

  for (const rawGroup of value.slice(0, 12)) {
    if (!rawGroup || typeof rawGroup !== 'object') continue;

    const name = String(rawGroup.name || '').trim().slice(0, 80);
    if (!name) continue;

    const optionIds = new Set();
    const options = [];

    for (const rawOption of Array.isArray(rawGroup.options) ? rawGroup.options : []) {
      if (!rawOption || typeof rawOption !== 'object') continue;

      const extraId =
        rawOption.extraId && mongoose.isValidObjectId(rawOption.extraId)
          ? String(rawOption.extraId)
          : null;

      if (rawOption.extraId && !extraId) {
        throw new HttpError(422, 'Revisa la personalización del producto', {
          customizationGroups: 'Uno de los extras de la biblioteca no es válido'
        });
      }

      const optionName = String(rawOption.name || '').trim().slice(0, 80);
      if (!optionName && !extraId) continue;

      const price = Number(rawOption.price);
      if (!Number.isFinite(price) || price < 0) {
        throw new HttpError(422, 'Revisa la personalización del producto', {
          customizationGroups: `El precio de "${optionName}" no es válido`
        });
      }

      const id = uniqueId(rawOption.id || extraId, 'opcion', optionIds);
      options.push({
        id,
        name: optionName || 'Extra',
        price: Math.round(price),
        available: rawOption.available !== false,
        ...(extraId ? { extraId } : {})
      });

      if (options.length >= 40) break;
    }

    if (options.length === 0) continue;

    const type = rawGroup.type === 'single' ? 'single' : 'multiple';
    let maxSelections = Math.max(0, Math.floor(Number(rawGroup.maxSelections) || 0));
    if (type === 'single') maxSelections = 1;
    if (maxSelections > 30) maxSelections = 30;

    groups.push({
      id: uniqueId(rawGroup.id, 'grupo', groupIds),
      name,
      type,
      required: Boolean(rawGroup.required),
      maxSelections,
      options
    });
  }

  return groups;
}

async function resolveCustomizationExtras(groups) {
  if (!Array.isArray(groups) || groups.length === 0) return groups;

  const ids = [
    ...new Set(
      groups
        .flatMap((group) => group.options || [])
        .map((option) => (option.extraId ? String(option.extraId) : ''))
        .filter(Boolean)
    )
  ];

  if (ids.length === 0) return groups;

  const extras = await Extra.find({ _id: { $in: ids } }).lean();
  const extrasById = new Map(extras.map((extra) => [String(extra._id), extra]));

  for (const group of groups) {
    for (const option of group.options || []) {
      if (!option.extraId) continue;

      const extra = extrasById.get(String(option.extraId));

      if (!extra) {
        throw new HttpError(422, 'El extra seleccionado ya no existe en la biblioteca');
      }

      // El nombre y el precio siempre se toman de la biblioteca central.
      option.name = extra.name;
      option.price = Math.max(0, Math.round(Number(extra.price) || 0));
    }
  }

  return groups;
}

function normalizeAttributeList(value, allowed, label) {
  if (value === undefined) return undefined;

  if (!Array.isArray(value)) {
    throw new HttpError(422, 'Revisa los campos marcados', {
      [label]: 'Debe ser una lista'
    });
  }

  return [...new Set(value.map((item) => String(item).trim()).filter((item) => allowed.includes(item)))].slice(
    0,
    allowed.length
  );
}

function parseProduct(body, { partial = false } = {}) {
  const errors = {};
  const data = {};

  if (!partial || Object.hasOwn(body, 'name')) {
    const name = typeof body.name === 'string' ? body.name.trim() : '';

    if (!name) {
      errors.name = 'El nombre es obligatorio';
    } else if (name.length < 2) {
      errors.name = 'El nombre debe tener al menos 2 caracteres';
    } else if (name.length > 120) {
      errors.name = 'El nombre no puede superar los 120 caracteres';
    } else {
      data.name = name;
    }
  }

  if (!partial || Object.hasOwn(body, 'category')) {
    const category = typeof body.category === 'string' ? body.category.trim() : '';

    if (!CATEGORIES.includes(category)) {
      errors.category = 'Selecciona una categoría válida';
    } else {
      data.category = category;
    }
  }

  if (!partial || Object.hasOwn(body, 'description')) {
    const description =
      typeof body.description === 'string' ? body.description.trim() : '';

    if (!description) {
      errors.description = 'La descripción es obligatoria';
    } else if (description.length > 2000) {
      errors.description = 'La descripción no puede superar los 2000 caracteres';
    } else {
      data.description = description;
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

  if (!partial || Object.hasOwn(body, 'oldPrice')) {
    if (body.oldPrice === null || body.oldPrice === '' || body.oldPrice === undefined) {
      data.oldPrice = null;
    } else {
      const oldPrice = Number(body.oldPrice);

      if (!Number.isFinite(oldPrice) || oldPrice < 0) {
        errors.oldPrice = 'El precio anterior debe ser un número mayor o igual a 0';
      } else {
        data.oldPrice = Math.round(oldPrice) || null;
      }
    }
  }

  if (!partial || Object.hasOwn(body, 'image')) {
    const image = typeof body.image === 'string' ? body.image.trim() : '';

    if (!image) {
      if (!partial) {
        errors.image = 'La imagen es obligatoria';
      }
    } else {
      const result = validateImage(image);

      if (!result.ok) {
        errors.image = result.message;
      } else {
        data.image = image;
      }
    }
  }

  if (!partial || Object.hasOwn(body, 'emoji')) {
    const emoji = typeof body.emoji === 'string' ? body.emoji.trim() : '';

    if (emoji.length > 8) {
      errors.emoji = 'El emoji no puede superar los 8 caracteres';
    } else {
      data.emoji = emoji || '??';
    }
  }

  if (!partial || Object.hasOwn(body, 'promoTag')) {
    const promoTag = typeof body.promoTag === 'string' ? body.promoTag.trim() : '';

    if (promoTag.length > 40) {
      errors.promoTag = 'La etiqueta no puede superar los 40 caracteres';
    } else {
      data.promoTag = promoTag;
    }
  }

  if (!partial || Object.hasOwn(body, 'featured')) {
    data.featured = Boolean(body.featured);
  }

  if (!partial || Object.hasOwn(body, 'offer')) {
    data.offer = Boolean(body.offer);
  }

  if (!partial || Object.hasOwn(body, 'customizationGroups')) {
    data.customizationGroups = normalizeCustomizationGroups(body.customizationGroups) || [];
  }

  if (!partial || Object.hasOwn(body, 'allergens')) {
    data.allergens = normalizeAttributeList(body.allergens, ALLERGENS, 'allergens') || [];
  }

  if (!partial || Object.hasOwn(body, 'dietary')) {
    data.dietary = normalizeAttributeList(body.dietary, DIETARY, 'dietary') || [];
  }

  if (!partial || Object.hasOwn(body, 'rating')) {
    const rating = body.rating === undefined ? 5 : Number(body.rating);

    if (!Number.isFinite(rating) || rating < 0 || rating > 5) {
      errors.rating = 'La calificación debe estar entre 0 y 5';
    } else {
      data.rating = Math.round(rating * 10) / 10;
    }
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
    throw new HttpError(404, 'Producto no encontrado');
  }

  return id;
}

function slugify(value) {
  return String(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

async function buildUniqueSlug(name, excludeId) {
  const base = slugify(name) || 'producto';
  let slug = base;
  let suffix = 1;

  while (
    await Product.exists({
      slug,
      ...(excludeId ? { _id: { $ne: excludeId } } : {}),
    })
  ) {
    suffix += 1;
    slug = `${base}-${suffix}`;
  }

  return slug;
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { category, search, featured, offer } = req.query;
    const filter = {};
    const cacheable =
      (!category || category === 'todos') && !search && featured !== 'true' && offer !== 'true';
    const bypassCache = Boolean(req.query.refresh);

    if (category && category !== 'todos') filter.category = String(category);
    if (featured === 'true') filter.featured = true;
    if (offer === 'true') filter.offer = true;

    if (search) {
      const safe = String(search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const rx = new RegExp(safe, 'i');
      filter.$or = [{ name: rx }, { description: rx }];
    }

    res.set(
      'Cache-Control',
      bypassCache ? 'no-store' : 'public, max-age=30, stale-while-revalidate=120'
    );

    if (cacheable && !bypassCache) {
      const cached = readMenuCache();

      if (cached) {
        res.set('X-Menu-Cache', 'HIT');
        return res.json(cached);
      }
    }

    const items = await Product.find(filter).sort({ featured: -1, createdAt: 1 }).lean();
    const hydrated = await hydrateProductsCustomizations(items);
    const payload = {
      count: hydrated.length,
      items: hydrated
    };

    if (cacheable && !bypassCache) {
      writeMenuCache(payload);
      res.set('X-Menu-Cache', 'MISS');
    }

    res.json(payload);
  })
);

router.get(
  '/:slug',
  asyncHandler(async (req, res) => {
    const item = await Product.findOne({ slug: req.params.slug }).lean();

    if (!item) {
      throw new HttpError(404, 'Producto no encontrado');
    }

    res.json(await hydrateProductCustomizations(item));
  })
);

router.post(
  '/',
  authenticate,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const data = parseProduct(req.body);

    if (!data.customizationGroups?.length) {
      data.customizationGroups = defaultCustomizationGroups(data.category);
      data.customizationGroups = await linkCustomizationExtras(data.customizationGroups);
    }

    data.customizationGroups = await resolveCustomizationExtras(data.customizationGroups);

    const slug = await buildUniqueSlug(data.name);
    const product = await Product.create({ ...data, slug });
    const hydrated = await hydrateProductCustomizations(product);
    invalidateMenuCache();

    res.status(201).json({
      product: hydrated,
      message: 'Producto creado correctamente',
    });
  })
);

router.put(
  '/:id',
  authenticate,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const id = parseId(req.params.id);
    const existing = await Product.findById(id);

    if (!existing) {
      throw new HttpError(404, 'Producto no encontrado');
    }

    const data = parseProduct(req.body, { partial: true });

    if (data.customizationGroups !== undefined) {
      data.customizationGroups = await resolveCustomizationExtras(data.customizationGroups);
    }

    const slug =
      data.name && data.name !== existing.name
        ? await buildUniqueSlug(data.name, id)
        : null;
    const product = await Product.findByIdAndUpdate(
      id,
      { ...data, ...(slug ? { slug } : {}) },
      { new: true, runValidators: true }
    );
    const hydrated = await hydrateProductCustomizations(product);
    invalidateMenuCache();

    res.json({
      product: hydrated,
      message: 'Producto actualizado correctamente',
    });
  })
);

router.delete(
  '/:id',
  authenticate,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const id = parseId(req.params.id);
    const product = await Product.findByIdAndDelete(id);

    if (!product) {
      throw new HttpError(404, 'Producto no encontrado');
    }

    invalidateMenuCache();
    res.json({ message: 'Producto eliminado correctamente' });
  })
);

export default router;
