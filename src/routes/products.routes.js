import { Router } from 'express';
import Product from '../models/Product.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router();

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { category, search, featured, offer } = req.query;
    const filter = {};

    if (category && category !== 'todos') filter.category = String(category);
    if (featured === 'true') filter.featured = true;
    if (offer === 'true') filter.offer = true;

    if (search) {
      const safe = String(search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const rx = new RegExp(safe, 'i');
      filter.$or = [{ name: rx }, { description: rx }];
    }

    const items = await Product.find(filter).sort({ featured: -1, createdAt: 1 }).lean();
    res.json({ count: items.length, items });
  })
);

router.get(
  '/:slug',
  asyncHandler(async (req, res) => {
    const item = await Product.findOne({ slug: req.params.slug }).lean();
    if (!item) {
      return res.status(404).json({ error: 'Producto no encontrado' });
    }
    res.json(item);
  })
);

export default router;
