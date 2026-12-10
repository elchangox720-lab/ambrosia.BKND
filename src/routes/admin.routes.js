import { Router } from 'express';
import mongoose from 'mongoose';
import Order from '../models/Order.js';
import Product from '../models/Product.js';
import Receipt from '../models/Receipt.js';
import User from '../models/User.js';
import { authenticate, requireAdmin } from '../middleware/auth.js';
import { invalidateMenuCache } from '../services/catalog-cache.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { HttpError } from '../utils/httpError.js';

const router = Router();
const TIMEZONE = 'America/Bogota';
const DAY_MS = 24 * 60 * 60 * 1000;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const PENDING_STATUSES = ['nuevo', 'pendiente', 'confirmado'];
const PREPARING_STATUSES = ['en_preparacion', 'preparando', 'preparacion'];
const ORDER_STATUSES = ['nuevo', 'en_preparacion', 'listo', 'entregado', 'cancelado'];

router.use(authenticate, requireAdmin);

function bogotaDateKey(date) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));

  return `${values.year}-${values.month}-${values.day}`;
}

function startOfBogotaDay(date = new Date()) {
  return new Date(`${bogotaDateKey(date)}T05:00:00.000Z`);
}

function startOfRange(days) {
  return new Date(startOfBogotaDay().getTime() - (days - 1) * DAY_MS);
}

function startOfBogotaMonth() {
  const key = bogotaDateKey();
  return new Date(`${key.slice(0, 7)}-01T05:00:00.000Z`);
}

function parseRange(value, fallback, endOfDay = false) {
  if (typeof value === 'string' && DATE_PATTERN.test(value)) {
    const start = new Date(`${value}T05:00:00.000Z`);

    return endOfDay ? new Date(start.getTime() + DAY_MS - 1) : start;
  }

  return fallback;
}

function parseSearch(value) {
  return String(value || '').trim().slice(0, 80);
}

function searchPattern(value) {
  return new RegExp(String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
}

function inventoryStatus(product) {
  if (!product.stockEnabled) return 'Sin control';
  if (product.stock <= 0) return 'Agotado';
  if (product.stock <= product.lowStockThreshold) return 'Bajo';
  return 'Disponible';
}

function serializeInventory(product) {
  return {
    id: String(product._id),
    name: product.name,
    category: product.category,
    stockEnabled: Boolean(product.stockEnabled),
    stock: Number(product.stock) || 0,
    lowStockThreshold: Number(product.lowStockThreshold ?? 5),
    status: inventoryStatus({
      ...product,
      lowStockThreshold: Number(product.lowStockThreshold ?? 5)
    })
  };
}

function buildSeries(rows, days) {
  const totals = new Map(rows.map((row) => [row._id, row]));
  const start = startOfRange(days);
  const series = [];

  for (let index = 0; index < days; index += 1) {
    const date = new Date(start.getTime() + index * DAY_MS);
    const key = bogotaDateKey(date);
    const row = totals.get(key);

    series.push({
      date: key,
      total: Math.round(row?.total || 0),
      orders: row?.orders || 0
    });
  }

  return series;
}

router.get(
  '/overview',
  asyncHandler(async (_req, res) => {
    const today = startOfBogotaDay();
    const weekStart = startOfRange(7);

    const [
      salesToday,
      salesMonth,
      ordersToday,
      pendingOrders,
      preparingOrders,
      registeredCustomers,
      activeProducts,
      lowStockCount,
      lowStock,
      recentOrders,
      seriesRows
    ] = await Promise.all([
      Receipt.aggregate([
        { $match: { issuedAt: { $gte: today } } },
        {
          $group: {
            _id: null,
            total: { $sum: '$total' },
            count: { $sum: 1 }
          }
        }
      ]),
      Receipt.aggregate([
        { $match: { issuedAt: { $gte: startOfBogotaMonth() } } },
        {
          $group: {
            _id: null,
            total: { $sum: '$total' },
            count: { $sum: 1 }
          }
        }
      ]),
      Order.countDocuments({ createdAt: { $gte: today } }),
      Order.countDocuments({ status: { $in: PENDING_STATUSES } }),
      Order.countDocuments({ status: { $in: PREPARING_STATUSES } }),
      User.countDocuments({ role: 'customer', active: true }),
      Product.countDocuments({
        $or: [{ stockEnabled: { $ne: true } }, { stock: { $gt: 0 } }]
      }),
      Product.countDocuments({
        stockEnabled: true,
        $expr: { $lte: ['$stock', '$lowStockThreshold'] }
      }),
      Product.find({
        stockEnabled: true,
        $expr: { $lte: ['$stock', '$lowStockThreshold'] }
      })
        .sort({ stock: 1, name: 1 })
        .limit(6)
        .select('name category stock lowStockThreshold')
        .lean(),
      Order.find()
        .sort({ createdAt: -1 })
        .limit(6)
        .select('receiptNumber customerName phone items total deliveryType status createdAt')
        .lean(),
      Receipt.aggregate([
        { $match: { issuedAt: { $gte: weekStart } } },
        {
          $group: {
            _id: {
              $dateToString: {
                format: '%Y-%m-%d',
                date: '$issuedAt',
                timezone: TIMEZONE
              }
            },
            total: { $sum: '$total' },
            orders: { $sum: 1 }
          }
        },
        { $sort: { _id: 1 } }
      ])
    ]);

    const todayTotals = salesToday[0] || { total: 0, count: 0 };
    const monthTotals = salesMonth[0] || { total: 0, count: 0 };

    res.json({
      metrics: {
        salesToday: Math.round(todayTotals.total || 0),
        salesTodayCount: todayTotals.count || 0,
        salesMonth: Math.round(monthTotals.total || 0),
        salesMonthCount: monthTotals.count || 0,
        ordersToday,
        receiptsToday: todayTotals.count || 0,
        averageTicket: todayTotals.count
          ? Math.round((todayTotals.total || 0) / todayTotals.count)
          : 0,
        customersTotal: registeredCustomers,
        registeredCustomers,
        activeProducts,
        lowStock: lowStockCount,
        pendingOrders,
        preparingOrders
      },
      recentOrders: recentOrders.map((order) => ({
        _id: String(order._id),
        receiptNumber: order.receiptNumber || '',
        customerName: order.customerName,
        phone: order.phone,
        items: (order.items || []).map((item) => ({
          name: item.name,
          qty: item.qty
        })),
        total: order.total,
        deliveryType: order.deliveryType,
        status: order.status,
        createdAt: order.createdAt
      })),
      lowStock: lowStock.map((product) => ({
        id: String(product._id),
        name: product.name,
        category: product.category,
        stock: product.stock,
        lowStockThreshold: product.lowStockThreshold
      })),
      series: buildSeries(seriesRows, 7)
    });
  })
);

router.get(
  '/orders',
  asyncHandler(async (req, res) => {
    const status = String(req.query.status || '').trim();
    const search = parseSearch(req.query.q);
    const match = {};

    if (ORDER_STATUSES.includes(status)) {
      match.status = status;
    } else if (status === 'pendientes') {
      match.status = { $in: PENDING_STATUSES };
    } else if (status === 'preparando') {
      match.status = { $in: PREPARING_STATUSES };
    }

    if (search) {
      const rx = searchPattern(search);
      match.$or = [
        { receiptNumber: rx },
        { pickupCode: rx },
        { customerName: rx },
        { phone: rx },
        { address: rx },
        { neighborhood: rx }
      ];
    }

    const orders = await Order.find(match)
      .sort({ createdAt: -1 })
      .limit(120)
      .select(
        'receiptNumber pickupCode customerName phone items deliveryType neighborhood address status total createdAt'
      )
      .lean();

    res.json({
      count: orders.length,
      orders: orders.map((order) => ({
        _id: String(order._id),
        receiptNumber: order.receiptNumber || '',
        pickupCode: order.pickupCode || '',
        customerName: order.customerName,
        phone: order.phone,
        items: (order.items || []).map((item) => ({
          name: item.name,
          qty: item.qty
        })),
        deliveryType: order.deliveryType,
        neighborhood: order.neighborhood || '',
        address: order.address || '',
        status: order.status || 'nuevo',
        total: order.total,
        createdAt: order.createdAt
      }))
    });
  })
);

router.patch(
  '/orders/:id/status',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw new HttpError(404, 'Pedido no encontrado');
    }

    const status = String(req.body?.status || '').trim();

    if (!ORDER_STATUSES.includes(status)) {
      throw new HttpError(422, 'Estado de pedido inválido');
    }

    const order = await Order.findByIdAndUpdate(
      req.params.id,
      { status },
      { new: true, runValidators: true }
    )
      .select('receiptNumber status')
      .lean();

    if (!order) {
      throw new HttpError(404, 'Pedido no encontrado');
    }

    res.json({
      order: {
        _id: String(order._id),
        receiptNumber: order.receiptNumber || '',
        status: order.status
      },
      message: 'Estado del pedido actualizado'
    });
  })
);

router.get(
  '/users',
  asyncHandler(async (_req, res) => {
    const users = await User.find()
      .sort({ role: 1, createdAt: -1 })
      .select('name email role active createdAt')
      .lean();

    res.json({
      count: users.length,
      users: users.map((user) => ({
        id: String(user._id),
        name: user.name,
        email: user.email,
        role: user.role,
        active: Boolean(user.active),
        createdAt: user.createdAt
      }))
    });
  })
);

router.patch(
  '/users/:id/role',
  asyncHandler(async (req, res) => {
    const role =
      typeof req.body?.role === 'string'
        ? req.body.role.trim().toLowerCase()
        : '';

    if (!['admin', 'customer'].includes(role)) {
      throw new HttpError(400, 'Rol inválido');
    }

    if (!mongoose.isValidObjectId(req.params.id)) {
      throw new HttpError(404, 'Usuario no encontrado');
    }

    const user = await User.findById(req.params.id);

    if (!user) {
      throw new HttpError(404, 'Usuario no encontrado');
    }

    if (String(user._id) === String(req.user._id)) {
      throw new HttpError(400, 'No puedes cambiar tu propio rol');
    }

    if (user.role === 'admin' && role === 'customer') {
      const otherAdmins = await User.countDocuments({
        _id: { $ne: user._id },
        role: 'admin',
        active: true
      });

      if (otherAdmins === 0) {
        throw new HttpError(
          400,
          'Debe quedar al menos un administrador activo'
        );
      }
    }

    user.role = role;
    await user.save();

    res.json({
      message:
        role === 'admin'
          ? 'Usuario promovido a administrador'
          : 'Permisos de administrador retirados',
      user: {
        id: String(user._id),
        name: user.name,
        email: user.email,
        role: user.role,
        active: Boolean(user.active),
        createdAt: user.createdAt
      }
    });
  })
);

router.get(
  '/customers',
  asyncHandler(async (req, res) => {
    const search = parseSearch(req.query.q);
    const match = { phoneNormalized: { $nin: ['', null] } };

    if (search) {
      const rx = searchPattern(search);
      match.$or = [{ customerName: rx }, { phone: rx }, { phoneNormalized: rx }];
    }

    const [rows, registeredCustomers] = await Promise.all([
      Order.aggregate([
        { $match: match },
        { $sort: { createdAt: -1 } },
        {
          $group: {
            _id: '$phoneNormalized',
            customerName: { $first: '$customerName' },
            phone: { $first: '$phone' },
            orders: { $sum: 1 },
            totalSpent: { $sum: '$total' },
            lastOrderAt: { $max: '$createdAt' },
            lastDeliveryType: { $first: '$deliveryType' },
            lastNeighborhood: { $first: '$neighborhood' }
          }
        },
        { $sort: { lastOrderAt: -1 } },
        { $limit: 150 }
      ]),
      User.countDocuments({ role: 'customer', active: true })
    ]);

    res.json({
      count: rows.length,
      registeredCustomers,
      customers: rows.map((row) => ({
        phone: row.phone,
        phoneNormalized: row._id,
        name: row.customerName,
        orders: row.orders,
        totalSpent: Math.round(row.totalSpent || 0),
        lastOrderAt: row.lastOrderAt,
        lastDeliveryType: row.lastDeliveryType,
        lastNeighborhood: row.lastNeighborhood || ''
      }))
    });
  })
);

router.get(
  '/inventory',
  asyncHandler(async (_req, res) => {
    const products = await Product.find()
      .sort({ category: 1, name: 1 })
      .select('name category stockEnabled stock lowStockThreshold')
      .lean();
    const items = products.map(serializeInventory);

    res.json({
      count: items.length,
      lowStock: items.filter((item) => item.status === 'Agotado' || item.status === 'Bajo')
        .length,
      items
    });
  })
);

router.put(
  '/inventory/:id',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw new HttpError(404, 'Producto no encontrado');
    }

    const stockEnabled = Boolean(req.body?.stockEnabled);
    const stock = Math.max(0, Math.min(999999, Math.round(Number(req.body?.stock) || 0)));
    const lowStockThreshold = Math.max(
      0,
      Math.min(9999, Math.round(Number(req.body?.lowStockThreshold) || 0))
    );

    const product = await Product.findByIdAndUpdate(
      req.params.id,
      { stockEnabled, stock, lowStockThreshold },
      { new: true, runValidators: true }
    )
      .select('name category stockEnabled stock lowStockThreshold')
      .lean();

    if (!product) {
      throw new HttpError(404, 'Producto no encontrado');
    }

    invalidateMenuCache();

    res.json({
      item: serializeInventory(product),
      message: 'Inventario actualizado correctamente'
    });
  })
);

router.get(
  '/sales',
  asyncHandler(async (req, res) => {
    const now = new Date();
    const from = parseRange(req.query.from, startOfRange(30));
    const to = parseRange(req.query.to, now, true);
    const search = parseSearch(req.query.q);
    const match = { issuedAt: { $gte: from, $lte: to } };

    if (search) {
      const rx = searchPattern(search);
      match.$or = [
        { number: rx },
        { pickupCode: rx },
        { 'customer.name': rx },
        { 'customer.phone': rx }
      ];
    }

    const [totalsRows, sales] = await Promise.all([
      Receipt.aggregate([
        { $match: match },
        {
          $group: {
            _id: null,
            total: { $sum: '$total' },
            count: { $sum: 1 },
            average: { $avg: '$total' },
            paid: {
              $sum: {
                $cond: [{ $eq: ['$payment.status', 'PAGADO'] }, '$total', 0]
              }
            },
            pending: {
              $sum: {
                $cond: [{ $eq: ['$payment.status', 'PENDIENTE'] }, '$total', 0]
              }
            }
          }
        }
      ]),
      Receipt.find(match)
        .sort({ issuedAt: -1 })
        .limit(120)
        .select('number customer deliveryType pickupCode total payment issuedAt')
        .lean()
    ]);

    const totals = totalsRows[0] || {
      total: 0,
      count: 0,
      average: 0,
      paid: 0,
      pending: 0
    };

    res.json({
      from,
      to,
      totals: {
        total: Math.round(totals.total || 0),
        count: totals.count || 0,
        average: Math.round(totals.average || 0),
        paid: Math.round(totals.paid || 0),
        pending: Math.round(totals.pending || 0)
      },
      sales: sales.map((sale) => ({
        _id: String(sale._id),
        number: sale.number,
        customerName: sale.customer?.name || '',
        phone: sale.customer?.phone || '',
        deliveryType: sale.deliveryType,
        pickupCode: sale.pickupCode || '',
        total: sale.total,
        paymentMethod: sale.payment?.method || '',
        paymentStatus: sale.payment?.status || 'PENDIENTE',
        issuedAt: sale.issuedAt
      }))
    });
  })
);

router.get(
  '/reports',
  asyncHandler(async (req, res) => {
    const requestedDays = Math.round(Number(req.query.days) || 30);
    const days = [7, 30, 90, 365].includes(requestedDays) ? requestedDays : 30;
    const from = startOfRange(days);

    const rows = await Receipt.aggregate([
      { $match: { issuedAt: { $gte: from } } },
      {
        $facet: {
          totals: [
            {
              $group: {
                _id: null,
                total: { $sum: '$total' },
                count: { $sum: 1 },
                average: { $avg: '$total' }
              }
            }
          ],
          series: [
            {
              $group: {
                _id: {
                  $dateToString: {
                    format: '%Y-%m-%d',
                    date: '$issuedAt',
                    timezone: TIMEZONE
                  }
                },
                total: { $sum: '$total' },
                orders: { $sum: 1 }
              }
            },
            { $sort: { _id: 1 } }
          ],
          topProducts: [
            { $unwind: '$items' },
            {
              $group: {
                _id: '$items.name',
                qty: { $sum: '$items.qty' },
                total: { $sum: '$items.subtotal' }
              }
            },
            { $sort: { qty: -1, total: -1 } },
            { $limit: 8 }
          ],
          paymentMethods: [
            {
              $group: {
                _id: '$payment.method',
                total: { $sum: '$total' },
                count: { $sum: 1 }
              }
            },
            { $sort: { total: -1 } }
          ],
          deliveryTypes: [
            {
              $group: {
                _id: '$deliveryType',
                total: { $sum: '$total' },
                count: { $sum: 1 }
              }
            },
            { $sort: { total: -1 } }
          ]
        }
      }
    ]);

    const result = rows[0] || {};
    const totals = result.totals?.[0] || { total: 0, count: 0, average: 0 };

    res.json({
      days,
      from,
      to: new Date(),
      totals: {
        total: Math.round(totals.total || 0),
        count: totals.count || 0,
        average: Math.round(totals.average || 0)
      },
      series: buildSeries(result.series || [], days),
      topProducts: (result.topProducts || []).map((item) => ({
        name: item._id,
        qty: item.qty,
        total: Math.round(item.total || 0)
      })),
      paymentMethods: (result.paymentMethods || []).map((item) => ({
        name: item._id || 'Sin definir',
        total: Math.round(item.total || 0),
        count: item.count
      })),
      deliveryTypes: (result.deliveryTypes || []).map((item) => ({
        name: item._id === 'recoger' ? 'Recoger' : 'Domicilio',
        total: Math.round(item.total || 0),
        count: item.count
      }))
    });
  })
);

export default router;
