import Extra from '../models/Extra.js';
import { withDefaultCustomizations } from '../data/defaultCustomizations.js';
import { HttpError } from '../utils/httpError.js';

function toPlain(value) {
  return value?.toObject ? value.toObject() : value;
}

function collectExtraIds(product) {
  const ids = new Set();

  for (const group of product.customizationGroups || []) {
    for (const option of group.options || []) {
      if (option.extraId) ids.add(String(option.extraId));
    }
  }

  return [...ids];
}

async function extrasById(ids) {
  if (ids.length === 0) return new Map();

  const items = await Extra.find({ _id: { $in: ids } }).lean();
  return new Map(items.map((item) => [String(item._id), item]));
}

function normalizeName(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

// Convierte las opciones predeterminadas de extras/salsas en referencias
// a la biblioteca central para que un cambio de precio se refleje en todos.
export async function linkCustomizationExtras(groups) {
  if (!Array.isArray(groups) || groups.length === 0) return groups;

  const extras = await Extra.find().lean();
  const byName = new Map(
    extras.map((extra) => [
      normalizeName(extra.name === 'Queso' ? 'Queso extra' : extra.name),
      extra
    ])
  );

  for (const group of groups) {
    if (!['extras', 'salsas'].includes(group.id)) continue;

    for (const option of group.options || []) {
      if (option.extraId) continue;

      const extra = byName.get(normalizeName(option.name === 'Queso' ? 'Queso extra' : option.name));

      if (!extra) continue;

      option.extraId = String(extra._id);
      option.name = extra.name;
      option.price = Math.max(0, Math.round(Number(extra.price) || 0));
    }
  }

  return groups;
}

// Hidrata cada opción con el nombre, precio y disponibilidad actuales de la biblioteca.
// Así un extra se crea una sola vez y se reutiliza en todos los productos que lo referencian.
export async function hydrateProductCustomizations(value) {
  const product = withDefaultCustomizations(toPlain(value));

  if (!product) return product;

  const extras = await extrasById(collectExtraIds(product));

  product.customizationGroups = (product.customizationGroups || []).map((group) => ({
    ...group,
    options: (group.options || []).map((option) => {
      if (!option.extraId) return option;

      const extra = extras.get(String(option.extraId));

      if (!extra) {
        return {
          ...option,
          available: false,
          extraActive: false,
          extraSoldOut: true
        };
      }

      return {
        ...option,
        name: extra.name,
        price: Math.max(0, Math.round(Number(extra.price) || 0)),
        // "available" es la disponibilidad propia del producto.
        // La disponibilidad global se controla con extraActive y extraSoldOut.
        available: option.available !== false,
        extraActive: extra.active !== false,
        extraSoldOut: extra.soldOut === true
      };
    })
  }));

  return product;
}

export async function hydrateProductsCustomizations(products) {
  return Promise.all(products.map((product) => hydrateProductCustomizations(product)));
}

// Valida la selección contra la lista cerrada del producto y devuelve solo
// las opciones permitidas, con el precio vigente en el servidor.
export function validateItemCustomizations(product, rawCustomizations) {
  const customizations = Array.isArray(rawCustomizations) ? rawCustomizations : [];

  if (customizations.length > 30) {
    throw new HttpError(400, 'El producto tiene demasiadas modificaciones');
  }

  const groups = new Map((product.customizationGroups || []).map((group) => [group.id, group]));
  const selectedByGroup = new Map();
  const normalized = [];
  const selectedOptions = new Set();

  for (const raw of customizations) {
    const groupId = String(raw?.groupId || '');
    const optionId = String(raw?.optionId || '');
    const group = groups.get(groupId);

    if (!group) {
      throw new HttpError(400, `El producto ${product.name} no permite esa modificación`);
    }

    const option = (group.options || []).find((item) => item.id === optionId);

    if (
      !option ||
      option.available === false ||
      option.extraActive === false ||
      option.extraSoldOut === true
    ) {
      throw new HttpError(400, `La opción seleccionada para ${product.name} no está disponible`);
    }

    const key = `${groupId}:${optionId}`;
    if (selectedOptions.has(key)) {
      throw new HttpError(400, `La opción ${option.name} está repetida`);
    }

    selectedOptions.add(key);

    if (!selectedByGroup.has(groupId)) {
      selectedByGroup.set(groupId, []);
    }

    selectedByGroup.get(groupId).push(option);

    normalized.push({
      groupId: group.id,
      groupName: group.name,
      optionId: option.id,
      name: option.name,
      price: Math.max(0, Math.round(Number(option.price) || 0))
    });
  }

  for (const group of groups.values()) {
    const selected = selectedByGroup.get(group.id) || [];

    if (group.required && selected.length === 0) {
      throw new HttpError(400, `Selecciona una opción en ${group.name} para ${product.name}`);
    }

    if (group.type === 'single' && selected.length > 1) {
      throw new HttpError(400, `Solo puedes elegir una opción en ${group.name}`);
    }

    if (group.maxSelections > 0 && selected.length > group.maxSelections) {
      throw new HttpError(
        400,
        `Puedes elegir hasta ${group.maxSelections} opciones en ${group.name}`
      );
    }
  }

  return normalized;
}
