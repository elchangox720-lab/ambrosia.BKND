import mongoose from 'mongoose';

const itemCustomizationSchema = new mongoose.Schema(
  {
    groupId: { type: String, default: '', trim: true },
    groupName: { type: String, default: '', trim: true },
    optionId: { type: String, default: '', trim: true },
    name: { type: String, required: true, trim: true },
    price: { type: Number, default: 0, min: 0 }
  },
  { _id: false }
);

const orderItemSchema = new mongoose.Schema(
  {
    productId: { type: String, required: true },
    name: { type: String, required: true },
    description: { type: String, default: '', trim: true },
    price: { type: Number, required: true, min: 0 },
    qty: { type: Number, required: true, min: 1 },
    notes: { type: String, default: '', trim: true },
    customizations: { type: [itemCustomizationSchema], default: [] }
  },
  { _id: false }
);

const orderSchema = new mongoose.Schema(
  {
    customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    customerName: { type: String, required: true, trim: true },
    identification: { type: String, default: '', trim: true, maxlength: 40 },
    phone: { type: String, default: '', trim: true },
    phoneNormalized: { type: String, default: '', index: true },
    address: { type: String, default: '', trim: true },
    neighborhood: { type: String, default: '', trim: true },
    zoneId: { type: mongoose.Schema.Types.ObjectId, ref: 'DeliveryZone', default: null },
    references: { type: String, default: '', trim: true },
    deliveryType: { type: String, enum: ['domicilio', 'recoger'], required: true },
    notes: { type: String, default: '', trim: true },
    items: { type: [orderItemSchema], required: true },
    subtotal: { type: Number, required: true, min: 0 },
    deliveryFee: { type: Number, default: 0, min: 0 },
    total: { type: Number, required: true, min: 0 },
    estimatedMin: { type: Number, default: 0, min: 0 },
    estimatedMax: { type: Number, default: 0, min: 0 },
    scheduledFor: { type: Date, default: null },
    pickupCode: { type: String, default: '', trim: true },
    qrUrl: { type: String, default: '', trim: true },
    privacyAccepted: { type: Boolean, default: false },
    privacyAcceptedAt: { type: Date, default: null },
    paymentMethod: { type: String, default: 'Efectivo', trim: true },
    paymentStatus: {
      type: String,
      enum: ['PAGADO', 'PENDIENTE', 'CANCELADO'],
      default: 'PENDIENTE'
    },
    receiptId: { type: mongoose.Schema.Types.ObjectId, ref: 'Receipt', default: null },
    receiptNumber: { type: String, default: '', trim: true },
    status: { type: String, default: 'nuevo' },
    whatsappMessage: { type: String, default: '' }
  },
  { timestamps: true }
);

export default mongoose.model('Order', orderSchema);
