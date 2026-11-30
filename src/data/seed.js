import Testimonial from '../models/Testimonial.js';
import { testimonials } from './seedData.js';

export async function seedDatabase() {
  try {
    const testimonialCount = await Testimonial.countDocuments();
    if (testimonialCount === 0) {
      await Testimonial.insertMany(testimonials);
      console.log(`Seed: ${testimonials.length} opiniones insertadas`);
    }
  } catch (err) {
    console.error(`Error en seed: ${err.message}`);
  }
}
