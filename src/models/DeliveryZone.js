import mongoose from 'mongoose';

const deliveryZoneSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 60 },
    normalizedName: {
      type: String,
      required: true,
      unique: true,
      index: true,
      trim: true,
      lowercase: true
    },
    fee: { type: Number, required: true, min: 0, default: 0 },
    minMinutes: { type: Number, required: true, min: 0, default: 0 },
    maxMinutes: { type: Number, required: true, min: 0, default: 0 },
    active: { type: Boolean, default: true, index: true },
    sortOrder: { type: Number, default: 0 }
  },
  { timestamps: true, versionKey: false }
);

export default mongoose.model('DeliveryZone', deliveryZoneSchema);
