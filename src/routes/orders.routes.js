import { Router } from 'express';
import mongoose from 'mongoose';
import Order from '../models/Order.js';
import Product from '../models/Product.js';
import Receipt from '../models/Receipt.js';
import { optionalAuth } from '../middleware/auth.js';
import {
  hydrateProductCustomizations,
  validateItemCustomizations
} from '../services/customizations.service.js';
import { createReceiptForOrder } from '../services/receipt.service.js';
import {
  WhatsAppError,
  buildOrderMessage,
  isWhatsAppConfigured,
  sendWhatsAppOrder
} from '../services/whatsapp.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { HttpError } from '../utils/httpError.js';

const router = Router();

const DELIVERY_FEE = Number(process.env.DELIVERY_FEE || 5000);
const PAYMENT_METHODS = ['Efectivo', 'Nequi', 'Daviplata', 'Transferencia', 'Tarjeta'];

async function findProduct(productId) {
  if (!productId) return null;

  if (mongoose.isValidObjectId(productId)) {
    const product = await Product.findById(productId);
    if (product) return product;
  }

  return Product.findOne({ slug: productId });
}

async function buildValidatedItems(items) {
  const result = [];

  for (const rawItem of items.slice(0, 50)) {
    const productId = String(rawItem?.productId || rawItem?.id || '');
    const product = await findProduct(productId);

    if (!product) {
      throw new HttpError(400, 'Uno de los productos ya no está disponible');
    }

    const hydrated = await hydrateProductCustomizations(product);
    const customizations = validateItemCustomizations(hydrated, rawItem?.customizations);
    const basePrice = Math.max(0, Math.round(Number(hydrated.price) || 0));
    const unitPrice =
      basePrice + customizations.reduce((sum, customization) => sum + customization.price, 0);

    result.push({
      productId: String(hydrated._id || productId),
      name: String(hydrated.name || '').slice(0, 120),
      description: String(hydrated.description || '').slice(0, 500),
      price: unitPrice,
      qty: Math.max(1, Math.min(99, parseInt(rawItem?.qty, 10) || 1)),
      notes: String(rawItem?.notes || '')
        .trim()
        .slice(0, 300),
      customizations
    });
  }

  return result;
}

router.post(
  '/',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const { customerName, identification, phone, address, deliveryType, notes, items } =
      req.body || {};
    const requestedPaymentMethod = String(req.body?.paymentMethod || '').trim();
    const paymentMethod = PAYMENT_METHODS.includes(requestedPaymentMethod)
      ? requestedPaymentMethod
      : 'Efectivo';

    if (!customerName || !String(customerName).trim()) {
      return res.status(400).json({ error: 'El nombre es obligatorio' });
    }
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'El pedido no tiene productos' });
    }
    if (!['domicilio', 'recoger'].includes(deliveryType)) {
      return res.status(400).json({ error: 'Tipo de entrega inválido' });
    }
    if (deliveryType === 'domicilio' && !String(address || '').trim()) {
      return res.status(400).json({ error: 'La dirección es obligatoria para domicilio' });
    }

    // Los precios y extras se recalculan aquí con los datos vigentes del producto.
    // El cliente nunca puede inyectar un extra o un precio que no exista.
    const cleanItems = await buildValidatedItems(items);

    if (cleanItems.length === 0) {
      return res.status(400).json({ error: 'Productos inválidos' });
    }

    const subtotal = cleanItems.reduce((sum, item) => sum + item.price * item.qty, 0);
    const deliveryFee = deliveryType === 'domicilio' ? DELIVERY_FEE : 0;
    const total = subtotal + deliveryFee;

    const order = await Order.create({
      customerId: req.user?._id || null,
      customerName: String(customerName).trim().slice(0, 120),
      identification: String(identification || '')
        .trim()
        .slice(0, 40),
      phone: String(phone || '')
        .trim()
        .slice(0, 40),
      address: String(address || '')
        .trim()
        .slice(0, 200),
      deliveryType,
      notes: String(notes || '')
        .trim()
        .slice(0, 500),
      items: cleanItems,
      subtotal,
      deliveryFee,
      total,
      paymentMethod,
      paymentStatus: 'PENDIENTE',
      whatsappMessage: ''
    });

    let receipt;

    try {
      receipt = await createReceiptForOrder(order, {
        customerId: req.user?._id || null,
        identification,
        paymentMethod
      });
    } catch (error) {
      await Order.findByIdAndDelete(order._id);
      throw error;
    }

    order.receiptId = receipt._id;
    order.receiptNumber = receipt.number;
    order.whatsappMessage = buildOrderMessage(order);
    await order.save();

    if (!isWhatsAppConfigured()) {
      return res.status(201).json({
        ok: true,
        id: order._id,
        subtotal,
        deliveryFee,
        total,
        whatsappSent: false,
        whatsappMode: 'redirect',
        whatsappMessage: order.whatsappMessage,
        receipt: receipt.toJSON()
      });
    }

    try {
      const sent = await sendWhatsAppOrder(order);
      res.status(201).json({
        ok: true,
        id: order._id,
        subtotal,
        deliveryFee,
        total,
        whatsappSent: true,
        whatsappMessageId: sent.id,
        whatsappMode: sent.mode,
        receipt: receipt.toJSON()
      });
    } catch (error) {
      await Receipt.findByIdAndDelete(receipt._id);
      await Order.findByIdAndDelete(order._id);

      if (error instanceof WhatsAppError) {
        const status = error.code === 'not_configured' ? 503 : 502;
        const message =
          status === 503
            ? 'El envío por WhatsApp no está configurado en el servidor'
            : 'No se pudo enviar el pedido a WhatsApp. Intenta de nuevo.';

        console.error(`Pedido no enviado por WhatsApp: ${error.message}`);
        return res.status(status).json({ error: message });
      }

      throw error;
    }
  })
);

export default router;
