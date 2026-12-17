import { Router } from 'express';
import Order from '../models/Order.js';
import Receipt from '../models/Receipt.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { HttpError } from '../utils/httpError.js';

const router = Router();
const TOKEN_PATTERN = /^[a-f0-9]{48}$/i;

router.get(
  '/:token',
  asyncHandler(async (req, res) => {
    const { token } = req.params;

    if (!TOKEN_PATTERN.test(token)) {
      throw new HttpError(404, 'Recibo no encontrado');
    }

    const receipt = await Receipt.findOne({ accessToken: token }).lean();

    if (!receipt) {
      throw new HttpError(404, 'Recibo no encontrado');
    }

    const order = await Order.findById(receipt.orderId)
      .select(
        'status paymentStatus amountReceived balanceDue paymentUpdatedAt statusHistory whatsappStatus createdAt updatedAt'
      )
      .lean();

    if (order) {
      receipt.payment = {
        ...receipt.payment,
        status: order.paymentStatus || receipt.payment?.status || 'PENDIENTE',
        amountReceived: Number(order.amountReceived ?? receipt.payment?.amountReceived ?? 0),
        balanceDue: Number(order.balanceDue ?? receipt.payment?.balanceDue ?? receipt.total)
      };
      receipt.order = {
        status: order.status || 'nuevo',
        paymentStatus: order.paymentStatus || 'PENDIENTE',
        statusHistory: order.statusHistory || [],
        whatsappStatus: order.whatsappStatus || '',
        paymentUpdatedAt: order.paymentUpdatedAt || null,
        createdAt: order.createdAt,
        updatedAt: order.updatedAt
      };
    }

    res.set('Cache-Control', 'no-store');
    res.json({ receipt });
  })
);

export default router;
