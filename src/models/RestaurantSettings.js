import mongoose from 'mongoose';

const rangeSchema = new mongoose.Schema(
  {
    open: { type: String, required: true, trim: true },
    close: { type: String, required: true, trim: true }
  },
  { _id: false }
);

const dayScheduleSchema = new mongoose.Schema(
  {
    day: { type: Number, required: true, min: 0, max: 6 },
    ranges: { type: [rangeSchema], default: [] }
  },
  { _id: false }
);

const distanceSchema = new mongoose.Schema(
  {
    baseFee: { type: Number, default: 3000, min: 0 },
    perKm: { type: Number, default: 1200, min: 0 },
    maxKm: { type: Number, default: 8, min: 0 },
    originLat: { type: Number, default: null },
    originLng: { type: Number, default: null }
  },
  { _id: false }
);

const restaurantSettingsSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, default: 'main', immutable: true },
    deliveryMode: {
      type: String,
      enum: ['barrio', 'distance'],
      default: 'barrio'
    },
    minOrderDelivery: { type: Number, default: 25000, min: 0 },
    minOrderPickup: { type: Number, default: 15000, min: 0 },
    freeDeliveryFrom: { type: Number, default: 60000, min: 0 },
    prepMinMinutes: { type: Number, default: 20, min: 0 },
    prepMaxMinutes: { type: Number, default: 30, min: 0 },
    extraDelayMinutes: { type: Number, default: 0, min: 0 },
    ordersPaused: { type: Boolean, default: false },
    pauseMessage: { type: String, default: '', trim: true, maxlength: 240 },
    timezone: { type: String, default: 'America/Bogota', trim: true },
    allowScheduledOrders: { type: Boolean, default: true },
    schedule: { type: [dayScheduleSchema], default: [] },
    closedDates: { type: [String], default: [] },
    distance: { type: distanceSchema, default: () => ({}) }
  },
  { timestamps: true, versionKey: false }
);

export default mongoose.model('RestaurantSettings', restaurantSettingsSchema);
