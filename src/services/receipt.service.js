import crypto from 'node:crypto';
import Counter from '../models/Counter.js';
import Receipt from '../models/Receipt.js';

export function getPublicSiteUrl() {
  const raw =
    process.env.PUBLIC_SITE_URL ||
    process.env.BUSINESS_WEBSITE ||
    'https://ambrosia-livid-three.vercel.app';
  const withProtocol = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;

  return withProtocol.replace(/\/+$/, '');
}

export function buildReceiptUrl(accessToken) {
  return `${getPublicSiteUrl()}/recibo/${accessToken}`;
}

function getBusinessSnapshot() {
  return {
    name: process.env.BUSINESS_NAME || 'Ambrosia Club Coffee',
    nit: process.env.BUSINESS_NIT || '901.234.567-8',
    address: process.env.BUSINESS_ADDRESS || 'Manzana D Casa 28, Pasto, Nariño, Colombia',
    phone: process.env.BUSINESS_PHONE || '+57 322 232 6038',
    email: process.env.BUSINESS_EMAIL || 'hola@ambrosia.com',
    website: getPublicSiteUrl().replace(/^https?:\/\//, '')
  };
}

async function nextReceiptNumber() {
  const year = new Date().getFullYear();
  const counter = await Counter.findByIdAndUpdate(
    `receipt-${year}`,
    { $inc: { seq: 1 } },
    { returnDocument: 'after', upsert: true, setDefaultsOnInsert: true }
  );

  return `AMB-${year}-${String(counter?.seq || 1).padStart(6, '0')}`;
}

function normalizeMoney(value) {
  return Math.max(0, Math.round(Number(value) || 0));
}

export async function createReceiptForOrder(order, options = {}) {
  const number = await nextReceiptNumber();
  const accessToken = crypto.randomBytes(24).toString('hex');
  const pickupCode = order.deliveryType === 'recoger' ? number : String(order.pickupCode || '');
  const qrUrl = buildReceiptUrl(accessToken);
  const items = (order.items || []).map((item) => {
    const unitPrice = normalizeMoney(item.price);
    const qty = Math.max(1, Math.min(99, parseInt(item.qty, 10) || 1));

    return {
      productId: String(item.productId || ''),
      name: String(item.name || 'Producto').slice(0, 120),
      description: String(item.description || '').slice(0, 500),
      qty,
      unitPrice,
      subtotal: unitPrice * qty,
      notes: String(item.notes || '')
        .trim()
        .slice(0, 300),
      customizations: (Array.isArray(item.customizations) ? item.customizations : [])
        .slice(0, 30)
        .map((customization) => ({
          groupId: String(customization?.groupId || '').slice(0, 80),
          groupName: String(customization?.groupName || '').trim().slice(0, 80),
          optionId: String(customization?.optionId || '').slice(0, 80),
          name: String(customization?.name || '').trim().slice(0, 120),
          price: normalizeMoney(customization?.price)
        }))
        .filter((customization) => customization.name)
    };
  });
  const total = normalizeMoney(order.total);

  return Receipt.create({
    number,
    accessToken,
    orderId: order._id,
    customerId: options.customerId || order.customerId || null,
    business: getBusinessSnapshot(),
    customer: {
      name: String(order.customerName || 'Cliente').slice(0, 120),
      identification:
        String(options.identification || order.identification || '')
          .trim()
          .slice(0, 40) || 'No registrada',
      phone: String(order.phone || '').slice(0, 40),
      address: String(order.address || '').slice(0, 200),
      neighborhood: String(order.neighborhood || '').slice(0, 80),
      references: String(order.references || '').slice(0, 240)
    },
    deliveryType: order.deliveryType,
    estimatedMin: normalizeMoney(order.estimatedMin),
    estimatedMax: normalizeMoney(order.estimatedMax),
    scheduledFor: order.scheduledFor || null,
    pickupCode,
    qrUrl,
    notes: String(order.notes || '').slice(0, 500),
    items,
    subtotal: normalizeMoney(order.subtotal),
    discount: normalizeMoney(options.discount),
    deliveryFee: normalizeMoney(order.deliveryFee),
    additionalFees: normalizeMoney(options.additionalFees),
    total,
    payment: {
      method: String(options.paymentMethod || order.paymentMethod || 'Efectivo').slice(0, 40),
      status: 'PENDIENTE',
      amountReceived: 0,
      balanceDue: total
    },
    issuedAt: new Date()
  });
}

export async function syncReceiptPayment(orderId, payment) {
  if (!orderId) return null;

  return Receipt.findOneAndUpdate(
    { orderId },
    {
      $set: {
        payment: {
          method: String(payment?.method || 'Efectivo').slice(0, 40),
          status: payment?.status || 'PENDIENTE',
          amountReceived: normalizeMoney(payment?.amountReceived),
          balanceDue: normalizeMoney(payment?.balanceDue)
        }
      }
    },
    { new: true, runValidators: true }
  );
}
