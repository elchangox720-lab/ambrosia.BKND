function option(id, name, price = 0) {
  return { id, name, price, available: true };
}

function group(id, name, options, { type = 'multiple', required = false, maxSelections = 0 } = {}) {
  return { id, name, type, required, maxSelections, options };
}

const burgerIngredients = group('ingredientes', 'Quitar ingredientes', [
  option('sin-carne', 'Sin carne'),
  option('sin-pan', 'Sin pan'),
  option('sin-lechuga', 'Sin lechuga'),
  option('sin-tomate', 'Sin tomate'),
  option('sin-cebolla', 'Sin cebolla'),
  option('sin-queso', 'Sin queso')
]);

const burgerExtras = group(
  'extras',
  'Agregar extras',
  [
    option('carne-adicional', 'Carne adicional', 5000),
    option('queso-extra', 'Queso extra', 2000),
    option('tocineta', 'Tocineta', 3000),
    option('huevo', 'Huevo', 2000),
    option('pina', 'Piña', 2000),
    option('cebolla-caramelizada', 'Cebolla caramelizada', 2000),
    option('pepinillos', 'Pepinillos', 1500)
  ],
  { maxSelections: 5 }
);

const burgerSauces = group(
  'salsas',
  'Salsas',
  [
    option('salsa-bbq', 'Salsa BBQ', 1000),
    option('salsa-ajo', 'Salsa de ajo', 1000),
    option('salsa-rosada', 'Salsa rosada', 1000),
    option('salsa-tartara', 'Salsa tártara', 1000),
    option('salsa-casa', 'Salsa de la casa', 1000)
  ],
  { maxSelections: 3 }
);

const salchipapaIngredients = group('ingredientes', 'Quitar ingredientes', [
  option('sin-papa', 'Sin papa'),
  option('sin-salchicha', 'Sin salchicha'),
  option('sin-salsas', 'Sin salsas')
]);

const salchipapaExtras = group(
  'extras',
  'Agregar extras',
  [
    option('queso-extra', 'Queso', 2000),
    option('huevo-codorniz', 'Huevo de codorniz', 2000),
    option('chorizo', 'Chorizo', 3000),
    option('tocineta', 'Tocineta', 3000),
    option('pollo-desmechado', 'Pollo desmechado', 4000),
    option('papa-extra', 'Papa extra', 3000),
    option('salchicha-extra', 'Salchicha extra', 3000)
  ],
  { maxSelections: 5 }
);

const salchipapaSauces = group(
  'salsas',
  'Salsas',
  [
    option('salsa-rosada', 'Salsa rosada', 1000),
    option('salsa-ajo', 'Salsa de ajo', 1000),
    option('salsa-pina', 'Salsa de piña', 1000),
    option('salsa-bbq', 'Salsa BBQ', 1000)
  ],
  { maxSelections: 3 }
);

const hotdogIngredients = group('ingredientes', 'Quitar ingredientes', [
  option('sin-pan', 'Sin pan'),
  option('sin-salchicha', 'Sin salchicha'),
  option('sin-queso', 'Sin queso'),
  option('sin-salsas', 'Sin salsas')
]);

const hotdogExtras = group(
  'extras',
  'Agregar extras',
  [
    option('queso-extra', 'Queso', 2000),
    option('tocineta', 'Tocineta', 3000),
    option('papa-ripiada', 'Papa ripiada', 2000),
    option('huevo-codorniz', 'Huevo de codorniz', 2000),
    option('cebolla', 'Cebolla', 1000),
    option('maiz', 'Maíz', 1000)
  ],
  { maxSelections: 5 }
);

const hotdogSauces = group(
  'salsas',
  'Salsas',
  [
    option('salsa-casa', 'Salsa de la casa', 1000),
    option('salsa-bbq', 'Salsa BBQ', 1000),
    option('salsa-rosada', 'Salsa rosada', 1000),
    option('salsa-ajo', 'Salsa de ajo', 1000),
    option('salsa-tartara', 'Salsa tártara', 1000),
    option('salsa-pina', 'Salsa de piña', 1000)
  ],
  { maxSelections: 3 }
);

const friesIngredients = group('ingredientes', 'Quitar ingredientes', [
  option('sin-papa', 'Sin papa'),
  option('sin-salsas', 'Sin salsas')
]);

const friesExtras = group(
  'extras',
  'Agregar extras',
  [
    option('queso-extra', 'Queso', 2000),
    option('tocineta', 'Tocineta', 3000),
    option('salchicha-extra', 'Salchicha extra', 3000),
    option('papa-extra', 'Papa extra', 3000),
    option('pollo-desmechado', 'Pollo desmechado', 4000)
  ],
  { maxSelections: 5 }
);

const friesSauces = group(
  'salsas',
  'Salsas',
  [
    option('salsa-rosada', 'Salsa rosada', 1000),
    option('salsa-ajo', 'Salsa de ajo', 1000),
    option('salsa-bbq', 'Salsa BBQ', 1000),
    option('salsa-casa', 'Salsa de la casa', 1000)
  ],
  { maxSelections: 3 }
);

const wingIngredients = group('ingredientes', 'Quitar ingredientes', [
  option('sin-alitas', 'Sin alitas'),
  option('sin-salsas', 'Sin salsas')
]);

const wingExtras = group(
  'extras',
  'Agregar extras',
  [
    option('alitas-extra', 'Alitas extra (3 unidades)', 6000),
    option('papa-extra', 'Papa extra', 3000),
    option('queso-extra', 'Queso', 2000)
  ],
  { maxSelections: 4 }
);

const wingSauces = group(
  'salsas',
  'Salsas',
  [
    option('salsa-bbq', 'Salsa BBQ', 1000),
    option('salsa-buffalo', 'Salsa buffalo', 1000),
    option('salsa-ranch', 'Salsa ranch', 1000),
    option('salsa-ajo', 'Salsa de ajo', 1000),
    option('salsa-pina', 'Salsa de piña', 1000)
  ],
  { maxSelections: 3 }
);

const comboDrink = group(
  'bebida',
  'Bebida del combo',
  [
    option('coca-cola', 'Coca-Cola'),
    option('colombiana', 'Colombiana'),
    option('agua', 'Agua'),
    option('limonada', 'Limonada', 1000)
  ],
  { type: 'single', required: true, maxSelections: 1 }
);

const drinkPreference = group(
  'preferencia',
  'Preferencia',
  [option('con-hielo', 'Con hielo'), option('sin-hielo', 'Sin hielo')],
  { type: 'single', required: true, maxSelections: 1 }
);

const DEFAULTS = {
  hamburguesas: [burgerIngredients, burgerExtras, burgerSauces],
  perros: [hotdogIngredients, hotdogExtras, hotdogSauces],
  salchipapas: [salchipapaIngredients, salchipapaExtras, salchipapaSauces],
  papas: [friesIngredients, friesExtras, friesSauces],
  alitas: [wingIngredients, wingExtras, wingSauces],
  combos: [comboDrink, burgerIngredients, burgerExtras, burgerSauces],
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
  if (hasConfiguredCustomizations(product)) return product;

  return {
    ...product,
    customizationGroups: defaultCustomizationGroups(product.category)
  };
}
