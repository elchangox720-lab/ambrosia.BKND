import { Router } from 'express';
import Order from '../models/Order.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router();

const DELIVERY_FEE = Number(process.env.DELIVERY_FEE || 5000);

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const { customerName, phone, address, deliveryType, notes, items, whatsappMessage } =
      req.body || {};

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

    const cleanItems = items
      .map((item) => ({
        productId: String(item.productId || item.id || ''),
        name: String(item.name || '').slice(0, 120),
        price: Math.max(0, Number(item.price) || 0),
        qty: Math.max(1, Math.min(99, parseInt(item.qty, 10) || 1)),
      }))
      .filter((item) => item.name && item.price > 0);

    if (cleanItems.length === 0) {
      return res.status(400).json({ error: 'Productos inválidos' });
    }

    const subtotal = cleanItems.reduce((sum, item) => sum + item.price * item.qty, 0);
    const deliveryFee = deliveryType === 'domicilio' ? DELIVERY_FEE : 0;
    const total = subtotal + deliveryFee;

    const order = await Order.create({
      customerName: String(customerName).trim().slice(0, 120),
      phone: String(phone || '').trim().slice(0, 40),
      address: String(address || '').trim().slice(0, 200),
      deliveryType,
      notes: String(notes || '').trim().slice(0, 500),
      items: cleanItems,
      subtotal,
      deliveryFee,
      total,
      whatsappMessage: String(whatsappMessage || '').slice(0, 4000),
    });

    res.status(201).json({ ok: true, id: order._id, subtotal, deliveryFee, total });
  })
);

export default router;
