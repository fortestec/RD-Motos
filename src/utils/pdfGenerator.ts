import { jsPDF } from 'jspdf';
import { LOGO_PATH, type Quote, type ServiceOrder, type WorkshopSettings, SERVICE_ORDER_STATUS_LABELS } from '../types/workshop';
import { formatBRL, formatDateBR } from './formatters';

async function loadLogoDataUrl(): Promise<string | null> {
  try {
    const res = await fetch(LOGO_PATH);
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

export interface GeneratedPdfResult {
  blob: Blob;
  filename: string;
  download: () => void;
  shareFile: (title: string, text: string) => Promise<'shared' | 'downloaded'>;
}

function createPdfActions(doc: jsPDF, filename: string): GeneratedPdfResult {
  const blob = doc.output('blob');

  const download = () => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const shareFile = async (title: string, text: string): Promise<'shared' | 'downloaded'> => {
    const file = new File([blob], filename, { type: 'application/pdf' });
    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function' &&
      typeof navigator.canShare === 'function' &&
      navigator.canShare({ files: [file] })
    ) {
      try {
        await navigator.share({
          title,
          text,
          files: [file],
        });
        return 'shared';
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') {
          return 'shared';
        }
      }
    }
    download();
    return 'downloaded';
  };

  return { blob, filename, download, shareFile };
}

function drawHeader(
  doc: jsPDF,
  logoDataUrl: string | null,
  settings: WorkshopSettings | null,
  docLabel: string,
  docCode: string,
  dateLabel: string
) {
  // Cabeçalho escuro industrial RD Motos
  doc.setFillColor(17, 19, 21);
  doc.rect(0, 0, 210, 36, 'F');

  // Faixa laranja inferior do cabeçalho
  doc.setFillColor(234, 88, 12);
  doc.rect(0, 36, 210, 1.5, 'F');

  if (logoDataUrl) {
    try {
      doc.addImage(logoDataUrl, 'PNG', 12, 4, 28, 28);
    } catch {
      // Fallback caso imagem falhe
    }
  }

  const textX = logoDataUrl ? 45 : 14;
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text(settings?.workshopName || 'RD Motos — Oficina Especializada', textX, 14);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(203, 213, 225);
  const contactLine = [settings?.phone, settings?.cnpj ? `CNPJ: ${settings.cnpj}` : '']
    .filter(Boolean)
    .join('  |  ');
  if (contactLine) {
    doc.text(contactLine, textX, 20.5);
  }
  if (settings?.address) {
    doc.text(doc.splitTextToSize(settings.address, 98), textX, 26);
  }

  // Bloco direito: Tipo e Código do Documento
  doc.setTextColor(251, 146, 60);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text(docLabel.toUpperCase(), 196, 12, { align: 'right' });

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(16);
  doc.text(docCode, 196, 20, { align: 'right' });

  doc.setTextColor(203, 213, 225);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(dateLabel, 196, 26.5, { align: 'right' });
}

function drawItemsTable(
  doc: jsPDF,
  startY: number,
  items: Quote['items'],
  subtotal: number,
  discount: number,
  total: number
): number {
  let y = startY;

  // Cabeçalho da tabela
  doc.setFillColor(241, 245, 249);
  doc.rect(14, y, 182, 8, 'F');
  doc.setDrawColor(203, 213, 225);
  doc.line(14, y, 196, y);
  doc.line(14, y + 8, 196, y + 8);

  doc.setTextColor(51, 65, 85);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('DESCRIÇÃO', 17, y + 5.3);
  doc.text('TIPO', 112, y + 5.3);
  doc.text('QTD', 135, y + 5.3, { align: 'right' });
  doc.text('UNITÁRIO', 165, y + 5.3, { align: 'right' });
  doc.text('TOTAL', 193, y + 5.3, { align: 'right' });
  y += 8;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);

  if (items.length === 0) {
    doc.setTextColor(100, 116, 139);
    doc.text('Nenhum item ou serviço lançado.', 17, y + 7);
    y += 12;
  } else {
    items.forEach((item, idx) => {
      if (y > 255) {
        doc.addPage();
        y = 20;
      }

      const nameLines = doc.splitTextToSize(item.name, 88);
      const rowHeight = Math.max(8, nameLines.length * 4.5 + 3.5);

      if (idx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(14, y, 182, rowHeight, 'F');
      }

      doc.setTextColor(15, 23, 42);
      doc.text(nameLines, 17, y + 5.2);
      doc.setTextColor(71, 85, 105);
      doc.text(item.type === 'peca' ? 'Peça' : 'Serviço', 112, y + 5.2);
      doc.setTextColor(15, 23, 42);
      doc.text(String(item.quantity), 135, y + 5.2, { align: 'right' });
      doc.text(formatBRL(item.unitPrice), 165, y + 5.2, { align: 'right' });
      doc.setFont('helvetica', 'bold');
      doc.text(formatBRL(item.quantity * item.unitPrice), 193, y + 5.2, { align: 'right' });
      doc.setFont('helvetica', 'normal');

      doc.setDrawColor(226, 232, 240);
      doc.line(14, y + rowHeight, 196, y + rowHeight);
      y += rowHeight;
    });
  }

  // Totais
  y += 4;
  if (y > 255) {
    doc.addPage();
    y = 20;
  }

  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text('Subtotal:', 160, y + 5, { align: 'right' });
  doc.setTextColor(15, 23, 42);
  doc.text(formatBRL(subtotal), 193, y + 5, { align: 'right' });
  y += 6;

  if (discount > 0) {
    doc.setTextColor(220, 38, 38);
    doc.text('Desconto:', 160, y + 5, { align: 'right' });
    doc.text(`-${formatBRL(discount)}`, 193, y + 5, { align: 'right' });
    y += 6;
  }

  doc.setFillColor(17, 19, 21);
  doc.rect(128, y + 1, 68, 10, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('TOTAL:', 133, y + 7.5);
  doc.setTextColor(251, 146, 60);
  doc.text(formatBRL(total), 193, y + 7.5, { align: 'right' });

  return y + 16;
}

export async function generateQuotePdf(
  quote: Quote,
  settings: WorkshopSettings | null
): Promise<GeneratedPdfResult> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const logoDataUrl = await loadLogoDataUrl();

  drawHeader(
    doc,
    logoDataUrl,
    settings,
    'Orçamento',
    quote.code,
    `Emitido em ${formatDateBR(quote.createdAt)} · Validade: ${quote.validityDays} dias`
  );

  // Bloco Cliente & Motocicleta
  let y = 45;
  doc.setDrawColor(226, 232, 240);
  doc.setFillColor(248, 250, 252);
  doc.rect(14, y, 182, 26, 'FD');

  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text('DADOS DO CLIENTE', 18, y + 5.5);
  doc.text('DADOS DA MOTOCICLETA', 108, y + 5.5);

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text(quote.customerName, 18, y + 12);
  doc.text(quote.motoModel, 108, y + 12);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(`WhatsApp: ${quote.customerPhone || 'Não informado'}`, 18, y + 18);
  doc.text(`Status: ${quote.status}`, 18, y + 23);

  doc.text(`Placa: ${quote.motoPlate ? quote.motoPlate.toUpperCase() : '—'}`, 108, y + 18);
  doc.text(`Ano / KM: ${quote.motoYearKm || '—'}`, 108, y + 23);

  y += 32;

  y = drawItemsTable(doc, y, quote.items, quote.subtotal, quote.discount, quote.total);

  // Condições, Observações e Garantia
  if (quote.paymentTerms) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text('Condições de Pagamento:', 14, y);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text(quote.paymentTerms, 56, y);
    y += 7;
  }

  if (quote.notes) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text('Observações / Diagnóstico:', 14, y);
    y += 5;
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    const noteLines = doc.splitTextToSize(quote.notes, 182);
    doc.text(noteLines, 14, y);
    y += noteLines.length * 4.5 + 4;
  }

  const warranty = settings?.warrantyText;
  if (warranty) {
    if (y > 255) {
      doc.addPage();
      y = 20;
    }
    doc.setDrawColor(226, 232, 240);
    doc.line(14, y, 196, y);
    y += 5;
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    const warrantyLines = doc.splitTextToSize(warranty, 182);
    doc.text(warrantyLines, 14, y);
  }

  // Rodapé de assinatura
  doc.setDrawColor(148, 163, 184);
  doc.line(14, 275, 92, 275);
  doc.line(118, 275, 196, 275);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text('Assinatura do Cliente (Aprovação)', 53, 280, { align: 'center' });
  doc.text(settings?.workshopName || 'RD Motos', 157, 280, { align: 'center' });

  const safeCode = quote.code.replace(/[^a-zA-Z0-9_-]/g, '');
  return createPdfActions(doc, `Orcamento-RD-Motos-${safeCode}.pdf`);
}

export async function generateServiceOrderPdf(
  order: ServiceOrder,
  settings: WorkshopSettings | null
): Promise<GeneratedPdfResult> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const logoDataUrl = await loadLogoDataUrl();

  drawHeader(
    doc,
    logoDataUrl,
    settings,
    'Ordem de Serviço',
    order.code,
    `Entrada: ${formatDateBR(order.createdAt)} · Status: ${SERVICE_ORDER_STATUS_LABELS[order.status]}`
  );

  let y = 45;
  doc.setDrawColor(226, 232, 240);
  doc.setFillColor(248, 250, 252);
  doc.rect(14, y, 182, 31, 'FD');

  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text('CLIENTE & ATENDIMENTO', 18, y + 5.5);
  doc.text('MOTOCICLETA & OFICINA', 108, y + 5.5);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(10);
  doc.text(order.customerName, 18, y + 12);
  doc.text(order.motoModel, 108, y + 12);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(`WhatsApp: ${order.customerPhone || '—'}`, 18, y + 18);
  doc.text(`Pagamento: ${order.paymentStatus}`, 18, y + 23);
  doc.text(`Previsão: ${order.estimatedDelivery || 'A combinar'}`, 18, y + 28);

  doc.text(`Placa: ${order.motoPlate ? order.motoPlate.toUpperCase() : '—'}`, 108, y + 18);
  doc.text(`Quilometragem: ${order.motoKm || '—'}`, 108, y + 23);
  doc.text(`Mecânico: ${order.mechanicName || 'Equipe RD Motos'}`, 108, y + 28);

  y += 37;

  if (order.reportedIssue) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text('Defeito / Solicitação Relatada:', 14, y);
    y += 4.5;
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    const lines = doc.splitTextToSize(order.reportedIssue, 182);
    doc.text(lines, 14, y);
    y += lines.length * 4.5 + 3;
  }

  if (order.checklist) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text('Checklist de Entrada:', 14, y);
    y += 4.5;
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    const lines = doc.splitTextToSize(order.checklist, 182);
    doc.text(lines, 14, y);
    y += lines.length * 4.5 + 4;
  }

  const subtotal = order.items.reduce((acc, item) => acc + item.quantity * item.unitPrice, 0);
  y = drawItemsTable(doc, y, order.items, subtotal, order.discount, order.total);

  if (order.technicalNotes) {
    if (y > 245) {
      doc.addPage();
      y = 20;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text('Laudo Técnico / Serviço Executado:', 14, y);
    y += 4.5;
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    const lines = doc.splitTextToSize(order.technicalNotes, 182);
    doc.text(lines, 14, y);
  }

  doc.setDrawColor(148, 163, 184);
  doc.line(14, 275, 92, 275);
  doc.line(118, 275, 196, 275);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text('Assinatura do Cliente', 53, 280, { align: 'center' });
  doc.text(settings?.workshopName || 'RD Motos', 157, 280, { align: 'center' });

  const safeCode = order.code.replace(/[^a-zA-Z0-9_-]/g, '');
  return createPdfActions(doc, `OS-RD-Motos-${safeCode}.pdf`);
}
