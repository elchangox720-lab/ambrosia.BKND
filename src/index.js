import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { connectDB, dbStatus } from './config/db.js';
import { seedDatabase } from './data/seed.js';
import { ensureAdmin } from './services/admin.service.js';
import authRouter from './routes/auth.routes.js';
import productsRouter from './routes/products.routes.js';
import extrasRouter from './routes/extras.routes.js';
import ordersRouter from './routes/orders.routes.js';
import deliveryRouter from './routes/delivery.routes.js';
import receiptsRouter from './routes/receipts.routes.js';
import adminRouter from './routes/admin.routes.js';
import testimonialsRouter from './routes/testimonials.routes.js';
import setupRouter from './routes/setup.routes.js';
import { errorHandler, notFound } from './middleware/error.js';

const app = express();
const PORT = process.env.PORT || 3000;

const allowedOrigins = (process.env.CORS_ORIGIN || '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(helmet({ crossOriginResourcePolicy: false }));
app.use(
  cors({
    origin: allowedOrigins.length > 0 ? allowedOrigins : true
  })
);
app.use(express.json({ limit: '8mb' }));

app.get('/', (_req, res) => {
  res.json({ name: 'ambrosia.BKND', message: 'API Ambrosia funcionando' });
});

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', uptime: process.uptime(), db: dbStatus() });
});

app.get('/api/config', (_req, res) => {
  res.json({
    restaurant: 'Ambrosia',
    whatsappNumber: process.env.WHATSAPP_NUMBER || '',
    deliveryFee: Number(process.env.DELIVERY_FEE || 5000)
  });
});

app.use('/api/auth', authRouter);
app.use('/api/products', productsRouter);
app.use('/api/extras', extrasRouter);
app.use('/api/orders', ordersRouter);
app.use('/api/delivery', deliveryRouter);
app.use('/api/receipts', receiptsRouter);
app.use('/api/admin', adminRouter);
app.use('/api/testimonials', testimonialsRouter);
app.use('/api/setup', setupRouter);

app.use(notFound);
app.use(errorHandler);

async function start() {
  try {
    if (!process.env.JWT_SECRET) {
      throw new Error('JWT_SECRET no está definida en las variables de entorno');
    }

    const connection = await connectDB();

    if (connection) {
      await ensureAdmin();
      await seedDatabase();
    }
  } catch (err) {
    console.error(`Error iniciando la aplicación: ${err.message}`);
    process.exit(1);
  }

  app.listen(PORT, () => {
    console.log(`ambrosia.BKND escuchando en el puerto ${PORT}`);
  });
}

start();
