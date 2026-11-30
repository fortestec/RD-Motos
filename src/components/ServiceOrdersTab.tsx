import React, { useMemo, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  Check,
  CheckCircle2,
  Copy,
  FileDown,
  FileText,
  Lock,
  MessageCircle,
  PackageCheck,
  Pencil,
  Plus,
  Search,
  Send,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  FIELD_LIMITS,
  sanitizeNum,
  sanitizeStr,
  SERVICE_ORDER_STATUS_LABELS,
  SERVICE_ORDER_STATUSES,
  type InventoryItem,
  type LineItem,
  type LineItemType,
  type PaymentStatus,
  type ServiceOrder,
  type ServiceOrderStatus,
  type WorkshopSettings,
} from '../types/workshop';
import {
  buildServiceOrderWhatsAppText,
  buildWhatsAppUrl,
  formatBRL,
  formatDateBR,
} from '../utils/formatters';
import { generateServiceOrderPdf } from '../utils/pdfGenerator';

interface ServiceOrdersTabProps {
  userId: string;
  orders: ServiceOrder[];
  inventory: InventoryItem[];
  settings: WorkshopSettings | null;
  loading: boolean;
  onReserveOrderCode: () => Promise<string>;
  onNotify: (msg: string) => void;
}

interface OrderFormState {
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
  discount: string;
  estimatedDelivery: string;
}

const CHECKLIST_OPTIONS = [
  'Farol OK',
  'Setas OK',
  'Freios OK',
  'Pneus OK',
  'Painel OK',
  'Retrovisores OK',
  'Sem avarias na carenagem',
];

export const ServiceOrdersTab: React.FC<ServiceOrdersTabProps> = ({
  userId,
  orders,
  inventory,
  settings,
  loading,
  onReserveOrderCode,
  onNotify,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'Todas' | ServiceOrderStatus>('Todas');

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingOrder, setEditingOrder] = useState<ServiceOrder | null>(null);
  const [form, setForm] = useState<OrderFormState>({
    customerName: '',
    customerPhone: '',
    motoModel: '',
    motoPlate: '',
    motoKm: '',
    mechanicName: '',
    status: 'Aberta',
    paymentStatus: 'Pendente',
    reportedIssue: '',
    technicalNotes: '',
    checklist: '',
    items: [],
    discount: '0',
    estimatedDelivery: '',
  });

  const [stockSearch, setStockSearch] = useState('');
  const [customItemName, setCustomItemName] = useState('');
  const [customItemType, setCustomItemType] = useState<LineItemType>('servico');
  const [customItemQty, setCustomItemQty] = useState('1');
  const [customItemPrice, setCustomItemPrice] = useState('');

  const [saving, setSaving] = useState(false);
  const [deductingId, setDeductingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Share Modal (WhatsApp + PDF da OS)
  const [shareOrder, setShareOrder] = useState<ServiceOrder | null>(null);
  const [shareText, setShareText] = useState('');
  const [copied, setCopied] = useState(false);
  const [generatingPdf, setGeneratingPdf] = useState(false);

  const stats = useMemo(() => {
    const openCount = orders.filter((o) => o.status === 'Aberta').length;
    const inProgressCount = orders.filter(
      (o) => o.status === 'Em Servico' || o.status === 'Aguardando Peca'
    ).length;
    const readyCount = orders.filter((o) => o.status === 'Pronta').length;
    const paidRevenue = orders
      .filter((o) => o.paymentStatus === 'Pago')
      .reduce((acc, o) => acc + o.total, 0);
    return { openCount, inProgressCount, readyCount, paidRevenue };
  }, [orders]);

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((order) => {
      if (statusFilter !== 'Todas' && order.status !== statusFilter) return false;
      if (!q) return true;
      return (
        order.code.toLowerCase().includes(q) ||
        order.customerName.toLowerCase().includes(q) ||
        order.motoModel.toLowerCase().includes(q) ||
        order.motoPlate.toLowerCase().includes(q) ||
        order.mechanicName.toLowerCase().includes(q)
      );
    });
  }, [orders, search, statusFilter]);

  const filteredInventory = useMemo(() => {
    const q = stockSearch.trim().toLowerCase();
    if (!q) return inventory.slice(0, 8);
    return inventory
      .filter(
        (item) =>
          item.name.toLowerCase().includes(q) ||
          item.sku.toLowerCase().includes(q) ||
          item.compatibility.toLowerCase().includes(q)
      )
      .slice(0, 12);
  }, [inventory, stockSearch]);

  const subtotal = useMemo(
    () => form.items.reduce((acc, item) => acc + item.quantity * item.unitPrice, 0),
    [form.items]
  );
  const discountNum = sanitizeNum(Number(form.discount), 0);
  const total = Math.max(0, subtotal - discountNum);

  const openNewOrder = () => {
    setEditingOrder(null);
    setForm({
      customerName: '',
      customerPhone: '',
      motoModel: '',
      motoPlate: '',
      motoKm: '',
      mechanicName: '',
      status: 'Aberta',
      paymentStatus: 'Pendente',
      reportedIssue: '',
      technicalNotes: '',
      checklist: '',
      items: [],
      discount: '0',
      estimatedDelivery: '',
    });
    setStockSearch('');
    setEditorOpen(true);
  };

  const openEditOrder = (order: ServiceOrder) => {
    setEditingOrder(order);
    setForm({
      customerName: order.customerName,
      customerPhone: order.customerPhone,
      motoModel: order.motoModel,
      motoPlate: order.motoPlate,
      motoKm: order.motoKm,
      mechanicName: order.mechanicName,
      status: order.status,
      paymentStatus: order.paymentStatus,
      reportedIssue: order.reportedIssue,
      technicalNotes: order.technicalNotes,
      checklist: order.checklist,
      items: order.items.map((i) => ({ ...i })),
      discount: String(order.discount),
      estimatedDelivery: order.estimatedDelivery,
    });
    setStockSearch('');
    setEditorOpen(true);
  };

  const toggleChecklistTag = (tag: string) => {
    const current = form.checklist
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const exists = current.includes(tag);
    const next = exists ? current.filter((s) => s !== tag) : [...current, tag];
    setForm((prev) => ({
      ...prev,
      checklist: sanitizeStr(next.join(', '), FIELD_LIMITS.checklist),
    }));
  };

  const addInventoryItemToForm = (item: InventoryItem) => {
    if (form.items.length >= FIELD_LIMITS.maxItems) {
      onNotify(`Limite máximo de ${FIELD_LIMITS.maxItems} itens por OS.`);
      return;
    }
    setForm((prev) => {
      const existingIdx = prev.items.findIndex((x) => x.inventoryItemId === item.id);
      if (existingIdx >= 0) {
        const next = [...prev.items];
        next[existingIdx] = {
          ...next[existingIdx],
          quantity: next[existingIdx].quantity + 1,
        };
        return { ...prev, items: next };
      }
      return {
        ...prev,
        items: [
          ...prev.items,
          {
            id: `os_it_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            name: sanitizeStr(item.name, FIELD_LIMITS.lineItemName),
            type: 'peca',
            quantity: 1,
            unitPrice: item.salePrice,
            inventoryItemId: item.id,
          },
        ],
      };
    });
  };

  const addCustomItemToForm = () => {
    if (form.items.length >= FIELD_LIMITS.maxItems) {
      onNotify(`Limite máximo de ${FIELD_LIMITS.maxItems} itens por OS.`);
      return;
    }
    const name = sanitizeStr(customItemName, FIELD_LIMITS.lineItemName);
    if (!name) {
      onNotify('Informe a descrição da peça ou serviço.');
      return;
    }
    const qty = Math.max(1, sanitizeNum(Number(customItemQty), 1));
    const price = sanitizeNum(Number(customItemPrice), 0);

    setForm((prev) => ({
      ...prev,
      items: [
        ...prev.items,
        {
          id: `os_it_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          name,
          type: customItemType,
          quantity: qty,
          unitPrice: price,
          inventoryItemId: '',
        },
      ],
    }));
    setCustomItemName('');
    setCustomItemQty('1');
    setCustomItemPrice('');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCustomer = sanitizeStr(form.customerName, FIELD_LIMITS.customerName);
    const cleanMoto = sanitizeStr(form.motoModel, FIELD_LIMITS.motoModel);
    if (!cleanCustomer || !cleanMoto) {
      onNotify('Informe o nome do cliente e o modelo da moto.');
      return;
    }

    setSaving(true);
    try {
      const normalizedItems: LineItem[] = form.items.slice(0, FIELD_LIMITS.maxItems).map((it) => ({
        id: it.id.slice(0, 64),
        name: sanitizeStr(it.name, FIELD_LIMITS.lineItemName) || 'Item',
        type: it.type === 'peca' ? 'peca' : 'servico',
        quantity: Math.max(1, sanitizeNum(Number(it.quantity), 1)),
        unitPrice: sanitizeNum(Number(it.unitPrice), 0),
        inventoryItemId: it.inventoryItemId || '',
      }));

      const calcSubtotal = normalizedItems.reduce(
        (acc, it) => acc + it.quantity * it.unitPrice,
        0
      );
      const calcDiscount = sanitizeNum(Number(form.discount), 0);
      const calcTotal = Math.max(0, calcSubtotal - calcDiscount);

      const basePayload = {
        customerName: cleanCustomer,
        customerPhone: sanitizeStr(form.customerPhone, FIELD_LIMITS.phone),
        motoModel: cleanMoto,
        motoPlate: sanitizeStr(form.motoPlate, FIELD_LIMITS.motoPlate).toUpperCase(),
        motoKm: sanitizeStr(form.motoKm, FIELD_LIMITS.motoKm),
        mechanicName: sanitizeStr(form.mechanicName, FIELD_LIMITS.mechanicName),
        status: form.status,
        paymentStatus: form.paymentStatus,
        reportedIssue: sanitizeStr(form.reportedIssue, FIELD_LIMITS.reportedIssue),
        technicalNotes: sanitizeStr(form.technicalNotes, FIELD_LIMITS.technicalNotes),
        checklist: sanitizeStr(form.checklist, FIELD_LIMITS.checklist),
        items: normalizedItems,
        discount: calcDiscount,
        total: calcTotal,
        stockDeducted: editingOrder?.stockDeducted ?? false,
        estimatedDelivery: sanitizeStr(form.estimatedDelivery, FIELD_LIMITS.estimatedDelivery),
        updatedAt: serverTimestamp(),
      };

      if (editingOrder) {
        await updateDoc(doc(db, 'serviceOrders', editingOrder.id), basePayload);
        onNotify(`Ordem de Serviço ${editingOrder.code} atualizada.`);
      } else {
        const code = await onReserveOrderCode();
        const newRef = doc(collection(db, 'serviceOrders'));
        await setDoc(newRef, {
          ...basePayload,
          ownerId: userId,
          code,
          quoteId: '',
          createdAt: serverTimestamp(),
        });
        onNotify(`Ordem de Serviço ${code} aberta.`);
      }
      setEditorOpen(false);
    } catch (err) {
      handleFirestoreError(
        err,
        editingOrder ? OperationType.UPDATE : OperationType.CREATE,
        'serviceOrders'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleStatusUpdate = async (order: ServiceOrder, nextStatus: ServiceOrderStatus) => {
    if (order.status === 'Entregue') return;
    try {
      await updateDoc(doc(db, 'serviceOrders', order.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      onNotify(`${order.code} atualizada para ${SERVICE_ORDER_STATUS_LABELS[nextStatus]}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `serviceOrders/${order.id}`);
    }
  };

  const handlePaymentToggle = async (order: ServiceOrder) => {
    if (order.status === 'Entregue') return;
    const nextPayment: PaymentStatus = order.paymentStatus === 'Pago' ? 'Pendente' : 'Pago';
    try {
      await updateDoc(doc(db, 'serviceOrders', order.id), {
        paymentStatus: nextPayment,
        updatedAt: serverTimestamp(),
      });
      onNotify(`${order.code} marcada como ${nextPayment}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `serviceOrders/${order.id}`);
    }
  };

  const handleDeductStock = async (order: ServiceOrder) => {
    if (order.stockDeducted || order.status === 'Entregue') return;
    const linkedItems = order.items.filter((i) => i.inventoryItemId);
    if (linkedItems.length === 0) {
      onNotify('Esta OS não possui peças vinculadas ao estoque.');
      return;
    }

    setDeductingId(order.id);
    try {
      const batch = writeBatch(db);
      let adjustedCount = 0;

      linkedItems.forEach((line) => {
        const inv = inventory.find((x) => x.id === line.inventoryItemId);
        if (inv) {
          const nextQty = Math.max(0, inv.quantity - line.quantity);
          batch.update(doc(db, 'inventory', inv.id), {
            quantity: nextQty,
            updatedAt: serverTimestamp(),
          });
          adjustedCount++;
        }
      });

      batch.update(doc(db, 'serviceOrders', order.id), {
        stockDeducted: true,
        updatedAt: serverTimestamp(),
      });

      await batch.commit();
      onNotify(`Baixa automática realizada em ${adjustedCount} item(ns) do estoque.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'serviceOrders');
    } finally {
      setDeductingId(null);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'serviceOrders', id));
      setConfirmDeleteId(null);
      onNotify('Ordem de Serviço excluída.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `serviceOrders/${id}`);
    }
  };

  const openShareModal = (order: ServiceOrder) => {
    setShareOrder(order);
    setShareText(buildServiceOrderWhatsAppText(order, settings));
    setCopied(false);
  };

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(shareText);
      setCopied(true);
      onNotify('Mensagem copiada.');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      onNotify('Não foi possível copiar automaticamente.');
    }
  };

  const handleDownloadPdf = async (order: ServiceOrder) => {
    setGeneratingPdf(true);
    try {
      const pdf = await generateServiceOrderPdf(order, settings);
      pdf.download();
      onNotify(`PDF ${pdf.filename} baixado.`);
    } finally {
      setGeneratingPdf(false);
    }
  };

  const handleSharePdf = async (order: ServiceOrder) => {
    setGeneratingPdf(true);
    try {
      const pdf = await generateServiceOrderPdf(order, settings);
      const res = await pdf.shareFile(
        `Ordem de Serviço ${order.code} — RD Motos`,
        `Comprovante da Ordem de Serviço ${order.code} (${order.motoModel}).`
      );
      if (res === 'downloaded') {
        onNotify('PDF baixado! Anexe o arquivo na conversa do WhatsApp.');
      } else {
        onNotify('PDF pronto para envio.');
      }
    } finally {
      setGeneratingPdf(false);
    }
  };

  const statusColorClass = (status: ServiceOrderStatus) => {
    switch (status) {
      case 'Pronta':
        return 'text-emerald-700';
      case 'Entregue':
        return 'text-slate-600';
      case 'Aguardando Peca':
        return 'text-amber-700';
      case 'Em Servico':
        return 'text-orange-700';
      default:
        return 'text-sky-700';
    }
  };

  return (
    <div className="space-y-6">
      {/* Cabeçalho */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Ordens de Serviço
          </h2>
          <p className="text-sm text-slate-500">
            Acompanhe motos na oficina, dê baixa automática no estoque e emita comprovantes em PDF
          </p>
        </div>

        <button
          type="button"
          onClick={openNewOrder}
          className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-orange-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-orange-700 active:scale-[0.98] transition-all whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Nova Ordem de Serviço</span>
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Abertas</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-sky-700">
            {stats.openCount}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Em Serviço / Peça</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-orange-600">
            {stats.inProgressCount}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Prontas p/ Retirada</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-emerald-600">
            {stats.readyCount}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Recebido (Pagas)</p>
          <p className="mt-1 font-mono text-xl sm:text-2xl font-bold tabular-nums text-slate-900 truncate">
            {formatBRL(stats.paidRevenue)}
          </p>
        </div>
      </div>

      {/* Filtros */}
      <div className="rounded-xl border border-slate-200 bg-white p-3 sm:p-4 space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por OS, cliente, moto, placa ou mecânico..."
            className="w-full min-h-[44px] rounded-lg border border-slate-200 bg-slate-50 pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-orange-500 focus:bg-white focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setStatusFilter('Todas')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              statusFilter === 'Todas'
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Todas
          </button>
          {SERVICE_ORDER_STATUSES.map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === st
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {SERVICE_ORDER_STATUS_LABELS[st]}
            </button>
          ))}
        </div>
      </div>

      {/* Lista de OS */}
      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-24 rounded-lg bg-slate-100 animate-pulse" />
          ))}
        </div>
      ) : filteredOrders.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 sm:p-12 text-center">
          <h3 className="text-lg font-bold text-slate-900">
            {orders.length === 0
              ? 'Nenhuma Ordem de Serviço registrada'
              : 'Nenhuma OS encontrada com esses filtros'}
          </h3>
          <p className="mt-1.5 text-sm text-slate-500 max-w-md mx-auto">
            Abra uma OS diretamente aqui ou converta qualquer orçamento aprovado na aba Orçamentos.
          </p>
          {orders.length === 0 && (
            <button
              type="button"
              onClick={openNewOrder}
              className="mt-5 min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-orange-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-orange-700"
            >
              <Plus className="w-4 h-4" />
              <span>Abrir Primeira OS</span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredOrders.map((order) => {
            const isLocked = order.status === 'Entregue';
            const hasStockItems = order.items.some((i) => i.inventoryItemId);
            return (
              <div
                key={order.id}
                className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-mono font-bold text-slate-900">{order.code}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatDateBR(order.createdAt)}</span>
                        <span aria-hidden="true">·</span>
                        <span className={`font-semibold ${statusColorClass(order.status)}`}>
                          {SERVICE_ORDER_STATUS_LABELS[order.status]}
                        </span>
                      </div>
                      <h3 className="mt-1 text-base font-bold text-slate-900 truncate">
                        {order.motoModel}
                        {order.motoPlate ? ` · ${order.motoPlate}` : ''}
                      </h3>
                      <p className="text-xs text-slate-600 mt-0.5">
                        Cliente: {order.customerName}
                        {order.mechanicName ? ` · Mecânico: ${order.mechanicName}` : ''}
                      </p>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="font-mono text-lg font-bold tabular-nums text-slate-900">
                        {formatBRL(order.total)}
                      </div>
                      <div
                        className={`text-[11px] font-semibold ${
                          order.paymentStatus === 'Pago' ? 'text-emerald-600' : 'text-amber-600'
                        }`}
                      >
                        {order.paymentStatus}
                      </div>
                    </div>
                  </div>

                  {order.reportedIssue && (
                    <p className="text-xs text-slate-600 line-clamp-2 pt-2 border-t border-slate-100">
                      <strong className="text-slate-800">Relato:</strong> {order.reportedIssue}
                    </p>
                  )}

                  {order.stockDeducted && (
                    <div className="text-[11px] font-medium text-emerald-700 flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Peças já baixadas do estoque</span>
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openShareModal(order)}
                      className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 whitespace-nowrap"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>WhatsApp / PDF</span>
                    </button>

                    {!order.stockDeducted && hasStockItems && !isLocked && (
                      <button
                        type="button"
                        disabled={deductingId === order.id}
                        onClick={() => handleDeductStock(order)}
                        className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-orange-300 bg-orange-50 px-3 py-1.5 text-xs font-semibold text-orange-800 hover:bg-orange-100 whitespace-nowrap disabled:opacity-60"
                      >
                        <PackageCheck className="w-3.5 h-3.5" />
                        <span>{deductingId === order.id ? 'Baixando...' : 'Baixar Estoque'}</span>
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    {!isLocked ? (
                      <>
                        <button
                          type="button"
                          onClick={() => handlePaymentToggle(order)}
                          className={`min-h-[40px] px-2.5 rounded-lg border text-xs font-semibold transition-colors ${
                            order.paymentStatus === 'Pago'
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          {order.paymentStatus === 'Pago' ? 'Pago' : 'Marcar Pago'}
                        </button>
                        <select
                          aria-label={`Status da OS ${order.code}`}
                          value={order.status}
                          onChange={(e) =>
                            handleStatusUpdate(order, e.target.value as ServiceOrderStatus)
                          }
                          className="min-h-[40px] rounded-lg border border-slate-200 bg-slate-50 px-2 text-xs font-medium text-slate-700 focus:outline-none"
                        >
                          {SERVICE_ORDER_STATUSES.map((st) => (
                            <option key={st} value={st}>
                              {SERVICE_ORDER_STATUS_LABELS[st]}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => openEditOrder(order)}
                          className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
                          aria-label="Editar OS"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                      </>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-400 px-2">
                        <Lock className="w-3.5 h-3.5" />
                        <span>Encerrada</span>
                      </span>
                    )}

                    {confirmDeleteId === order.id ? (
                      <button
                        type="button"
                        onClick={() => handleDelete(order.id)}
                        className="min-h-[40px] px-2.5 rounded-lg bg-red-600 text-xs font-semibold text-white"
                      >
                        Confirmar
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(order.id)}
                        className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600"
                        aria-label="Excluir OS"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Criar / Editar OS */}
      {editorOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4">
          <div className="w-full sm:max-w-3xl max-h-[94vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-white border border-slate-200 shadow-2xl">
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-white px-5 py-4">
              <h3 className="font-display text-xl font-bold text-slate-900">
                {editingOrder ? `Editar ${editingOrder.code}` : 'Abrir Ordem de Serviço'}
              </h3>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
                aria-label="Fechar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-5 space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Cliente *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={FIELD_LIMITS.customerName}
                    value={form.customerName}
                    onChange={(e) => setForm({ ...form, customerName: e.target.value })}
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm focus:border-orange-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    WhatsApp
                  </label>
                  <input
                    type="tel"
                    maxLength={FIELD_LIMITS.phone}
                    value={form.customerPhone}
                    onChange={(e) => setForm({ ...form, customerPhone: e.target.value })}
                    placeholder="(11) 99999-9999"
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm focus:border-orange-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Modelo da Moto *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={FIELD_LIMITS.motoModel}
                    value={form.motoModel}
                    onChange={(e) => setForm({ ...form, motoModel: e.target.value })}
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm focus:border-orange-500 focus:outline-none"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Placa</label>
                    <input
                      type="text"
                      maxLength={FIELD_LIMITS.motoPlate}
                      value={form.motoPlate}
                      onChange={(e) => setForm({ ...form, motoPlate: e.target.value })}
                      className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm font-mono uppercase"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      KM Entrada
                    </label>
                    <input
                      type="text"
                      maxLength={FIELD_LIMITS.motoKm}
                      value={form.motoKm}
                      onChange={(e) => setForm({ ...form, motoKm: e.target.value })}
                      placeholder="Ex: 24.500 km"
                      className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Mecânico
                  </label>
                  <input
                    type="text"
                    maxLength={FIELD_LIMITS.mechanicName}
                    value={form.mechanicName}
                    onChange={(e) => setForm({ ...form, mechanicName: e.target.value })}
                    placeholder="Nome do mecânico"
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Previsão Entrega
                  </label>
                  <input
                    type="text"
                    maxLength={FIELD_LIMITS.estimatedDelivery}
                    value={form.estimatedDelivery}
                    onChange={(e) => setForm({ ...form, estimatedDelivery: e.target.value })}
                    placeholder="Hoje às 17h"
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Status</label>
                  <select
                    value={form.status}
                    onChange={(e) =>
                      setForm({ ...form, status: e.target.value as ServiceOrderStatus })
                    }
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
                  >
                    {SERVICE_ORDER_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {SERVICE_ORDER_STATUS_LABELS[st]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Pagamento
                  </label>
                  <select
                    value={form.paymentStatus}
                    onChange={(e) =>
                      setForm({ ...form, paymentStatus: e.target.value as PaymentStatus })
                    }
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
                  >
                    <option value="Pendente">Pendente</option>
                    <option value="Pago">Pago</option>
                  </select>
                </div>
              </div>

              {form.status === 'Entregue' && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
                  Atenção: ao salvar uma OS como <strong>Entregue</strong>, ela é encerrada para
                  histórico e não poderá mais ser editada. Confira o pagamento antes de salvar.
                </div>
              )}

              {/* Checklist rápido */}
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-700">
                  Checklist de Entrada
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {CHECKLIST_OPTIONS.map((tag) => {
                    const active = form.checklist.includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => toggleChecklistTag(tag)}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                          active
                            ? 'border-slate-900 bg-slate-900 text-white'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {active ? `✓ ${tag}` : `+ ${tag}`}
                      </button>
                    );
                  })}
                </div>
                <input
                  type="text"
                  maxLength={FIELD_LIMITS.checklist}
                  value={form.checklist}
                  onChange={(e) => setForm({ ...form, checklist: e.target.value })}
                  placeholder="Observações do estado de entrada da moto..."
                  className="w-full min-h-[40px] rounded-xl border border-slate-300 px-3 text-xs"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Defeito / Problema Relatado
                  </label>
                  <textarea
                    rows={3}
                    maxLength={FIELD_LIMITS.reportedIssue}
                    value={form.reportedIssue}
                    onChange={(e) => setForm({ ...form, reportedIssue: e.target.value })}
                    placeholder="O que o cliente relatou..."
                    className="w-full rounded-xl border border-slate-300 p-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Serviço Executado / Laudo Técnico
                  </label>
                  <textarea
                    rows={3}
                    maxLength={FIELD_LIMITS.technicalNotes}
                    value={form.technicalNotes}
                    onChange={(e) => setForm({ ...form, technicalNotes: e.target.value })}
                    placeholder="O que foi feito na oficina..."
                    className="w-full rounded-xl border border-slate-300 p-3 text-sm"
                  />
                </div>
              </div>

              {/* Peças e Serviços na OS */}
              <div className="border-t border-slate-200 pt-4 space-y-3">
                <h4 className="text-sm font-bold text-slate-900">Peças e Serviços da OS</h4>

                <input
                  type="text"
                  value={stockSearch}
                  onChange={(e) => setStockSearch(e.target.value)}
                  placeholder="Buscar peça do estoque..."
                  className="w-full min-h-[40px] rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs"
                />

                {filteredInventory.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-36 overflow-y-auto pr-1">
                    {filteredInventory.map((inv) => (
                      <button
                        key={inv.id}
                        type="button"
                        onClick={() => addInventoryItemToForm(inv)}
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 text-left hover:border-orange-400 hover:bg-orange-50/40"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900 truncate">
                            {inv.name}
                          </div>
                          <div className="text-[11px] text-slate-500">Disp: {inv.quantity} un.</div>
                        </div>
                        <span className="font-mono text-xs font-bold text-orange-700 shrink-0">
                          + {formatBRL(inv.salePrice)}
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <select
                    value={customItemType}
                    onChange={(e) => setCustomItemType(e.target.value as LineItemType)}
                    className="sm:col-span-2 min-h-[40px] rounded-lg border border-slate-300 bg-white px-2 text-xs"
                  >
                    <option value="servico">Serviço</option>
                    <option value="peca">Peça</option>
                  </select>
                  <input
                    type="text"
                    maxLength={FIELD_LIMITS.lineItemName}
                    value={customItemName}
                    onChange={(e) => setCustomItemName(e.target.value)}
                    placeholder="Serviço ou peça avulsa"
                    className="sm:col-span-5 min-h-[40px] rounded-lg border border-slate-300 px-3 text-xs"
                  />
                  <input
                    type="number"
                    min="1"
                    value={customItemQty}
                    onChange={(e) => setCustomItemQty(e.target.value)}
                    className="sm:col-span-2 min-h-[40px] rounded-lg border border-slate-300 px-2 text-xs font-mono"
                  />
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={customItemPrice}
                    onChange={(e) => setCustomItemPrice(e.target.value)}
                    placeholder="Valor R$"
                    className="sm:col-span-2 min-h-[40px] rounded-lg border border-slate-300 px-2 text-xs font-mono"
                  />
                  <button
                    type="button"
                    onClick={addCustomItemToForm}
                    className="sm:col-span-1 min-h-[40px] flex items-center justify-center rounded-lg bg-slate-900 text-white"
                    aria-label="Adicionar item"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>

                {form.items.length > 0 && (
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                    {form.items.map((item) => (
                      <div
                        key={item.id}
                        className="p-2.5 flex items-center justify-between gap-2 text-xs"
                      >
                        <span className="truncate font-medium text-slate-900 flex-1">
                          {item.quantity}x {item.name}
                        </span>
                        <span className="font-mono font-bold text-slate-800 shrink-0">
                          {formatBRL(item.quantity * item.unitPrice)}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setForm((prev) => ({
                              ...prev,
                              items: prev.items.filter((x) => x.id !== item.id),
                            }))
                          }
                          className="p-1.5 text-slate-400 hover:text-red-600"
                          aria-label="Remover item"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Desconto (R$)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.discount}
                    onChange={(e) => setForm({ ...form, discount: e.target.value })}
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm font-mono tabular-nums"
                  />
                </div>
                <div className="rounded-xl bg-slate-900 text-white p-3.5 flex items-center justify-between">
                  <span className="text-xs font-semibold text-orange-400">TOTAL DA OS</span>
                  <span className="font-mono text-xl font-bold tabular-nums">
                    {formatBRL(total)}
                  </span>
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setEditorOpen(false)}
                  className="min-h-[44px] rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[44px] rounded-xl bg-orange-600 px-6 py-2 text-sm font-semibold text-white hover:bg-orange-700 disabled:opacity-60"
                >
                  {saving ? 'Salvando...' : editingOrder ? 'Salvar OS' : 'Abrir OS'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal WhatsApp & PDF da OS */}
      {shareOrder && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4">
          <div className="w-full sm:max-w-xl max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-white border border-slate-200 shadow-2xl">
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-white px-5 py-4">
              <div>
                <h3 className="font-display text-xl font-bold text-slate-900">
                  Comprovante {shareOrder.code}
                </h3>
                <p className="text-xs text-slate-500">
                  {shareOrder.customerName} · {shareOrder.motoModel}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShareOrder(null)}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
                aria-label="Fechar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-5">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold uppercase tracking-wide text-slate-600">
                    Mensagem de Status no WhatsApp
                  </label>
                  <button
                    type="button"
                    onClick={handleCopyText}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-orange-600 hover:text-orange-700"
                  >
                    {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copied ? 'Copiado!' : 'Copiar texto'}</span>
                  </button>
                </div>

                <textarea
                  rows={8}
                  value={shareText}
                  onChange={(e) => setShareText(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 p-3 text-xs font-mono leading-relaxed text-slate-800 focus:border-orange-500 focus:bg-white focus:outline-none"
                />

                <a
                  href={buildWhatsAppUrl(shareOrder.customerPhone, shareText)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full min-h-[48px] flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-bold text-white hover:bg-emerald-700"
                >
                  <Send className="w-4 h-4" />
                  <span>Enviar Atualização no WhatsApp</span>
                </a>
              </div>

              <div className="border-t border-slate-200 pt-4 space-y-3">
                <div className="flex items-center gap-2">
                  <FileText className="w-4 h-4 text-orange-600" />
                  <span className="text-xs font-bold uppercase tracking-wide text-slate-600">
                    PDF da Ordem de Serviço
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={generatingPdf}
                    onClick={() => handleSharePdf(shareOrder)}
                    className="min-h-[48px] flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                  >
                    <Share2 className="w-4 h-4 text-orange-400" />
                    <span>{generatingPdf ? 'Gerando...' : 'Enviar PDF (WhatsApp)'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={generatingPdf}
                    onClick={() => handleDownloadPdf(shareOrder)}
                    className="min-h-[48px] flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60"
                  >
                    <FileDown className="w-4 h-4" />
                    <span>Baixar PDF da OS</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
