import { Router } from 'express';
import {
  isWhatsAppConfigured,
  sendWhatsAppOrder
} from '../services/whatsapp.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router();
const SETUP_KEY = process.env.SETUP_ADMIN_KEY || '';
const API_VERSION = process.env.WHATSAPP_API_VERSION || 'v23.0';
const WABA_ID = process.env.WHATSAPP_BUSINESS_ACCOUNT_ID || '2265381944378857';
const TEMPLATE_NAME = 'pedido_web_ambrosia';

const TEMPLATE_BODY =
  'Nuevo pedido recibido desde la página web de Ambrosia Club Coffee. A continuación se presentan los datos registrados por el cliente para preparar y coordinar la entrega del pedido.\n\n' +
  'Cliente: {{1}}\n' +
  'Teléfono de contacto: {{2}}\n' +
  'Tipo de entrega seleccionado: {{3}}\n' +
  'Dirección de domicilio o punto de recogida: {{4}}\n' +
  'Productos, cantidades y personalizaciones: {{5}}\n' +
  'Valor total del pedido: {{6}}\n' +
  'Observaciones adicionales: {{7}}\n\n' +
  'Por favor revisa la información anterior y confirma el pedido en el panel administrativo. Si necesitas aclarar algún detalle con el cliente, utiliza el número de contacto registrado. Este mensaje fue generado automáticamente por la tienda en línea de Ambrosia Club Coffee.';

const TEMPLATE_SAMPLE = [
  'María López',
  '3001234567',
  'Domicilio',
  'Calle 10 #20-30, Barrio Centro',
  '2 x Café Latte [sin azúcar] ($24000)',
  '$29000',
  'Sin observaciones'
];

function requireSetup(req, res, next) {
  if (!SETUP_KEY || req.get('x-setup-key') !== SETUP_KEY) {
    return res.status(404).json({ error: 'No encontrado' });
  }
  next();
}

async function graphRequest(path, options = {}) {
  const token = process.env.WHATSAPP_TOKEN || '';
  const response = await fetch(`https://graph.facebook.com/${API_VERSION}/${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(options.headers || {})
    },
    signal: AbortSignal.timeout(20000)
  });
  const data = await response.json().catch(() => null);
  return { ok: response.ok, status: response.status, data };
}

router.use(requireSetup);

router.get(
  '/whatsapp/status',
  asyncHandler(async (req, res) => {
    const name = String(req.query.name || TEMPLATE_NAME);
    const result = await graphRequest(
      `${WABA_ID}/message_templates?name=${encodeURIComponent(name)}&fields=id,name,status,language,category,rejected_reason`
    );
    res.status(result.ok ? 200 : 502).json({
      configured: isWhatsAppConfigured(),
      graphStatus: result.status,
      templates: (result.data?.data || []).map((item) => ({
        id: item.id,
        name: item.name,
        status: item.status,
        language: item.language,
        category: item.category,
        rejectedReason: item.rejected_reason
      })),
      error: result.data?.error?.message || ''
    });
  })
);

router.post(
  '/whatsapp/template',
  asyncHandler(async (_req, res) => {
    const result = await graphRequest(`${WABA_ID}/message_templates`, {
      method: 'POST',
      body: JSON.stringify({
        name: TEMPLATE_NAME,
        language: 'es_CO',
        category: 'UTILITY',
        components: [
          {
            type: 'BODY',
            text: TEMPLATE_BODY,
            example: { body_text: [TEMPLATE_SAMPLE] }
          }
        ]
      })
    });
    res.status(result.ok ? 200 : 502).json({
      graphStatus: result.status,
      templateId: result.data?.id || '',
      name: TEMPLATE_NAME,
      status: result.data?.status || '',
      category: result.data?.category || '',
      error: result.data?.error?.message || '',
      errorCode: result.data?.error?.code || null,
      errorSubcode: result.data?.error?.error_subcode || null
    });
  })
);

router.post(
  '/whatsapp/test',
  asyncHandler(async (_req, res) => {
    if (!isWhatsAppConfigured()) {
      return res.status(503).json({ ok: false, error: 'WhatsApp no está configurado' });
    }

    const fakeOrder = {
      receiptNumber: 'PRUEBA-TECNICA',
      customerName: 'Prueba técnica Ambrosia',
      phone: '3000000000',
      deliveryType: 'recoger',
      pickupCode: 'TEST',
      items: [{ qty: 1, name: 'Salchipapa mexicana', price: 15000, customizations: [], notes: '' }],
      subtotal: 15000,
      deliveryFee: 0,
      total: 15000,
      paymentMethod: 'Efectivo',
      notes: 'Mensaje de prueba técnica; no corresponde a un pedido real.'
    };

    try {
      const sent = await sendWhatsAppOrder(fakeOrder);
      res.json({ ok: true, mode: sent.mode, messageId: sent.id, recipient: sent.recipient.slice(-4) });
    } catch (error) {
      res.status(502).json({ ok: false, error: error.message, code: error.code || '' });
    }
  })
);

export default router;
