import mongoose from 'mongoose';
import DeliveryZone from '../models/DeliveryZone.js';
import RestaurantSettings from '../models/RestaurantSettings.js';
import { defaultDeliverySettings } from '../data/defaultDelivery.js';
import { HttpError } from '../utils/httpError.js';

const WEEKDAY_INDEX = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6
};

const DAY_NAMES = [
  'domingo',
  'lunes',
  'martes',
  'miércoles',
  'jueves',
  'viernes',
  'sábado'
];

export function normalizeZoneName(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function sanitizeText(value, maxLength = 200) {
  return String(value ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

export function normalizePhone(value) {
  const digits = String(value || '').replace(/\D/g, '');
  const local =
    digits.startsWith('57') && digits.length === 12 ? digits.slice(2) : digits;

  if (!/^3\d{9}$/.test(local)) {
    return { ok: false, local: '', display: '' };
  }

  return {
    ok: true,
    local,
    display: `+57 ${local.slice(0, 3)} ${local.slice(3, 6)} ${local.slice(6)}`
  };
}

export function formatCOP(value) {
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0
  }).format(Number(value) || 0);
}

export async function getSettings() {
  const settings = await RestaurantSettings.findOneAndUpdate(
    { key: 'main' },
    { $setOnInsert: defaultDeliverySettings },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  ).lean();

  return settings;
}

export async function getActiveZones() {
  return DeliveryZone.find({ active: true }).sort({ sortOrder: 1, name: 1 }).lean();
}

export function getOtherCoverage(zones = []) {
  const list = Array.isArray(zones) ? zones : [];
  const maxFee = list.reduce(
    (max, zone) => Math.max(max, Number(zone?.fee) || 0),
    0
  );
  const minMinutes = list.reduce(
    (max, zone) => Math.max(max, Number(zone?.minMinutes) || 0),
    0
  );
  const maxMinutes = list.reduce(
    (max, zone) => Math.max(max, Number(zone?.maxMinutes) || 0),
    0
  );

  return {
    id: 'other',
    name: 'Otro barrio',
    fee: maxFee || 5000,
    minMinutes: minMinutes || 15,
    maxMinutes: Math.max(maxMinutes || 30, minMinutes || 15)
  };
}

function zonedParts(date, timeZone) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    weekday: 'short',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  });
  const parts = Object.fromEntries(
    formatter
      .formatToParts(date)
      .filter((part) => part.type !== 'literal')
      .map((part) => [part.type, part.value])
  );

  return {
    day: WEEKDAY_INDEX[parts.weekday] ?? 0,
    year: Number(parts.year),
    month: Number(parts.month),
    dayOfMonth: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    dateKey: `${parts.year}-${parts.month}-${parts.day}`,
    minutes: Number(parts.hour) * 60 + Number(parts.minute)
  };
}

function toMinutes(value) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(value || ''));
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

function formatClock(value) {
  const minutes = toMinutes(value);
  if (minutes === null) return value;

  const hour24 = Math.floor(minutes / 60);
  const minute = String(minutes % 60).padStart(2, '0');
  const suffix = hour24 >= 12 ? 'p. m.' : 'a. m.';
  const hour12 = hour24 % 12 || 12;
  return `${hour12}:${minute} ${suffix}`;
}

function dateKeyFor(parts) {
  return parts.dateKey;
}

function rangesForDay(settings, day) {
  const entry = (settings.schedule || []).find((item) => Number(item.day) === day);
  if (!entry) return [];

  return (entry.ranges || [])
    .map((range) => ({ open: range.open, close: range.close }))
    .filter((range) => {
      const open = toMinutes(range.open);
      const close = toMinutes(range.close);
      return open !== null && close !== null && close > open;
    });
}

function isClosedDate(settings, dateKey) {
  return (settings.closedDates || []).includes(dateKey);
}

function isOpenNow(settings, parts) {
  if (isClosedDate(settings, dateKeyFor(parts))) return false;

  return rangesForDay(settings, parts.day).some((range) => {
    const open = toMinutes(range.open);
    const close = toMinutes(range.close);
    return parts.minutes >= open && parts.minutes < close;
  });
}

function nextOpening(settings, fromParts) {
  for (let offset = 0; offset < 14; offset += 1) {
    const day = (fromParts.day + offset) % 7;
    const ranges = rangesForDay(settings, day);

    for (const range of ranges) {
      const open = toMinutes(range.open);
      const close = toMinutes(range.close);

      if (offset === 0 && fromParts.minutes >= close) continue;
      if (offset === 0 && fromParts.minutes >= open && fromParts.minutes < close) {
        return { day, time: range.open, today: true, offset };
      }
      if (offset === 0 && fromParts.minutes < open) {
        return { day, time: range.open, today: true, offset };
      }
      if (offset > 0) {
        return { day, time: range.open, today: false, offset };
      }
    }
  }

  return null;
}

function openingMessage(next) {
  if (!next) return 'Estamos cerrados por ahora.';

  const dayLabel = next.today
    ? 'hoy'
    : next.offset === 1
      ? 'mañana'
      : `el ${DAY_NAMES[next.day]}`;

  return `Estamos cerrados, abrimos ${dayLabel} a las ${formatClock(next.time)}.`;
}

export function getServiceStatus(settings, now = new Date()) {
  const parts = zonedParts(now, settings.timezone || 'America/Bogota');

  if (settings.ordersPaused) {
    return {
      isOpen: false,
      reason: 'paused',
      message: settings.pauseMessage || 'Pedidos pausados temporalmente. Intenta de nuevo en unos minutos.',
      localDate: parts.dateKey,
      localTime: `${String(parts.hour).padStart(2, '0')}:${String(parts.minute).padStart(2, '0')}`,
      nextOpening: null
    };
  }

  if (isClosedDate(settings, dateKeyFor(parts))) {
    return {
      isOpen: false,
      reason: 'holiday',
      message: 'Hoy no recibimos pedidos por festivo o fecha especial.',
      localDate: parts.dateKey,
      localTime: `${String(parts.hour).padStart(2, '0')}:${String(parts.minute).padStart(2, '0')}`,
      nextOpening: null
    };
  }

  if (isOpenNow(settings, parts)) {
    return {
      isOpen: true,
      reason: 'open',
      message: 'Estamos recibiendo pedidos.',
      localDate: parts.dateKey,
      localTime: `${String(parts.hour).padStart(2, '0')}:${String(parts.minute).padStart(2, '0')}`,
      nextOpening: null
    };
  }

  const next = nextOpening(settings, parts);

  return {
    isOpen: false,
    reason: 'closed',
    message: openingMessage(next),
    localDate: parts.dateKey,
    localTime: `${String(parts.hour).padStart(2, '0')}:${String(parts.minute).padStart(2, '0')}`,
    nextOpening: next
  };
}

function parseScheduledDate(value, settings) {
  const raw = String(value || '').trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(raw);

  if (!match) {
    throw new HttpError(422, 'La fecha programada no es válida', {
      scheduledFor: 'Elige una fecha y hora válida'
    });
  }

  const [, year, month, day, hour, minute] = match.map(Number);
  const guess = new Date(Date.UTC(year, month - 1, day, hour, minute));
  const local = zonedParts(guess, settings.timezone || 'America/Bogota');
  const localAsUtc = Date.UTC(local.year, local.month - 1, local.dayOfMonth, local.hour, local.minute);
  const offset = localAsUtc - guess.getTime();
  const date = new Date(guess.getTime() - offset);

  if (Number.isNaN(date.getTime())) {
    throw new HttpError(422, 'La fecha programada no es válida', {
      scheduledFor: 'Elige una fecha y hora válida'
    });
  }

  return date;
}

function validateScheduledDate(settings, value, now) {
  if (!settings.allowScheduledOrders) {
    throw new HttpError(422, 'Los pedidos programados no están habilitados', {
      scheduledFor: 'Este restaurante no recibe pedidos programados'
    });
  }

  const date = parseScheduledDate(value, settings);
  const diff = date.getTime() - now.getTime();

  if (diff < 20 * 60 * 1000) {
    throw new HttpError(422, 'La hora programada debe ser al menos 20 minutos después', {
      scheduledFor: 'Elige una hora con al menos 20 minutos de anticipación'
    });
  }

  if (diff > 14 * 24 * 60 * 60 * 1000) {
    throw new HttpError(422, 'Solo puedes programar pedidos con 14 días de anticipación', {
      scheduledFor: 'Elige una fecha dentro de los próximos 14 días'
    });
  }

  const parts = zonedParts(date, settings.timezone || 'America/Bogota');

  if (isClosedDate(settings, dateKeyFor(parts))) {
    throw new HttpError(422, 'Ese día no recibimos pedidos', {
      scheduledFor: 'Elige otro día u otra hora'
    });
  }

  const inRange = rangesForDay(settings, parts.day).some((range) => {
    const open = toMinutes(range.open);
    const close = toMinutes(range.close);
    return parts.minutes >= open && parts.minutes < close;
  });

  if (!inRange) {
    throw new HttpError(422, 'Esa hora está fuera del horario de atención', {
      scheduledFor: 'Elige una hora dentro del horario de atención'
    });
  }

  return date;
}

function estimatedRange(settings, zone, deliveryType, scheduled) {
  const extra = Math.max(0, Number(settings.extraDelayMinutes) || 0);
  const prepMin = Math.max(0, Number(settings.prepMinMinutes) || 0);
  const prepMax = Math.max(prepMin, Number(settings.prepMaxMinutes) || prepMin);

  if (deliveryType === 'domicilio') {
    const zoneMin = Math.max(0, Number(zone?.minMinutes) || 0);
    const zoneMax = Math.max(zoneMin, Number(zone?.maxMinutes) || zoneMin);
    return {
      min: prepMin + extra + zoneMin,
      max: prepMax + extra + zoneMax
    };
  }

  return {
    min: prepMin + extra,
    max: prepMax + extra
  };
}

export async function buildDeliveryQuote({
  deliveryType,
  zoneId,
  neighborhood = '',
  subtotal,
  scheduledFor,
  now = new Date()
}) {
  const settings = await getSettings();
  const service = getServiceStatus(settings, now);

  if (settings.ordersPaused) {
    throw new HttpError(409, service.message, {
      code: 'paused',
      message: service.message
    });
  }

  let scheduledDate = null;

  if (scheduledFor) {
    scheduledDate = validateScheduledDate(settings, scheduledFor, now);
  } else if (!service.isOpen) {
    throw new HttpError(409, service.message, {
      code: service.reason,
      message: service.message,
      nextOpening: service.nextOpening
    });
  }

  const minimum =
    deliveryType === 'domicilio'
      ? Math.max(0, Number(settings.minOrderDelivery) || 0)
      : Math.max(0, Number(settings.minOrderPickup) || 0);

  if (subtotal < minimum) {
    const missing = minimum - subtotal;
    throw new HttpError(
      422,
      `El pedido mínimo ${deliveryType === 'domicilio' ? 'a domicilio' : 'para recoger'} es ${formatCOP(minimum)}. Te faltan ${formatCOP(missing)}.`,
      {
        code: 'minimum',
        minimum,
        missing,
        message: `Te faltan ${formatCOP(missing)} para el pedido mínimo.`
      }
    );
  }

  let zone = null;
  let requestedNeighborhood = '';

  if (deliveryType === 'domicilio') {
    requestedNeighborhood = sanitizeText(neighborhood, 60);

    if (zoneId && mongoose.isValidObjectId(zoneId)) {
      zone = await DeliveryZone.findOne({ _id: zoneId, active: true }).lean();
    }

    if (!zone) {
      if (requestedNeighborhood.length < 2) {
        throw new HttpError(422, 'Escribe tu barrio para continuar', {
          code: 'out_of_coverage',
          neighborhood: 'Escribe tu barrio para continuar'
        });
      }

      const activeZones = await DeliveryZone.find({ active: true })
        .select('fee minMinutes maxMinutes')
        .lean();
      const other = getOtherCoverage(activeZones);

      zone = {
        _id: null,
        name: requestedNeighborhood,
        fee: other.fee,
        minMinutes: other.minMinutes,
        maxMinutes: other.maxMinutes
      };
    }
  }

  const freeDeliveryFrom = Math.max(0, Number(settings.freeDeliveryFrom) || 0);
  const freeDeliveryApplied =
    deliveryType === 'domicilio' && freeDeliveryFrom > 0 && subtotal >= freeDeliveryFrom;
  const deliveryFee =
    deliveryType === 'domicilio' ? (freeDeliveryApplied ? 0 : Number(zone.fee) || 0) : 0;
  const estimate = estimatedRange(settings, zone, deliveryType, scheduledDate);

  return {
    deliveryType,
    zone: zone
      ? {
          id: zone._id ? String(zone._id) : null,
          name: zone.name,
          fee: Number(zone.fee) || 0,
          minMinutes: Number(zone.minMinutes) || 0,
          maxMinutes: Number(zone.maxMinutes) || 0
        }
      : null,
    neighborhood: zone?.name || '',
    minimum,
    freeDeliveryFrom,
    freeDeliveryApplied,
    deliveryFee,
    estimatedMin: estimate.min,
    estimatedMax: estimate.max,
    estimatedLabel: `${estimate.min}-${estimate.max} min`,
    scheduledFor: scheduledDate,
    service,
    settings
  };
}
