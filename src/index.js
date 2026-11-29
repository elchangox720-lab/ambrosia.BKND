import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import dotenv from 'dotenv';
import { connectDB, dbStatus } from './config/db.js';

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
app.use(express.json());

app.get('/', (_req, res) => {
  res.json({ name: 'ambrosia.BKND', message: 'API Ambrosia funcionando' });
});

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    uptime: process.uptime(),
    db: dbStatus(),
  });
});

app.use((_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

async function start() {
  try {
    await connectDB();
  } catch (err) {
    console.error(`Error conectando a MongoDB: ${err.message}`);
  }

  app.listen(PORT, () => {
    console.log(`ambrosia.BKND escuchando en el puerto ${PORT}`);
  });
}

start();
