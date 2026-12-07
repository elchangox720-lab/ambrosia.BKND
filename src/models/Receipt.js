import mongoose from 'mongoose';

const receiptCustomizationSchema = new mongoose.Schema(
  {
    groupId: { type: String, default: '' },
    groupName: { type: String, default: '' },
    optionId: { type: String, default: '' },
    name: { type: String, required: true },
    price: { type: Number, default: 0, min: 0 }
  },
  { _id: false }
);

const receiptItemSchema = new mongoose.Schema(
  {
    productId: { type: String, default: '' },
    name: { type: String, required: true },
    description: { type: String, default: '' },
    qty: { type: Number, required: true, min: 1 },
    unitPrice: { type: Number, required: true, min: 0 },
    subtotal: { type: Number, required: true, min: 0 },
    notes: { type: String, default: '' },
    customizations: { type: [receiptCustomizationSchema], default: [] }
  },
  { _id: false }
);

const businessSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    nit: { type: String, default: '' },
    address: { type: String, default: '' },
    phone: { type: String, default: '' },
    email: { type: String, default: '' },
    website: { type: String, default: '' }
  },
  { _id: false }
);

const customerSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    identification: { type: String, default: 'No registrada' },
    phone: { type: String, default: '' },
    address: { type: String, default: '' },
    neighborhood: { type: String, default: '' },
    references: { type: String, default: '' }
  },
  { _id: false }
);

const paymentSchema = new mongoose.Schema(
  {
    method: { type: String, default: 'Efectivo' },
    status: {
      type: String,
      enum: ['PAGADO', 'PENDIENTE', 'CANCELADO'],
      default: 'PENDIENTE'
    },
    amountReceived: { type: Number, default: 0, min: 0 },
    balanceDue: { type: Number, default: 0, min: 0 }
  },
  { _id: false }
);

const receiptSchema = new mongoose.Schema(
  {
    number: {
      type: String,
      required: true,
      unique: true,
      index: true,
      immutable: true
    },
    accessToken: {
      type: String,
      required: true,
      unique: true,
      index: true,
      immutable: true
    },
    orderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Order',
      required: true,
      index: true,
      immutable: true
    },
    customerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
      immutable: true
    },
    business: { type: businessSchema, required: true, immutable: true },
    customer: { type: customerSchema, required: true, immutable: true },
    deliveryType: {
      type: String,
      enum: ['domicilio', 'recoger'],
      required: true,
      immutable: true
    },
    estimatedMin: { type: Number, default: 0, min: 0, immutable: true },
    estimatedMax: { type: Number, default: 0, min: 0, immutable: true },
    scheduledFor: { type: Date, default: null, immutable: true },
    pickupCode: { type: String, default: '', immutable: true },
    qrUrl: { type: String, default: '', immutable: true },
    notes: { type: String, default: '', immutable: true },
    items: { type: [receiptItemSchema], required: true, immutable: true },
    subtotal: { type: Number, required: true, min: 0, immutable: true },
    discount: { type: Number, default: 0, min: 0, immutable: true },
    deliveryFee: { type: Number, default: 0, min: 0, immutable: true },
    additionalFees: { type: Number, default: 0, min: 0, immutable: true },
    total: { type: Number, required: true, min: 0, immutable: true },
    payment: { type: paymentSchema, required: true, immutable: true },
    issuedAt: { type: Date, required: true, immutable: true }
  },
  {
    timestamps: true,
    versionKey: false,
    strict: 'throw'
  }
);

receiptSchema.pre('save', function preventReceiptChanges() {
  if (!this.isNew) {
    throw new Error('Los recibos emitidos no se pueden modificar');
  }
});

export default mongoose.model('Receipt', receiptSchema);
