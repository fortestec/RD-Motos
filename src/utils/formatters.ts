import type { Timestamp } from 'firebase/firestore';
import type { Quote, ServiceOrder, WorkshopSettings } from '../types/workshop';
import { SERVICE_ORDER_STATUS_LABELS } from '../types/workshop';

export function formatBRL(value: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(value || 0);
}

export function formatDateBR(ts?: Timestamp | Date | null): string {
  if (!ts) return '—';
  const date = ts instanceof Date ? ts : typeof ts.toDate === 'function' ? ts.toDate() : new Date();
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date);
}

export function formatDateTimeBR(ts?: Timestamp | Date | null): string {
  if (!ts) return '—';
  const date = ts instanceof Date ? ts : typeof ts.toDate === 'function' ? ts.toDate() : new Date();
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function extractPhoneDigits(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('55') && digits.length >= 12) return digits;
  return `55${digits}`;
}

export function buildWhatsAppUrl(phone: string, text: string): string {
  const cleanPhone = extractPhoneDigits(phone);
  const encoded = encodeURIComponent(text);
  if (cleanPhone) {
    return `https://wa.me/${cleanPhone}?text=${encoded}`;
  }
  return `https://wa.me/?text=${encoded}`;
}

export function buildQuoteWhatsAppText(
  quote: Quote,
  settings: WorkshopSettings | null
): string {
  const workshopName = settings?.workshopName || 'RD Motos — Oficina Especializada';
  const workshopPhone = settings?.phone ? `\nTelefone/WhatsApp: ${settings.phone}` : '';
  const workshopAddress = settings?.address ? `\nEndereço: ${settings.address}` : '';

  const parts = quote.items.filter((i) => i.type === 'peca');
  const services = quote.items.filter((i) => i.type === 'servico');

  const lines: string[] = [
    `*${workshopName}*`,
    `*ORÇAMENTO ${quote.code}*`,
    `Data: ${formatDateBR(quote.createdAt)} | Validade: ${quote.validityDays} dias`,
    '',
    `*Cliente:* ${quote.customerName}`,
    `*Moto:* ${quote.motoModel}${quote.motoPlate ? ` | Placa: ${quote.motoPlate.toUpperCase()}` : ''}${quote.motoYearKm ? ` | ${quote.motoYearKm}` : ''}`,
    '',
  ];

  if (parts.length > 0) {
    lines.push('*Peças e Materiais:*');
    parts.forEach((item) => {
      const lineTotal = item.quantity * item.unitPrice;
      lines.push(
        `- ${item.quantity}x ${item.name}: ${formatBRL(lineTotal)} (${formatBRL(item.unitPrice)} un.)`
      );
    });
    lines.push('');
  }

  if (services.length > 0) {
    lines.push('*Serviços / Mão de Obra:*');
    services.forEach((item) => {
      const lineTotal = item.quantity * item.unitPrice;
      lines.push(`- ${item.quantity}x ${item.name}: ${formatBRL(lineTotal)}`);
    });
    lines.push('');
  }

  lines.push(`Subtotal: ${formatBRL(quote.subtotal)}`);
  if (quote.discount > 0) {
    lines.push(`Desconto: -${formatBRL(quote.discount)}`);
  }
  lines.push(`*TOTAL DO ORÇAMENTO: ${formatBRL(quote.total)}*`);

  if (quote.paymentTerms) {
    lines.push(`Pagamento: ${quote.paymentTerms}`);
  }
  if (quote.notes) {
    lines.push('', `*Observações:* ${quote.notes}`);
  }
  if (settings?.warrantyText) {
    lines.push('', `_${settings.warrantyText}_`);
  }

  lines.push('', 'Posso confirmar a execução do serviço?', `${workshopName}${workshopPhone}${workshopAddress}`);

  return lines.join('\n');
}

export function buildServiceOrderWhatsAppText(
  order: ServiceOrder,
  settings: WorkshopSettings | null
): string {
  const workshopName = settings?.workshopName || 'RD Motos — Oficina Especializada';
  const statusLabel = SERVICE_ORDER_STATUS_LABELS[order.status];

  const lines: string[] = [
    `*${workshopName}*`,
    `*ORDEM DE SERVIÇO ${order.code}*`,
    `Status atual: *${statusLabel}*`,
    '',
    `Olá, *${order.customerName}*! Segue a atualização da sua moto:`,
    `*Moto:* ${order.motoModel}${order.motoPlate ? ` | Placa: ${order.motoPlate.toUpperCase()}` : ''}`,
  ];

  if (order.status === 'Pronta') {
    lines.push('', 'Sua motocicleta está *pronta para retirada* na oficina.');
  } else if (order.estimatedDelivery) {
    lines.push(`Previsão de entrega: ${order.estimatedDelivery}`);
  }

  if (order.items.length > 0) {
    lines.push('', '*Resumo de Peças e Serviços:*');
    order.items.forEach((item) => {
      lines.push(`- ${item.quantity}x ${item.name}: ${formatBRL(item.quantity * item.unitPrice)}`);
    });
  }

  if (order.discount > 0) {
    lines.push(`Desconto: -${formatBRL(order.discount)}`);
  }
  lines.push(`*Total: ${formatBRL(order.total)}* (${order.paymentStatus})`);

  if (order.technicalNotes) {
    lines.push('', `*Serviço executado:* ${order.technicalNotes}`);
  }
  if (settings?.address) {
    lines.push('', `Endereço: ${settings.address}`);
  }

  return lines.join('\n');
}
