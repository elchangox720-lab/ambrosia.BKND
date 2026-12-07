const DEFAULT_API_URL = 'https://graph.facebook.com';
const DEFAULT_API_VERSION = 'v23.0';
const DEFAULT_TEMPLATE_LANGUAGE = 'es_CO';

export class WhatsAppError extends Error {
  constructor(message, code, status = 502) {
    super(message);
    this.name = 'WhatsAppError';
    this.code = code;
    this.status = status;
  }
}

function getConfig() {
  return {
    apiUrl: (process.env.WHATSAPP_API_URL || DEFAULT_API_URL).replace(/\/+$/, ''),
    apiVersion: process.env.WHATSAPP_API_VERSION || DEFAULT_API_VERSION,
    phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID || '',
    token: process.env.WHATSAPP_TOKEN || '',
    recipient: String(process.env.WHATSAPP_NUMBER || '').replace(/\D/g, ''),
    templateName: process.env.WHATSAPP_TEMPLATE_NAME || '',
    templateLanguage: process.env.WHATSAPP_TEMPLATE_LANGUAGE || DEFAULT_TEMPLATE_LANGUAGE
  };
}

export function isWhatsAppConfigured() {
  const config = getConfig();
  return Boolean(config.token && config.phoneNumberId && config.recipient);
}

function formatCOP(value) {
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0
  }).format(Number(value) || 0);
}

function deliveryLabel(order) {
  return order.deliveryType === 'domicilio' ? 'Domicilio' : 'Recoger en el establecimiento';
}

function customizationSummary(item) {
  return (Array.isArray(item.customizations) ? item.customizations : [])
    .map((customization) => {
      const label = String(customization.name || '').trim();
      if (!label) return '';

      const group = String(customization.groupName || '').trim();
      const isRemoval = /quitar|ingrediente/i.test(group) || /^sin\b/i.test(label);
      const display = isRemoval ? label : `+ ${label}`;
      const extra = Number(customization.price) > 0
        ? ` (+ ${formatCOP(customization.price)})`
        : '';

      return `${display}${extra}`;
    })
    .filter(Boolean)
    .join(', ');
}

function sanitizeTemplateParam(value) {
  const text = String(value ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/ {2,}/g, ' ')
    .trim();

  return text.slice(0, 1024) || '-';
}

function formatScheduled(value) {
  if (!value) return '';
  return new Intl.DateTimeFormat('es-CO', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: process.env.BUSINESS_TIMEZONE || 'America/Bogota'
  }).format(new Date(value));
}

export function buildOrderMessage(order) {
  const lines = [];

  lines.push('*NUEVO PEDIDO - AMBROSIA*');
  lines.push('');
  lines.push(`*Pedido:* ${order.receiptNumber || 'Pendiente'}`);
  lines.push(`*Cliente:* ${order.customerName}`);
  if (order.phone) lines.push(`*Teléfono:* ${order.phone}`);
  lines.push(`*Entrega:* ${deliveryLabel(order)}`);

  if (order.deliveryType === 'domicilio') {
    if (order.neighborhood) lines.push(`*Barrio:* ${order.neighborhood}`);
    lines.push(`*Dirección:* ${order.address}`);
    if (order.references) lines.push(`*Referencias:* ${order.references}`);
  } else if (order.pickupCode) {
    lines.push(`*Código de recogida:* ${order.pickupCode}`);
    if (order.qrUrl) lines.push(`*QR:* ${order.qrUrl}`);
  }

  if (order.scheduledFor) {
    lines.push(`*Programado para:* ${formatScheduled(order.scheduledFor)}`);
  } else if (order.estimatedMin) {
    lines.push(`*Tiempo estimado:* ${order.estimatedMin}-${order.estimatedMax} min`);
  }

  if (order.paymentMethod) {
    lines.push(`*Forma de pago:* ${order.paymentMethod}`);
  }

  lines.push('');
  lines.push('*Productos:*');

  for (const item of order.items || []) {
    lines.push(`• ${item.qty} x ${item.name} — ${formatCOP(item.price * item.qty)}`);
    const customizations = customizationSummary(item);
    if (customizations) lines.push(`   ${customizations}`);
    if (item.notes) lines.push(`   Nota: ${item.notes}`);
  }

  lines.push('');
  lines.push(`*Subtotal:* ${formatCOP(order.subtotal)}`);
  if (order.deliveryType === 'domicilio') {
    lines.push(
      Number(order.deliveryFee) > 0
        ? `*Domicilio:* ${formatCOP(order.deliveryFee)}`
        : '*Domicilio:* Gratis'
    );
  }
  lines.push(`*TOTAL:* ${formatCOP(order.total)}`);

  if (order.notes) {
    lines.push('');
    lines.push(`*Observaciones:* ${order.notes}`);
  }

  lines.push('');
  lines.push('_Pedido generado desde la página web._');

  return lines.join('\n').slice(0, 4096);
}

export function buildOrderTemplateParams(order) {
  const products = (order.items || [])
    .map((item) => {
      const customizations = customizationSummary(item);
      const details = [customizations, item.notes ? `nota: ${item.notes}` : '']
        .filter(Boolean)
        .join('; ');

      return `${item.qty} x ${item.name}${details ? ` [${details}]` : ''} (${formatCOP(
        item.price * item.qty
      )})`;
    })
    .join(' | ');

  return [
    order.customerName,
    order.phone || 'No indicado',
    deliveryLabel(order),
    order.deliveryType === 'domicilio' ? order.address : 'No aplica',
    products || 'Sin productos',
    formatCOP(order.total),
    order.notes || 'Sin observaciones'
  ].map(sanitizeTemplateParam);
}

function assertWhatsAppConfigured(config) {
  if (!config.token || !config.phoneNumberId) {
    throw new WhatsAppError(
      'El envío por WhatsApp no está configurado en el servidor',
      'not_configured',
      503
    );
  }
}

function resolveRecipient(to, config) {
  const recipient = String(to || config.recipient).replace(/\D/g, '');

  if (!recipient) {
    throw new WhatsAppError(
      'No hay un número de WhatsApp configurado para recibir pedidos',
      'not_configured',
      503
    );
  }

  return recipient;
}

async function postMessage(payload, config, mode) {
  const url = `${config.apiUrl}/${config.apiVersion}/${config.phoneNumberId}/messages`;
  let response;

  try {
    response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15000)
    });
  } catch (error) {
    throw new WhatsAppError(
      `No se pudo conectar con WhatsApp: ${error.message}`,
      'network_error',
      502
    );
  }

  let data = null;

  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    const detail = data?.error?.message || `WhatsApp respondió con ${response.status}`;
    throw new WhatsAppError(detail, 'send_failed', 502);
  }

  return {
    id: data?.messages?.[0]?.id || '',
    recipient: payload.to,
    mode
  };
}

export async function sendWhatsAppMessage(text, { to } = {}) {
  const config = getConfig();
  assertWhatsAppConfigured(config);

  const recipient = resolveRecipient(to, config);
  const body = String(text || '').trim();

  if (!body) {
    throw new WhatsAppError('El mensaje de WhatsApp está vacío', 'empty_message', 400);
  }

  return postMessage(
    {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: recipient,
      type: 'text',
      text: {
        preview_url: false,
        body: body.slice(0, 4096)
      }
    },
    config,
    'text'
  );
}

export async function sendWhatsAppTemplate(params, { to } = {}) {
  const config = getConfig();
  assertWhatsAppConfigured(config);

  if (!config.templateName) {
    throw new WhatsAppError(
      'La plantilla de WhatsApp no está configurada en el servidor',
      'template_not_configured',
      503
    );
  }

  const recipient = resolveRecipient(to, config);
  const parameters = (params || []).map((value) => ({
    type: 'text',
    text: sanitizeTemplateParam(value)
  }));

  return postMessage(
    {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: recipient,
      type: 'template',
      template: {
        name: config.templateName,
        language: {
          code: config.templateLanguage
        },
        components: [
          {
            type: 'body',
            parameters
          }
        ]
      }
    },
    config,
    'template'
  );
}

export async function sendWhatsAppOrder(order) {
  const config = getConfig();

  if (config.templateName) {
    return sendWhatsAppTemplate(buildOrderTemplateParams(order));
  }

  return sendWhatsAppMessage(buildOrderMessage(order));
}
