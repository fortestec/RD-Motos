import type { Timestamp } from 'firebase/firestore';

export const LOGO_PATH = '/assets/aistudio/image_7e20964c.png';

export const INVENTORY_CATEGORIES = [
  { value: 'Pecas', label: 'Peças Gerais' },
  { value: 'Oleos', label: 'Óleos e Lubrificantes' },
  { value: 'Pneus', label: 'Pneus e Câmaras' },
  { value: 'Freios', label: 'Freios' },
  { value: 'Transmissao', label: 'Relação e Transmissão' },
  { value: 'Eletrica', label: 'Elétrica e Bateria' },
  { value: 'Motor', label: 'Motor' },
  { value: 'Acessorios', label: 'Acessórios' },
  { value: 'Outros', label: 'Outros' },
] as const;

export type InventoryCategory = (typeof INVENTORY_CATEGORIES)[number]['value'];

export const QUOTE_STATUSES = ['Rascunho', 'Enviado', 'Aprovado', 'Recusado'] as const;
export type QuoteStatus = (typeof QUOTE_STATUSES)[number];

export const SERVICE_ORDER_STATUSES = [
  'Aberta',
  'Em Servico',
  'Aguardando Peca',
  'Pronta',
  'Entregue',
] as const;
export type ServiceOrderStatus = (typeof SERVICE_ORDER_STATUSES)[number];

export const SERVICE_ORDER_STATUS_LABELS: Record<ServiceOrderStatus, string> = {
  Aberta: 'Aberta',
  'Em Servico': 'Em Serviço',
  'Aguardando Peca': 'Aguardando Peça',
  Pronta: 'Pronta p/ Retirada',
  Entregue: 'Entregue',
};

export type PaymentStatus = 'Pendente' | 'Pago';

export type LineItemType = 'peca' | 'servico';

export interface LineItem {
  id: string;
  name: string;
  type: LineItemType;
  quantity: number;
  unitPrice: number;
  inventoryItemId: string;
}

export interface WorkshopSettings {
  ownerId: string;
  workshopName: string;
  phone: string;
  address: string;
  cnpj: string;
  warrantyText: string;
  defaultValidityDays: number;
  nextQuoteSeq: number;
  nextOrderSeq: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface InventoryItem {
  id: string;
  ownerId: string;
  name: string;
  sku: string;
  category: InventoryCategory;
  brand: string;
  compatibility: string;
  location: string;
  quantity: number;
  minQuantity: number;
  costPrice: number;
  salePrice: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface Quote {
  id: string;
  ownerId: string;
  code: string;
  customerName: string;
  customerPhone: string;
  motoModel: string;
  motoPlate: string;
  motoYearKm: string;
  status: QuoteStatus;
  items: LineItem[];
  discount: number;
  subtotal: number;
  total: number;
  validityDays: number;
  paymentTerms: string;
  notes: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface ServiceOrder {
  id: string;
  ownerId: string;
  code: string;
  quoteId: string;
  customerName: string;
  customerPhone: string;
  motoModel: string;
  motoPlate: string;
  motoKm: string;
  mechanicName: string;
  status: ServiceOrderStatus;
  paymentStatus: PaymentStatus;
  reportedIssue: string;
  technicalNotes: string;
  checklist: string;
  items: LineItem[];
  discount: number;
  total: number;
  stockDeducted: boolean;
  estimatedDelivery: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

// Limites sincronizados com firebase-blueprint.json e firestore.rules
export const FIELD_LIMITS = {
  workshopName: 100,
  phone: 30,
  address: 200,
  cnpj: 30,
  warrantyText: 500,
  itemName: 120,
  sku: 40,
  brand: 80,
  compatibility: 150,
  location: 60,
  customerName: 100,
  motoModel: 100,
  motoPlate: 20,
  motoYearKm: 50,
  motoKm: 30,
  mechanicName: 80,
  paymentTerms: 120,
  quoteNotes: 1000,
  reportedIssue: 1000,
  technicalNotes: 1500,
  checklist: 500,
  estimatedDelivery: 40,
  lineItemName: 150,
  maxItems: 50,
} as const;

export function sanitizeStr(val: string, maxLen: number): string {
  return val.trim().slice(0, maxLen);
}

export function sanitizeNum(val: number, min = 0): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, val);
}
