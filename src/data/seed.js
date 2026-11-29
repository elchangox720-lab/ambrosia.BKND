import Product from '../models/Product.js';
import Testimonial from '../models/Testimonial.js';
import { products, testimonials } from './seedData.js';

export async function seedDatabase() {
  try {
    const productCount = await Product.countDocuments();
    if (productCount === 0) {
      await Product.insertMany(products);
      console.log(`Seed: ${products.length} productos insertados`);
    }

    const testimonialCount = await Testimonial.countDocuments();
    if (testimonialCount === 0) {
      await Testimonial.insertMany(testimonials);
      console.log(`Seed: ${testimonials.length} opiniones insertadas`);
    }
  } catch (err) {
    console.error(`Error en seed: ${err.message}`);
  }
}
