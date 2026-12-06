function option(id, name, price = 0) {
  return { id, name, price, available: true };
}

const ingredientsGroup = {
  id: 'auto-ingredientes',
  name: 'Ingredientes',
  type: 'multiple',
  required: false,
  maxSelections: 0,
  options: [
    option('sin-cebolla', 'Sin cebolla'),
    option('sin-tomate', 'Sin tomate'),
    option('sin-lechuga', 'Sin lechuga'),
    option('sin-queso', 'Sin queso'),
    option('sin-salsas', 'Sin salsas')
  ]
};

const burgerExtras = {
  id: 'auto-adicionales',
  name: 'Adicionales',
  type: 'multiple',
  required: false,
  maxSelections: 5,
  options: [
    option('queso-extra', 'Queso extra', 2000),
    option('tocineta', 'Tocineta', 3000),
    option('carne-extra', 'Carne extra', 5000),
    option('huevo', 'Huevo', 2000)
  ]
};

const hotdogExtras = {
  id: 'auto-adicionales',
  name: 'Adicionales',
  type: 'multiple',
  required: false,
  maxSelections: 5,
  options: [
    option('queso-extra', 'Queso extra', 2000),
    option('tocineta', 'Tocineta', 3000),
    option('salchicha-extra', 'Salchicha extra', 4000)
  ]
};

const friesExtras = {
  id: 'auto-adicionales',
  name: 'Adicionales',
  type: 'multiple',
  required: false,
  maxSelections: 5,
  options: [
    option('queso-extra', 'Queso extra', 2000),
    option('tocineta', 'Tocineta', 3000),
    option('salchicha-extra', 'Salchicha extra', 3000),
    option('papas-extra', 'Porción extra de papas', 3000)
  ]
};

const wingExtras = {
  id: 'auto-adicionales',
  name: 'Adicionales',
  type: 'multiple',
  required: false,
  maxSelections: 4,
  options: [
    option('salsa-extra', 'Salsa extra', 1500),
    option('alitas-extra', 'Alitas extra (3 unidades)', 6000)
  ]
};

const sauceGroup = {
  id: 'auto-salsas',
  name: 'Salsas',
  type: 'multiple',
  required: false,
  maxSelections: 3,
  options: [
    option('salsa-casa', 'Salsa de la casa'),
    option('bbq', 'BBQ'),
    option('mayo-ajo', 'Mayonesa de ajo'),
    option('sin-salsa', 'Sin salsa')
  ]
};

const comboDrink = {
  id: 'auto-bebida',
  name: 'Bebida del combo',
  type: 'single',
  required: true,
  maxSelections: 1,
  options: [
    option('coca-cola', 'Coca-Cola'),
    option('colombiana', 'Colombiana'),
    option('agua', 'Agua'),
    option('limonada', 'Limonada', 1000)
  ]
};

const drinkPreference = {
  id: 'auto-preferencia',
  name: 'Preferencia',
  type: 'single',
  required: true,
  maxSelections: 1,
  options: [option('con-hielo', 'Con hielo'), option('sin-hielo', 'Sin hielo')]
};

const DEFAULTS = {
  hamburguesas: [ingredientsGroup, burgerExtras, sauceGroup],
  perros: [ingredientsGroup, hotdogExtras, sauceGroup],
  salchipapas: [ingredientsGroup, friesExtras, sauceGroup],
  papas: [ingredientsGroup, friesExtras, sauceGroup],
  alitas: [ingredientsGroup, wingExtras, sauceGroup],
  combos: [comboDrink, ingredientsGroup, burgerExtras],
  bebidas: [drinkPreference]
};

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

export function defaultCustomizationGroups(category) {
  return clone(DEFAULTS[category] || []);
}

export function hasConfiguredCustomizations(product) {
  return Array.isArray(product?.customizationGroups) && product.customizationGroups.length > 0;
}

export function withDefaultCustomizations(product) {
  if (!product) return product;
  if (Object.hasOwn(product, 'customizationGroups')) return product;

  return {
    ...product,
    customizationGroups: defaultCustomizationGroups(product.category)
  };
}
