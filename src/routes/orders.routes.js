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
const CLIENT_ORDER_ID_PATTERN = /^[A-Za-z0-9_-]{8,80}$/;

function normalizeClientOrderId(value) {
  const id = String(value || '').trim();
  return CLIENT_ORDER_ID_PATTERN.test(id) ? id : '';
}

function publicDeliveryForOrder(order) {
  return {
    deliveryType: order.deliveryType,
    neighborhood: order.neighborhood || '',
    deliveryFee: Number(order.deliveryFee) || 0,
    estimatedMin: Number(order.estimatedMin) || 0,
    estimatedMax: Number(order.estimatedMax) || 0,
    estimatedLabel:
      Number(order.estimatedMin) || Number(order.estimatedMax)
        ? `${Number(order.estimatedMin) || 0}-${Number(order.estimatedMax) || 0} min`
        : '',
    scheduledFor: order.scheduledFor || null,
    pickupCode: order.pickupCode || '',
    qrUrl: order.qrUrl || ''
  };
}

async function existingOrderResponse(clientOrderId) {
  if (!clientOrderId) return null;

  const existing = await Order.findOne({ clientOrderId });

  if (!existing) return null;

  const receipt = existing.receiptId
    ? await Receipt.findById(existing.receiptId)
    : await Receipt.findOne({ orderId: existing._id });
  const whatsappMessage = existing.whatsappMessage || buildOrderMessage(existing);

  return {
    ok: true,
    duplicate: true,
    id: existing._id,
    subtotal: existing.subtotal,
    deliveryFee: existing.deliveryFee,
    total: existing.total,
    delivery: publicDeliveryForOrder(existing),
    whatsappSent: existing.whatsappStatus === 'sent',
    whatsappMessageId: existing.whatsappMessageId || undefined,
    whatsappMode: existing.whatsappMode || (existing.whatsappStatus === 'sent' ? 'text' : 'failed'),
    whatsappMessage,
    receipt: receipt ? receipt.toJSON() : null
  };
}

async function deductInventoryForOrder(order) {
  for (const item of order.items || []) {
    const qty = Math.max(1, Math.min(99, parseInt(item.qty, 10) || 1));
    const result = await Product.updateOne(
      { _id: item.productId, stockEnabled: true, stock: { $gte: qty } },
      { $inc: { stock: -qty } }
    );
    item.stockDeducted = result.modifiedCount > 0 ? qty : 0;
  }
}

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

    const clientOrderId = normalizeClientOrderId(body.clientOrderId);

    if (clientOrderId) {
      const existing = await existingOrderResponse(clientOrderId);
      if (existing) {
        return res.status(200).json(existing);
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
      scheduledFor: body.scheduledFor
    });

    const orderData = {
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
      paymentMethod,
      paymentStatus: 'PENDIENTE',
      amountReceived: 0,
      balanceDue: subtotal + quote.deliveryFee,
      status: 'nuevo',
      statusHistory: [{ status: 'nuevo', at: new Date() }],
      whatsappMessage: '',
      whatsappStatus: 'pending',
      clientOrderId: clientOrderId || undefined
    };
    let order;

    try {
      order = await Order.create(orderData);
    } catch (error) {
      if (clientOrderId && error?.code === 11000) {
        let existing = null;

        for (let attempt = 0; attempt < 12 && !existing?.receipt; attempt += 1) {
          existing = await existingOrderResponse(clientOrderId);
          if (existing?.receipt) break;
          await new Promise((resolve) => setTimeout(resolve, 150));
        }

        if (existing) return res.status(200).json(existing);
      }

      throw error;
    }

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
    await deductInventoryForOrder(order);
    order.whatsappMessage = buildOrderMessage(order);
    await order.save();

    const publicDelivery = {
      deliveryType: quote.deliveryType,
      neighborhood: quote.neighborhood,
      deliveryFee: quote.deliveryFee,
      estimatedMin: quote.estimatedMin,
      estimatedMax: quote.estimatedMax,
      estimatedLabel: quote.estimatedLabel,
      scheduledFor: quote.scheduledFor,
      pickupCode: order.pickupCode,
      qrUrl: order.qrUrl
    };

    const baseResponse = {
      ok: true,
      id: order._id,
      subtotal,
      deliveryFee: quote.deliveryFee,
      total: order.total,
      delivery: publicDelivery,
      receipt: receipt.toJSON()
    };

    if (!isWhatsAppConfigured()) {
      order.whatsappStatus = 'not_configured';
      order.whatsappMode = 'failed';
      await order.save();
      return res.status(201).json({
        ...baseResponse,
        whatsappSent: false,
        whatsappMode: 'failed',
        whatsappMessage: order.whatsappMessage
      });
    }

    try {
      const sent = await sendWhatsAppOrder(order);
      order.whatsappStatus = 'sent';
      order.whatsappMode = sent.mode || 'text';
      order.whatsappMessageId = sent.id || '';
      order.whatsappSentAt = new Date();
      order.whatsappError = '';
      order.whatsappAttempts = (Number(order.whatsappAttempts) || 0) + 1;
      await order.save();
      return res.status(201).json({
        ...baseResponse,
        whatsappSent: true,
        whatsappMessageId: sent.id,
        whatsappMode: sent.mode
      });
    } catch (error) {
      order.whatsappStatus = 'failed';
      order.whatsappMode = 'failed';
      order.whatsappError = String(error?.message || 'Error enviando WhatsApp').slice(0, 500);
      order.whatsappAttempts = (Number(order.whatsappAttempts) || 0) + 1;
      await order.save();
      console.error(`Pedido guardado, pero no enviado por WhatsApp: ${error?.message || error}`);
      return res.status(201).json({
        ...baseResponse,
        whatsappSent: false,
        whatsappMode: 'failed',
        whatsappMessage: order.whatsappMessage
      });
    }
  })
);

export default router;
