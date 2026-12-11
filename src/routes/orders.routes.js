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
import {
  buildDeliveryQuote,
  normalizePhone,
  sanitizeText
} from '../services/delivery.service.js';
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

const PAYMENT_METHODS = ['Efectivo', 'Nequi', 'Daviplata', 'Transferencia', 'Tarjeta'];
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const RATE_LIMIT_MAX_ORDERS = 3;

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
      name: sanitizeText(hydrated.name, 120),
      description: sanitizeText(hydrated.description, 500),
      price: unitPrice,
      qty: Math.max(1, Math.min(99, parseInt(rawItem?.qty, 10) || 1)),
      notes: sanitizeText(rawItem?.notes, 300),
      customizations
    });
  }

  return result;
}

router.post(
  '/',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const body = req.body || {};
    const customerName = sanitizeText(body.customerName, 120);
    const identification = sanitizeText(body.identification, 40);
    const address = sanitizeText(body.address, 200);
    const references = sanitizeText(body.references, 240);
    const notes = sanitizeText(body.notes, 500);
    const deliveryType = String(body.deliveryType || '').trim();
    const requestedPaymentMethod = String(body.paymentMethod || '').trim();
    const paymentMethod = PAYMENT_METHODS.includes(requestedPaymentMethod)
      ? requestedPaymentMethod
      : 'Efectivo';
    const items = body.items;

    if (customerName.length < 2) {
      return res.status(400).json({ error: 'El nombre debe tener al menos 2 caracteres' });
    }

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'El pedido no tiene productos' });
    }

    if (!['domicilio', 'recoger'].includes(deliveryType)) {
      return res.status(400).json({ error: 'Selecciona domicilio o recoger en el local' });
    }

    const phoneResult = normalizePhone(body.phone);

    if (!phoneResult.ok) {
      return res.status(422).json({
        error: 'Ingresa un celular colombiano válido de 10 dígitos',
        details: { phone: 'El celular debe tener 10 dígitos y empezar por 3' }
      });
    }

    if (body.privacyAccepted !== true) {
      return res.status(422).json({
        error: 'Debes aceptar la política de privacidad',
        details: { privacyAccepted: 'Acepta la política de privacidad para continuar' }
      });
    }

    if (deliveryType === 'domicilio') {
      if (address.length < 5) {
        return res.status(422).json({
          error: 'La dirección es obligatoria',
          details: { address: 'Escribe la dirección completa' }
        });
      }

      if (references.length < 3) {
        return res.status(422).json({
          error: 'Las referencias son obligatorias',
          details: { references: 'Agrega una referencia para ubicar tu dirección' }
        });
      }
    }

    const recentOrders = await Order.countDocuments({
      phoneNormalized: phoneResult.local,
      createdAt: { $gte: new Date(Date.now() - RATE_LIMIT_WINDOW_MS) }
    });

    if (recentOrders >= RATE_LIMIT_MAX_ORDERS) {
      throw new HttpError(
        429,
        'Has hecho varios pedidos en poco tiempo. Espera unos minutos o escríbenos por WhatsApp.'
      );
    }

    // Los productos, extras y precios se recalculan con los datos vigentes.
    const cleanItems = await buildValidatedItems(items);

    if (cleanItems.length === 0) {
      return res.status(400).json({ error: 'Productos inválidos' });
    }

    const subtotal = cleanItems.reduce((sum, item) => sum + item.price * item.qty, 0);
    const quote = await buildDeliveryQuote({
      deliveryType,
      zoneId: body.zoneId,
      neighborhood: body.neighborhood,
      subtotal,
      scheduledFor: body.scheduledFor
    });

    const order = await Order.create({
      customerId: req.user?._id || null,
      customerName,
      identification,
      phone: phoneResult.display,
      phoneNormalized: phoneResult.local,
      address: deliveryType === 'domicilio' ? address : '',
      neighborhood: quote.neighborhood,
      zoneId: quote.zone?.id || null,
      references: deliveryType === 'domicilio' ? references : '',
      deliveryType,
      notes,
      items: cleanItems,
      subtotal,
      deliveryFee: quote.deliveryFee,
      total: subtotal + quote.deliveryFee,
      estimatedMin: quote.estimatedMin,
      estimatedMax: quote.estimatedMax,
      scheduledFor: quote.scheduledFor,
      pickupCode: '',
      qrUrl: '',
      privacyAccepted: true,
      privacyAcceptedAt: new Date(),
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
    order.pickupCode = receipt.pickupCode || '';
    order.qrUrl = receipt.qrUrl || '';
    order.whatsappMessage = buildOrderMessage(order);
    await order.save();

    const publicDelivery = {
      deliveryType: quote.deliveryType,
      neighborhood: quote.neighborhood,
      deliveryFee: quote.deliveryFee,
      freeDeliveryApplied: quote.freeDeliveryApplied,
      estimatedMin: quote.estimatedMin,
      estimatedMax: quote.estimatedMax,
      estimatedLabel: quote.estimatedLabel,
      scheduledFor: quote.scheduledFor,
      pickupCode: order.pickupCode,
      qrUrl: order.qrUrl
    };

    if (!isWhatsAppConfigured()) {
      return res.status(201).json({
        ok: true,
        id: order._id,
        subtotal,
        deliveryFee: quote.deliveryFee,
        total: order.total,
        delivery: publicDelivery,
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
        deliveryFee: quote.deliveryFee,
        total: order.total,
        delivery: publicDelivery,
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
