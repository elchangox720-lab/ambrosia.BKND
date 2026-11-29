import mongoose from 'mongoose';

const productSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, trim: true },
    category: {
      type: String,
      required: true,
      enum: ['hamburguesas', 'perros', 'salchipapas', 'papas', 'alitas', 'combos', 'bebidas'],
    },
    description: { type: String, required: true, trim: true },
    price: { type: Number, required: true, min: 0 },
    oldPrice: { type: Number, default: null },
    image: { type: String, required: true },
    emoji: { type: String, default: '🍔' },
    featured: { type: Boolean, default: false },
    offer: { type: Boolean, default: false },
    promoTag: { type: String, default: '' },
    rating: { type: Number, default: 5, min: 0, max: 5 },
  },
  { timestamps: true }
);

export default mongoose.model('Product', productSchema);
