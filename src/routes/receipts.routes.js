import { Router } from 'express';
import Receipt from '../models/Receipt.js';
import { authenticate } from '../middleware/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { HttpError } from '../utils/httpError.js';

const router = Router();
const TOKEN_PATTERN = /^[a-f0-9]{48}$/i;

router.get(
  '/',
  authenticate,
  asyncHandler(async (req, res) => {
    const receipts = await Receipt.find({ customerId: req.user._id })
      .sort({ issuedAt: -1 })
      .limit(50)
      .select('number accessToken issuedAt total payment.status')
      .lean();

    res.json({
      receipts: receipts.map((receipt) => ({
        _id: receipt._id,
        number: receipt.number,
        accessToken: receipt.accessToken,
        issuedAt: receipt.issuedAt,
        total: receipt.total,
        paymentStatus: receipt.payment?.status || 'PENDIENTE'
      }))
    });
  })
);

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

    res.json({ receipt });
  })
);

export default router;
