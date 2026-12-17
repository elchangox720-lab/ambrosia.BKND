import { Router } from 'express';
import { isWhatsAppConfigured } from '../services/whatsapp.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router();
const SETUP_KEY = process.env.SETUP_ADMIN_KEY || '';
const API_VERSION = process.env.WHATSAPP_API_VERSION || 'v23.0';

function requireSetup(req, res, next) {
  if (!SETUP_KEY || req.get('x-setup-key') !== SETUP_KEY) {
    return res.status(404).json({ error: 'No encontrado' });
  }
  next();
}

async function graphGet(path) {
  const token = process.env.WHATSAPP_TOKEN || '';
  const response = await fetch(`https://graph.facebook.com/${API_VERSION}/${path}`, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(20000)
  });
  const data = await response.json().catch(() => null);
  return { ok: response.ok, status: response.status, data };
}

router.use(requireSetup);

router.get(
  '/whatsapp/phone',
  asyncHandler(async (_req, res) => {
    const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID || '';
    const result = await graphGet(
      `${phoneNumberId}?fields=display_phone_number,verified_name,code_verification_status,quality_rating,platform_type`
    );
    res.status(result.ok ? 200 : 502).json({
      configured: isWhatsAppConfigured(),
      phoneNumberId,
      recipient: String(process.env.WHATSAPP_NUMBER || '').replace(/\D/g, ''),
      graphStatus: result.status,
      sender: result.data || null
    });
  })
);

router.get(
  '/whatsapp/template',
  asyncHandler(async (_req, res) => {
    const wabaId = process.env.WHATSAPP_BUSINESS_ACCOUNT_ID || '2265381944378857';
    const result = await graphGet(
      `${wabaId}/message_templates?name=pedido_web_ambrosia&fields=id,name,status,language,category,rejected_reason`
    );
    res.status(result.ok ? 200 : 502).json({
      graphStatus: result.status,
      templates: (result.data?.data || []).map((item) => ({
        id: item.id,
        name: item.name,
        status: item.status,
        rejectedReason: item.rejected_reason
      }))
    });
  })
);

export default router;
