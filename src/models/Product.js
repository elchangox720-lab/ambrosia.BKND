import mongoose from 'mongoose';

const customizationOptionSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true },
    price: { type: Number, default: 0, min: 0 },
    available: { type: Boolean, default: true },
    extraId: { type: mongoose.Schema.Types.ObjectId, ref: 'Extra', default: null }
  },
  { _id: false }
);

const customizationGroupSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true },
    type: { type: String, enum: ['single', 'multiple'], default: 'multiple' },
    required: { type: Boolean, default: false },
    maxSelections: { type: Number, default: 0, min: 0, max: 30 },
    options: { type: [customizationOptionSchema], default: [] }
  },
  { _id: false }
);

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
    stockEnabled: { type: Boolean, default: false },
    stock: { type: Number, default: 0, min: 0 },
    lowStockThreshold: { type: Number, default: 5, min: 0 },
    image: { type: String, required: true },
    emoji: { type: String, default: '🍔' },
    featured: { type: Boolean, default: false },
    offer: { type: Boolean, default: false },
    promoTag: { type: String, default: '' },
    rating: { type: Number, default: 5, min: 0, max: 5 },
    allergens: { type: [String], default: [] },
    dietary: { type: [String], default: [] },
    customizationGroups: { type: [customizationGroupSchema], default: [] },
    customizationVersion: { type: Number, default: 2 }
  },
  { timestamps: true }
);

export default mongoose.model('Product', productSchema);
