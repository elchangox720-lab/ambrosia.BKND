import mongoose from 'mongoose';

const extraSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    price: { type: Number, default: 0, min: 0 },
    kind: { type: String, enum: ['extra', 'sauce'], default: 'extra' },
    active: { type: Boolean, default: true },
    soldOut: { type: Boolean, default: false }
  },
  { timestamps: true }
);

extraSchema.index({ name: 1, kind: 1 });

export default mongoose.model('Extra', extraSchema);
