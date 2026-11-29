import { Router } from 'express';
import Testimonial from '../models/Testimonial.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router();

router.get(
  '/',
  asyncHandler(async (_req, res) => {
    const items = await Testimonial.find().sort({ createdAt: 1 }).lean();
    res.json({ count: items.length, items });
  })
);

export default router;
