import Extra from '../models/Extra.js';
import Product from '../models/Product.js';
import Testimonial from '../models/Testimonial.js';
import { linkCustomizationExtras } from '../services/customizations.service.js';
import { defaultCustomizationGroups } from './defaultCustomizations.js';
import { defaultExtras } from './extras.js';
import { testimonials } from './seedData.js';

const CUSTOMIZATION_VERSION = 2;

async function seedExtras() {
  if (defaultExtras.length === 0) return;

  await Extra.bulkWrite(
    defaultExtras.map((extra) => ({
      updateOne: {
        filter: { name: extra.name, kind: extra.kind },
        update: { $setOnInsert: { ...extra, active: true, soldOut: false } },
        upsert: true
      }
    }))
  );
}

async function migrateProductCustomizations() {
  const products = await Product.find({
    $or: [
      { customizationVersion: { $exists: false } },
      { customizationVersion: { $lt: CUSTOMIZATION_VERSION } }
    ]
  });

  for (const product of products) {
    const groups = Array.isArray(product.customizationGroups) ? product.customizationGroups : [];
    const onlyGeneratedDefaults =
      groups.length === 0 || groups.every((group) => String(group.id || '').startsWith('auto-'));

    if (onlyGeneratedDefaults) {
      product.customizationGroups = defaultCustomizationGroups(product.category);
    }

    product.customizationGroups = await linkCustomizationExtras(product.customizationGroups);

    product.customizationVersion = CUSTOMIZATION_VERSION;
    await product.save();
  }

  if (products.length > 0) {
    console.log(`Seed: ${products.length} productos actualizados a personalización v${CUSTOMIZATION_VERSION}`);
  }
}

export async function seedDatabase() {
  try {
    const testimonialCount = await Testimonial.countDocuments();
    if (testimonialCount === 0) {
      await Testimonial.insertMany(testimonials);
      console.log(`Seed: ${testimonials.length} opiniones insertadas`);
    }

    await seedExtras();
    await migrateProductCustomizations();
  } catch (err) {
    console.error(`Error en seed: ${err.message}`);
  }
}
