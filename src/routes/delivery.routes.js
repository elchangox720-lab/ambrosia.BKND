import { Router } from 'express';
import mongoose from 'mongoose';
import DeliveryZone from '../models/DeliveryZone.js';
import Order from '../models/Order.js';
import RestaurantSettings from '../models/RestaurantSettings.js';
import { authenticate, requireAdmin } from '../middleware/auth.js';
import {
  getActiveZones,
  getOtherCoverage,
  getServiceStatus,
  getSettings,
  normalizeZoneName
} from '../services/delivery.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { HttpError } from '../utils/httpError.js';

const router = Router();
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function parseMoney(value, field, errors, { min = 0, max = 500000 } = {}) {
  const number = Number(value);

  if (!Number.isFinite(number) || number < min || number > max) {
    errors[field] = `Debe ser un número entre ${min} y ${max}`;
    return undefined;
  }

  return Math.round(number);
}

function parseSchedule(value, errors) {
  if (!Array.isArray(value)) {
    errors.schedule = 'El horario debe ser una lista de días';
    return undefined;
  }

  const days = [];

  for (let day = 0; day <= 6; day += 1) {
    const entry = value.find((item) => Number(item?.day) === day);
    const ranges = [];

    for (const rawRange of Array.isArray(entry?.ranges) ? entry.ranges.slice(0, 4) : []) {
      const open = String(rawRange?.open || '').trim();
      const close = String(rawRange?.close || '').trim();

      if (!TIME_PATTERN.test(open) || !TIME_PATTERN.test(close)) {
        errors.schedule = 'Usa horas en formato HH:MM';
        continue;
      }

      if (close <= open) {
        errors.schedule = 'La hora de cierre debe ser mayor que la de apertura';
        continue;
      }

      ranges.push({ open, close });
    }

    days.push({ day, ranges });
  }

  return days;
}

function parseSettings(body, { partial = false } = {}) {
  const data = {};
  const errors = {};

  if (!partial || Object.hasOwn(body, 'minOrderDelivery')) {
    data.minOrderDelivery = parseMoney(body.minOrderDelivery, 'minOrderDelivery', errors, {
      max: 1000000
    });
  }

  if (!partial || Object.hasOwn(body, 'minOrderPickup')) {
    data.minOrderPickup = parseMoney(body.minOrderPickup, 'minOrderPickup', errors, {
      max: 1000000
    });
  }

  if (!partial || Object.hasOwn(body, 'freeDeliveryFrom')) {
    data.freeDeliveryFrom = parseMoney(body.freeDeliveryFrom, 'freeDeliveryFrom', errors, {
      max: 1000000
    });
  }

  if (!partial || Object.hasOwn(body, 'prepMinMinutes')) {
    data.prepMinMinutes = parseMoney(body.prepMinMinutes, 'prepMinMinutes', errors, {
      max: 240
    });
  }

  if (!partial || Object.hasOwn(body, 'prepMaxMinutes')) {
    data.prepMaxMinutes = parseMoney(body.prepMaxMinutes, 'prepMaxMinutes', errors, {
      max: 300
    });
  }

  if (!partial || Object.hasOwn(body, 'extraDelayMinutes')) {
    data.extraDelayMinutes = parseMoney(body.extraDelayMinutes, 'extraDelayMinutes', errors, {
      max: 240
    });
  }

  if (!partial || Object.hasOwn(body, 'ordersPaused')) {
    data.ordersPaused = Boolean(body.ordersPaused);
  }

  if (!partial || Object.hasOwn(body, 'pauseMessage')) {
    data.pauseMessage = String(body.pauseMessage || '').trim().slice(0, 240);
  }

  if (!partial || Object.hasOwn(body, 'allowScheduledOrders')) {
    data.allowScheduledOrders = Boolean(body.allowScheduledOrders);
  }

  if (!partial || Object.hasOwn(body, 'deliveryMode')) {
    data.deliveryMode = body.deliveryMode === 'distance' ? 'distance' : 'barrio';
  }

  if (!partial || Object.hasOwn(body, 'timezone')) {
    const timezone = String(body.timezone || 'America/Bogota').trim();

    try {
      new Intl.DateTimeFormat('en', { timeZone: timezone }).format(new Date());
      data.timezone = timezone;
    } catch {
      errors.timezone = 'La zona horaria no es válida';
    }
  }

  if (!partial || Object.hasOwn(body, 'schedule')) {
    data.schedule = parseSchedule(body.schedule, errors);
  }

  if (!partial || Object.hasOwn(body, 'closedDates')) {
    const list = Array.isArray(body.closedDates) ? body.closedDates : [];

    data.closedDates = [
      ...new Set(
        list
          .map((item) => String(item || '').trim())
          .filter((item) => DATE_PATTERN.test(item) && !Number.isNaN(new Date(`${item}T12:00:00Z`).getTime()))
      )
    ].slice(0, 60);
  }

  if (
    data.prepMinMinutes !== undefined &&
    data.prepMaxMinutes !== undefined &&
    data.prepMaxMinutes < data.prepMinMinutes
  ) {
    errors.prepMaxMinutes = 'El tiempo máximo debe ser mayor o igual al mínimo';
  }

  if (Object.keys(errors).length > 0) {
    throw new HttpError(422, 'Revisa la configuración de entrega', errors);
  }

  return data;
}

function parseZone(body, { partial = false } = {}) {
  const data = {};
  const errors = {};

  if (!partial || Object.hasOwn(body, 'name')) {
    const name = String(body.name || '').trim().slice(0, 60);

    if (name.length < 2) {
      errors.name = 'El barrio debe tener al menos 2 caracteres';
    } else {
      data.name = name;
      data.normalizedName = normalizeZoneName(name);
    }
  }

  if (!partial || Object.hasOwn(body, 'fee')) {
    data.fee = parseMoney(body.fee, 'fee', errors, { max: 50000 });
  }

  if (!partial || Object.hasOwn(body, 'minMinutes')) {
    data.minMinutes = parseMoney(body.minMinutes, 'minMinutes', errors, { max: 180 });
  }

  if (!partial || Object.hasOwn(body, 'maxMinutes')) {
    data.maxMinutes = parseMoney(body.maxMinutes, 'maxMinutes', errors, { max: 240 });
  }

  if (!partial || Object.hasOwn(body, 'active')) {
    data.active = body.active !== false;
  }

  if (!partial || Object.hasOwn(body, 'sortOrder')) {
    data.sortOrder = parseMoney(body.sortOrder, 'sortOrder', errors, { max: 10000 });
  }

  if (
    data.minMinutes !== undefined &&
    data.maxMinutes !== undefined &&
    data.maxMinutes < data.minMinutes
  ) {
    errors.maxMinutes = 'El tiempo máximo debe ser mayor o igual al mínimo';
  }

  if (Object.keys(errors).length > 0) {
    throw new HttpError(422, 'Revisa los datos del barrio', errors);
  }

  return data;
}

function publicSettings(settings) {
  return {
    deliveryMode: settings.deliveryMode,
    minOrderDelivery: settings.minOrderDelivery,
    minOrderPickup: settings.minOrderPickup,
    freeDeliveryFrom: settings.freeDeliveryFrom,
    prepMinMinutes: settings.prepMinMinutes,
    prepMaxMinutes: settings.prepMaxMinutes,
    extraDelayMinutes: settings.extraDelayMinutes,
    ordersPaused: settings.ordersPaused,
    pauseMessage: settings.pauseMessage,
    timezone: settings.timezone,
    allowScheduledOrders: settings.allowScheduledOrders,
    schedule: settings.schedule,
    distance: settings.distance
  };
}

function restaurantSnapshot() {
  return {
    name: process.env.BUSINESS_NAME || 'Ambrosia Club Coffee',
    address: process.env.BUSINESS_ADDRESS || 'Manzana D Casa 28, Pasto, Nariño, Colombia',
    phone: process.env.BUSINESS_PHONE || '+57 322 232 6038',
    whatsapp: String(process.env.WHATSAPP_NUMBER || '573222326038').replace(/\D/g, '')
  };
}

router.get(
  '/config',
  asyncHandler(async (_req, res) => {
    const settings = await getSettings();
    const zones = await getActiveZones();

    res.json({
      settings: publicSettings(settings),
      zones: zones.map((zone) => ({
        id: String(zone._id),
        name: zone.name,
        fee: zone.fee,
        minMinutes: zone.minMinutes,
        maxMinutes: zone.maxMinutes
      })),
      otherZone: getOtherCoverage(zones),
      service: getServiceStatus(settings),
      restaurant: restaurantSnapshot()
    });
  })
);

router.get(
  '/admin',
  authenticate,
  requireAdmin,
  asyncHandler(async (_req, res) => {
    const settings = await getSettings();
    const zones = await DeliveryZone.find().sort({ sortOrder: 1, name: 1 }).lean();

    res.json({
      settings,
      zones,
      service: getServiceStatus(settings)
    });
  })
);

router.put(
  '/admin/settings',
  authenticate,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const data = parseSettings(req.body, { partial: true });

    if (Object.keys(data).length === 0) {
      throw new HttpError(400, 'No hay cambios para guardar');
    }

    const settings = await RestaurantSettings.findOneAndUpdate(
      { key: 'main' },
      { $set: data },
      { new: true, runValidators: true }
    ).lean();

    res.json({
      settings,
      service: getServiceStatus(settings),
      message: 'Configuración de entrega guardada'
    });
  })
);

router.post(
  '/admin/pause',
  authenticate,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const ordersPaused = Boolean(req.body?.ordersPaused);
    const pauseMessage = String(req.body?.pauseMessage || '').trim().slice(0, 240);
    const settings = await RestaurantSettings.findOneAndUpdate(
      { key: 'main' },
      { $set: { ordersPaused, pauseMessage } },
      { new: true, runValidators: true }
    ).lean();

    res.json({
      settings,
      service: getServiceStatus(settings),
      message: ordersPaused ? 'Pedidos pausados' : 'Pedidos reactivados'
    });
  })
);

router.post(
  '/admin/delay',
  authenticate,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const minutes = Math.max(0, Math.min(120, Number(req.body?.minutes) || 10));
    const settings = await getSettings();
    const extraDelayMinutes = Math.min(
      240,
      Math.max(0, Number(settings.extraDelayMinutes) || 0) + minutes
    );
    const updated = await RestaurantSettings.findOneAndUpdate(
      { key: 'main' },
      { $set: { extraDelayMinutes } },
      { new: true, runValidators: true }
    ).lean();

    res.json({
      settings: updated,
      service: getServiceStatus(updated),
      message: `Tiempo estimado aumentado en ${minutes} minutos`
    });
  })
);

router.get(
  '/admin/zones',
  authenticate,
  requireAdmin,
  asyncHandler(async (_req, res) => {
    const zones = await DeliveryZone.find().sort({ sortOrder: 1, name: 1 }).lean();
    res.json({ zones });
  })
);

router.post(
  '/admin/zones',
  authenticate,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const data = parseZone(req.body);
    const existing = await DeliveryZone.findOne({ normalizedName: data.normalizedName });

    if (existing) {
      throw new HttpError(409, 'Ya existe un barrio con ese nombre');
    }

    const zone = await DeliveryZone.create(data);
    res.status(201).json({ zone, message: 'Barrio creado correctamente' });
  })
);

router.put(
  '/admin/zones/:id',
  authenticate,
  requireAdmin,
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw new HttpError(404, 'Barrio no encontrado');
    }

    const data = parseZone(req.body, { partial: true });

    if (Object.keys(data).length === 0) {
      throw new HttpError(400, 'No hay cambios para guardar');
    }

    if (data.normalizedName) {
      const duplicate = await DeliveryZone.findOne({
        normalizedName: data.normalizedName,
        _id: { $ne: req.params.id }
      });

      if (duplicate) {
        throw new HttpError(409, 'Ya existe un barrio con ese nombre');
      }
    }

    const zone = await DeliveryZone.findByIdAndUpdate(req.params.id, data, {
      new: true,
      runValidators: true
    });

    if (!zone) {
      throw new HttpError(404, 'Barrio no encontrado');
    }

    res.json({ zone, message: 'Barrio actualizado correctamente' });
  })
);

router.delete(
  '/admin/zones/:id',
  authenticate,
  requireAdmin,
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw new HttpError(404, 'Barrio no encontrado');
    }

    const zone = await DeliveryZone.findByIdAndUpdate(
      req.params.id,
      { active: false },
      { new: true }
    );

    if (!zone) {
      throw new HttpError(404, 'Barrio no encontrado');
    }

    res.json({ zone, message: 'Barrio desactivado correctamente' });
  })
);

router.get(
  '/admin/orders',
  authenticate,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const filter = {};
    const deliveryType = String(req.query.deliveryType || '').trim();

    if (['domicilio', 'recoger'].includes(deliveryType)) {
      filter.deliveryType = deliveryType;
    }

    const search = String(req.query.q || '').trim().slice(0, 80);

    if (search) {
      const safe = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const rx = new RegExp(safe, 'i');
      filter.$or = [
        { receiptNumber: rx },
        { pickupCode: rx },
        { qrUrl: rx },
        { customerName: rx },
        { phone: rx },
        { address: rx },
        { neighborhood: rx }
      ];
    }

    const orders = await Order.find(filter)
      .sort({ createdAt: -1 })
      .limit(80)
      .select(
        'receiptNumber pickupCode customerName phone deliveryType neighborhood address references status estimatedMin estimatedMax scheduledFor subtotal deliveryFee total createdAt'
      )
      .lean();

    res.json({ count: orders.length, orders });
  })
);

export default router;
