import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import dotenv from 'dotenv';
import { connectDB, dbStatus } from './config/db.js';
import { seedDatabase } from './data/seed.js';
import productsRouter from './routes/products.routes.js';
import ordersRouter from './routes/orders.routes.js';
import testimonialsRouter from './routes/testimonials.routes.js';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

const allowedOrigins = (process.env.CORS_ORIGIN || '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(helmet());
app.use(
  cors({
    origin: allowedOrigins.length > 0 ? allowedOrigins : true,
  })
);
app.use(express.json({ limit: '200kb' }));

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
    deliveryFee: Number(process.env.DELIVERY_FEE || 5000),
  });
});

app.use('/api/products', productsRouter);
app.use('/api/orders', ordersRouter);
app.use('/api/testimonials', testimonialsRouter);

app.use((_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: 'Error interno del servidor' });
});

async function start() {
  try {
    const connection = await connectDB();
    if (connection) {
      await seedDatabase();
    }
  } catch (err) {
    console.error(`Error conectando a MongoDB: ${err.message}`);
  }

  app.listen(PORT, () => {
    console.log(`ambrosia.BKND escuchando en el puerto ${PORT}`);
  });
}

start();
