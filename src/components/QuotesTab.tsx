import React, { useMemo, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  Check,
  Copy,
  FileDown,
  FileText,
  Lock,
  MessageCircle,
  Pencil,
  Plus,
  Search,
  Send,
  Share2,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  FIELD_LIMITS,
  QUOTE_STATUSES,
  sanitizeNum,
  sanitizeStr,
  type InventoryItem,
  type LineItem,
  type LineItemType,
  type Quote,
  type QuoteStatus,
  type WorkshopSettings,
} from '../types/workshop';
import {
  buildQuoteWhatsAppText,
  buildWhatsAppUrl,
  formatBRL,
  formatDateBR,
} from '../utils/formatters';
import { generateQuotePdf } from '../utils/pdfGenerator';

interface QuotesTabProps {
  userId: string;
  quotes: Quote[];
  inventory: InventoryItem[];
  settings: WorkshopSettings | null;
  loading: boolean;
  onConvertToServiceOrder: (quote: Quote) => Promise<void>;
  onReserveQuoteCode: () => Promise<string>;
  onNotify: (msg: string) => void;
}

interface QuoteFormState {
  customerName: string;
  customerPhone: string;
  motoModel: string;
  motoPlate: string;
  motoYearKm: string;
  status: QuoteStatus;
  items: LineItem[];
  discount: string;
  validityDays: string;
  paymentTerms: string;
  notes: string;
}

const QUICK_SERVICES = [
  { name: 'Mão de obra — Revisão Geral', price: 180 },
  { name: 'Mão de obra — Troca de Óleo e Filtro', price: 35 },
  { name: 'Mão de obra — Troca Kit Relação', price: 60 },
  { name: 'Mão de obra — Troca Pastilha/Lona Freio', price: 40 },
];

export const QuotesTab: React.FC<QuotesTabProps> = ({
  userId,
  quotes,
  inventory,
  settings,
  loading,
  onConvertToServiceOrder,
  onReserveQuoteCode,
  onNotify,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'Todos' | QuoteStatus>('Todos');

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingQuote, setEditingQuote] = useState<Quote | null>(null);
  const [form, setForm] = useState<QuoteFormState>({
    customerName: '',
    customerPhone: '',
    motoModel: '',
    motoPlate: '',
    motoYearKm: '',
    status: 'Rascunho',
    items: [],
    discount: '0',
    validityDays: String(settings?.defaultValidityDays || 7),
    paymentTerms: 'Pix, Dinheiro ou Cartão até 3x',
    notes: '',
  });

  // Adição rápida de item
  const [stockSearch, setStockSearch] = useState('');
  const [customItemName, setCustomItemName] = useState('');
  const [customItemType, setCustomItemType] = useState<LineItemType>('servico');
  const [customItemQty, setCustomItemQty] = useState('1');
  const [customItemPrice, setCustomItemPrice] = useState('');

  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [convertingId, setConvertingId] = useState<string | null>(null);

  // Modal WhatsApp & PDF
  const [shareQuote, setShareQuote] = useState<Quote | null>(null);
  const [shareText, setShareText] = useState('');
  const [copied, setCopied] = useState(false);
  const [generatingPdf, setGeneratingPdf] = useState(false);

  const stats = useMemo(() => {
    const totalCount = quotes.length;
    const pendingCount = quotes.filter(
      (q) => q.status === 'Rascunho' || q.status === 'Enviado'
    ).length;
    const approvedList = quotes.filter((q) => q.status === 'Aprovado');
    const approvedValue = approvedList.reduce((acc, q) => acc + q.total, 0);
    return {
      totalCount,
      pendingCount,
      approvedCount: approvedList.length,
      approvedValue,
    };
  }, [quotes]);

  const filteredQuotes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return quotes.filter((quote) => {
      if (statusFilter !== 'Todos' && quote.status !== statusFilter) return false;
      if (!q) return true;
      return (
        quote.code.toLowerCase().includes(q) ||
        quote.customerName.toLowerCase().includes(q) ||
        quote.motoModel.toLowerCase().includes(q) ||
        quote.motoPlate.toLowerCase().includes(q)
      );
    });
  }, [quotes, search, statusFilter]);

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

  const openNewQuote = () => {
    setEditingQuote(null);
    setForm({
      customerName: '',
      customerPhone: '',
      motoModel: '',
      motoPlate: '',
      motoYearKm: '',
      status: 'Rascunho',
      items: [],
      discount: '0',
      validityDays: String(settings?.defaultValidityDays || 7),
      paymentTerms: 'Pix, Dinheiro ou Cartão até 3x',
      notes: '',
    });
    setStockSearch('');
    setEditorOpen(true);
  };

  const openEditQuote = (quote: Quote) => {
    setEditingQuote(quote);
    setForm({
      customerName: quote.customerName,
      customerPhone: quote.customerPhone,
      motoModel: quote.motoModel,
      motoPlate: quote.motoPlate,
      motoYearKm: quote.motoYearKm,
      status: quote.status,
      items: quote.items.map((i) => ({ ...i })),
      discount: String(quote.discount),
      validityDays: String(quote.validityDays),
      paymentTerms: quote.paymentTerms,
      notes: quote.notes,
    });
    setStockSearch('');
    setEditorOpen(true);
  };

  const openDuplicateQuote = (quote: Quote) => {
    setEditingQuote(null);
    setForm({
      customerName: quote.customerName,
      customerPhone: quote.customerPhone,
      motoModel: quote.motoModel,
      motoPlate: quote.motoPlate,
      motoYearKm: quote.motoYearKm,
      status: 'Rascunho',
      items: quote.items.map((i) => ({ ...i, id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}` })),
      discount: String(quote.discount),
      validityDays: String(settings?.defaultValidityDays || 7),
      paymentTerms: quote.paymentTerms,
      notes: quote.notes,
    });
    setEditorOpen(true);
  };

  const addInventoryItemToForm = (item: InventoryItem) => {
    if (form.items.length >= FIELD_LIMITS.maxItems) {
      onNotify(`Limite máximo de ${FIELD_LIMITS.maxItems} itens por orçamento.`);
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
            id: `it_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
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

  const addCustomItemToForm = (presetName?: string, presetPrice?: number) => {
    if (form.items.length >= FIELD_LIMITS.maxItems) {
      onNotify(`Limite máximo de ${FIELD_LIMITS.maxItems} itens por orçamento.`);
      return;
    }
    const name = sanitizeStr(presetName ?? customItemName, FIELD_LIMITS.lineItemName);
    if (!name) {
      onNotify('Informe a descrição do serviço ou peça.');
      return;
    }
    const qty = Math.max(1, sanitizeNum(presetName ? 1 : Number(customItemQty), 1));
    const price = sanitizeNum(presetPrice ?? Number(customItemPrice), 0);

    setForm((prev) => ({
      ...prev,
      items: [
        ...prev.items,
        {
          id: `it_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          name,
          type: presetName ? 'servico' : customItemType,
          quantity: qty,
          unitPrice: price,
          inventoryItemId: '',
        },
      ],
    }));

    if (!presetName) {
      setCustomItemName('');
      setCustomItemQty('1');
      setCustomItemPrice('');
    }
  };

  const updateLineItem = (id: string, patch: Partial<LineItem>) => {
    setForm((prev) => ({
      ...prev,
      items: prev.items.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    }));
  };

  const removeLineItem = (id: string) => {
    setForm((prev) => ({
      ...prev,
      items: prev.items.filter((item) => item.id !== id),
    }));
  };

  const saveQuote = async (openShareAfter: boolean) => {
    const cleanCustomer = sanitizeStr(form.customerName, FIELD_LIMITS.customerName);
    const cleanMoto = sanitizeStr(form.motoModel, FIELD_LIMITS.motoModel);
    if (!cleanCustomer || !cleanMoto) {
      onNotify('Preencha pelo menos o nome do cliente e o modelo da moto.');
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
        motoYearKm: sanitizeStr(form.motoYearKm, FIELD_LIMITS.motoYearKm),
        status: form.status,
        items: normalizedItems,
        discount: calcDiscount,
        subtotal: calcSubtotal,
        total: calcTotal,
        validityDays: Math.min(365, Math.max(1, sanitizeNum(Number(form.validityDays), 7))),
        paymentTerms: sanitizeStr(form.paymentTerms, FIELD_LIMITS.paymentTerms),
        notes: sanitizeStr(form.notes, FIELD_LIMITS.quoteNotes),
        updatedAt: serverTimestamp(),
      };

      let savedQuoteSnapshot: Quote;

      if (editingQuote) {
        const ref = doc(db, 'quotes', editingQuote.id);
        await updateDoc(ref, basePayload);
        savedQuoteSnapshot = {
          ...editingQuote,
          ...basePayload,
          createdAt: editingQuote.createdAt,
          updatedAt: editingQuote.updatedAt,
        };
        onNotify(`Orçamento ${editingQuote.code} atualizado.`);
      } else {
        const code = await onReserveQuoteCode();
        const newRef = doc(collection(db, 'quotes'));
        await setDoc(newRef, {
          ...basePayload,
          ownerId: userId,
          code,
          createdAt: serverTimestamp(),
        });
        savedQuoteSnapshot = {
          id: newRef.id,
          ownerId: userId,
          code,
          ...basePayload,
          createdAt: new Date() as unknown as Quote['createdAt'],
          updatedAt: new Date() as unknown as Quote['updatedAt'],
        };
        onNotify(`Orçamento ${code} criado.`);
      }

      setEditorOpen(false);
      if (openShareAfter) {
        openShareModal(savedQuoteSnapshot);
      }
    } catch (err) {
      handleFirestoreError(
        err,
        editingQuote ? OperationType.UPDATE : OperationType.CREATE,
        'quotes'
      );
    } finally {
      setSaving(false);
    }
  };

  const openShareModal = (quote: Quote) => {
    setShareQuote(quote);
    setShareText(buildQuoteWhatsAppText(quote, settings));
    setCopied(false);
  };

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(shareText);
      setCopied(true);
      onNotify('Texto do orçamento copiado.');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      onNotify('Não foi possível copiar automaticamente. Selecione e copie o texto.');
    }
  };

  const markAsSentIfDraft = async (quote: Quote) => {
    if (quote.status === 'Rascunho') {
      try {
        await updateDoc(doc(db, 'quotes', quote.id), {
          status: 'Enviado',
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Non-blocking status bump
      }
    }
  };

  const handleDownloadPdf = async (quote: Quote) => {
    setGeneratingPdf(true);
    try {
      const pdf = await generateQuotePdf(quote, settings);
      pdf.download();
      onNotify(`PDF ${pdf.filename} baixado.`);
    } finally {
      setGeneratingPdf(false);
    }
  };

  const handleSharePdfWhatsApp = async (quote: Quote) => {
    setGeneratingPdf(true);
    try {
      const pdf = await generateQuotePdf(quote, settings);
      const result = await pdf.shareFile(
        `Orçamento ${quote.code} — RD Motos`,
        `Segue o orçamento ${quote.code} da RD Motos para ${quote.motoModel}.`
      );
      await markAsSentIfDraft(quote);
      if (result === 'downloaded') {
        onNotify('PDF baixado! Anexe o arquivo na conversa do WhatsApp do cliente.');
      } else {
        onNotify('Arquivo PDF pronto para envio.');
      }
    } finally {
      setGeneratingPdf(false);
    }
  };

  const handleStatusChange = async (quote: Quote, nextStatus: QuoteStatus) => {
    if (quote.status === 'Recusado') return;
    try {
      await updateDoc(doc(db, 'quotes', quote.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      onNotify(`Orçamento ${quote.code} marcado como ${nextStatus}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `quotes/${quote.id}`);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'quotes', id));
      setConfirmDeleteId(null);
      onNotify('Orçamento excluído.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `quotes/${id}`);
    }
  };

  const statusColorClass = (status: QuoteStatus) => {
    switch (status) {
      case 'Aprovado':
        return 'text-emerald-700';
      case 'Enviado':
        return 'text-sky-700';
      case 'Recusado':
        return 'text-red-600';
      default:
        return 'text-slate-600';
    }
  };

  return (
    <div className="space-y-6">
      {/* Cabeçalho */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Orçamentos & WhatsApp
          </h2>
          <p className="text-sm text-slate-500">
            Monte orçamentos com peças do estoque, gere texto pronto para WhatsApp e arquivo PDF
          </p>
        </div>

        <button
          type="button"
          onClick={openNewQuote}
          className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-orange-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-orange-700 active:scale-[0.98] transition-all whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Novo Orçamento</span>
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Total de Orçamentos</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900">
            {stats.totalCount}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Em Aberto / Enviados</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-sky-700">
            {stats.pendingCount}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Aprovados</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-emerald-600">
            {stats.approvedCount}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Valor Aprovado</p>
          <p className="mt-1 font-mono text-xl sm:text-2xl font-bold tabular-nums text-slate-900 truncate">
            {formatBRL(stats.approvedValue)}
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
            placeholder="Buscar por código ORC, cliente, moto ou placa..."
            className="w-full min-h-[44px] rounded-lg border border-slate-200 bg-slate-50 pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-orange-500 focus:bg-white focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {(['Todos', ...QUOTE_STATUSES] as const).map((st) => (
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
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* Lista de Orçamentos */}
      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-20 rounded-lg bg-slate-100 animate-pulse" />
          ))}
        </div>
      ) : filteredQuotes.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 sm:p-12 text-center">
          <h3 className="text-lg font-bold text-slate-900">
            {quotes.length === 0
              ? 'Nenhum orçamento criado ainda'
              : 'Nenhum orçamento encontrado'}
          </h3>
          <p className="mt-1.5 text-sm text-slate-500 max-w-md mx-auto">
            Crie um orçamento para gerar automaticamente o resumo formatado para o WhatsApp e o
            arquivo PDF da RD Motos.
          </p>
          {quotes.length === 0 && (
            <button
              type="button"
              onClick={openNewQuote}
              className="mt-5 min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-orange-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-orange-700"
            >
              <Plus className="w-4 h-4" />
              <span>Criar Primeiro Orçamento</span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredQuotes.map((quote) => {
            const isLocked = quote.status === 'Recusado';
            return (
              <div
                key={quote.id}
                className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-xs text-slate-500">
                        <span className="font-mono font-bold text-slate-900">{quote.code}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatDateBR(quote.createdAt)}</span>
                        <span aria-hidden="true">·</span>
                        <span className={`font-semibold ${statusColorClass(quote.status)}`}>
                          {quote.status}
                        </span>
                      </div>
                      <h3 className="mt-1 text-base font-bold text-slate-900 truncate">
                        {quote.customerName}
                      </h3>
                      <p className="text-xs text-slate-600 mt-0.5">
                        {quote.motoModel}
                        {quote.motoPlate ? ` · Placa ${quote.motoPlate}` : ''}
                        {quote.customerPhone ? ` · ${quote.customerPhone}` : ''}
                      </p>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="font-mono text-lg font-bold tabular-nums text-slate-900">
                        {formatBRL(quote.total)}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {quote.items.length} {quote.items.length === 1 ? 'item' : 'itens'}
                      </div>
                    </div>
                  </div>

                  {/* Preview rápido dos itens */}
                  {quote.items.length > 0 && (
                    <div className="mt-3 pt-3 border-t border-slate-100 text-xs text-slate-600 space-y-1">
                      {quote.items.slice(0, 3).map((it) => (
                        <div key={it.id} className="flex items-center justify-between gap-2">
                          <span className="truncate">
                            {it.quantity}x {it.name}
                          </span>
                          <span className="font-mono tabular-nums text-slate-800 shrink-0">
                            {formatBRL(it.quantity * it.unitPrice)}
                          </span>
                        </div>
                      ))}
                      {quote.items.length > 3 && (
                        <div className="text-[11px] text-slate-400">
                          + {quote.items.length - 3} outros itens
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Barra de Ações */}
                <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openShareModal(quote)}
                      className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 whitespace-nowrap"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>WhatsApp / PDF</span>
                    </button>

                    <button
                      type="button"
                      disabled={convertingId === quote.id}
                      onClick={async () => {
                        setConvertingId(quote.id);
                        try {
                          await onConvertToServiceOrder(quote);
                        } finally {
                          setConvertingId(null);
                        }
                      }}
                      className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap disabled:opacity-60"
                    >
                      <Wrench className="w-3.5 h-3.5 text-orange-600" />
                      <span>{convertingId === quote.id ? 'Gerando...' : 'Abrir OS'}</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-1">
                    {!isLocked ? (
                      <>
                        <select
                          aria-label={`Alterar status do orçamento ${quote.code}`}
                          value={quote.status}
                          onChange={(e) =>
                            handleStatusChange(quote, e.target.value as QuoteStatus)
                          }
                          className="min-h-[40px] rounded-lg border border-slate-200 bg-slate-50 px-2 text-xs font-medium text-slate-700 focus:outline-none"
                        >
                          {QUOTE_STATUSES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => openEditQuote(quote)}
                          className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
                          aria-label="Editar orçamento"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => openDuplicateQuote(quote)}
                        className="min-h-[40px] inline-flex items-center gap-1 px-2.5 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100"
                        title="Orçamento recusado (somente leitura). Clique para duplicar."
                      >
                        <Lock className="w-3.5 h-3.5 text-slate-400" />
                        <span>Duplicar</span>
                      </button>
                    )}

                    {confirmDeleteId === quote.id ? (
                      <button
                        type="button"
                        onClick={() => handleDelete(quote.id)}
                        className="min-h-[40px] px-2.5 rounded-lg bg-red-600 text-xs font-semibold text-white"
                      >
                        Confirmar
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(quote.id)}
                        className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600"
                        aria-label="Excluir orçamento"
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

      {/* Modal Criar / Editar Orçamento */}
      {editorOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4">
          <div className="w-full sm:max-w-3xl max-h-[94vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-white border border-slate-200 shadow-2xl">
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-white px-5 py-4">
              <h3 className="font-display text-xl font-bold text-slate-900">
                {editingQuote ? `Editar ${editingQuote.code}` : 'Novo Orçamento'}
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

            <div className="p-5 space-y-6">
              {/* Cliente e Moto */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nome do Cliente *
                  </label>
                  <input
                    type="text"
                    maxLength={FIELD_LIMITS.customerName}
                    value={form.customerName}
                    onChange={(e) => setForm({ ...form, customerName: e.target.value })}
                    placeholder="Ex: João Silva"
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm focus:border-orange-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    WhatsApp do Cliente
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
                    maxLength={FIELD_LIMITS.motoModel}
                    value={form.motoModel}
                    onChange={(e) => setForm({ ...form, motoModel: e.target.value })}
                    placeholder="Ex: Honda CG 160 Titan"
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
                      placeholder="ABC1D23"
                      className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm font-mono uppercase focus:border-orange-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Ano / KM
                    </label>
                    <input
                      type="text"
                      maxLength={FIELD_LIMITS.motoYearKm}
                      value={form.motoYearKm}
                      onChange={(e) => setForm({ ...form, motoYearKm: e.target.value })}
                      placeholder="2023 / 18mil km"
                      className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm focus:border-orange-500 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Selecionar Peça do Estoque */}
              <div className="border-t border-slate-200 pt-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-bold text-slate-900">
                    Adicionar Peças do Estoque
                  </h4>
                  <span className="text-xs text-slate-500">
                    {inventory.length} peças cadastradas
                  </span>
                </div>

                <input
                  type="text"
                  value={stockSearch}
                  onChange={(e) => setStockSearch(e.target.value)}
                  placeholder="Filtrar peça do estoque para adicionar..."
                  className="w-full min-h-[40px] rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs focus:border-orange-500 focus:bg-white focus:outline-none"
                />

                {filteredInventory.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-40 overflow-y-auto pr-1">
                    {filteredInventory.map((inv) => (
                      <button
                        key={inv.id}
                        type="button"
                        onClick={() => addInventoryItemToForm(inv)}
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-left hover:border-orange-400 hover:bg-orange-50/40 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900 truncate">
                            {inv.name}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            Disp: {inv.quantity} un.
                          </div>
                        </div>
                        <span className="font-mono text-xs font-bold text-orange-700 shrink-0">
                          + {formatBRL(inv.salePrice)}
                        </span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-400">
                    Nenhuma peça encontrada no estoque para esse filtro.
                  </p>
                )}
              </div>

              {/* Adicionar Serviço / Mão de Obra / Item Avulso */}
              <div className="border-t border-slate-200 pt-4 space-y-3">
                <h4 className="text-sm font-bold text-slate-900">
                  Adicionar Serviço / Mão de Obra ou Peça Avulsa
                </h4>

                <div className="flex flex-wrap gap-1.5">
                  {QUICK_SERVICES.map((srv) => (
                    <button
                      key={srv.name}
                      type="button"
                      onClick={() => addCustomItemToForm(srv.name, srv.price)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-medium text-slate-700 hover:bg-slate-100"
                    >
                      + {srv.name.replace('Mão de obra — ', '')} ({formatBRL(srv.price)})
                    </button>
                  ))}
                </div>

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
                    placeholder="Descrição do serviço ou peça avulsa"
                    className="sm:col-span-5 min-h-[40px] rounded-lg border border-slate-300 px-3 text-xs focus:border-orange-500 focus:outline-none"
                  />
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={customItemQty}
                    onChange={(e) => setCustomItemQty(e.target.value)}
                    placeholder="Qtd"
                    className="sm:col-span-2 min-h-[40px] rounded-lg border border-slate-300 px-2.5 text-xs font-mono tabular-nums"
                  />
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={customItemPrice}
                    onChange={(e) => setCustomItemPrice(e.target.value)}
                    placeholder="Valor R$"
                    className="sm:col-span-2 min-h-[40px] rounded-lg border border-slate-300 px-2.5 text-xs font-mono tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={() => addCustomItemToForm()}
                    className="sm:col-span-1 min-h-[40px] flex items-center justify-center rounded-lg bg-slate-900 text-white hover:bg-slate-800"
                    aria-label="Adicionar item"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Itens do Orçamento */}
              <div className="border-t border-slate-200 pt-4 space-y-2">
                <h4 className="text-sm font-bold text-slate-900">
                  Itens no Orçamento ({form.items.length})
                </h4>

                {form.items.length === 0 ? (
                  <p className="text-xs text-slate-400 py-3">
                    Adicione peças ou serviços acima para compor o orçamento.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                    {form.items.map((item) => (
                      <div
                        key={item.id}
                        className="p-3 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="text-[11px] font-semibold uppercase text-slate-400">
                              {item.type === 'peca' ? 'Peça' : 'Serviço'}
                            </span>
                            <input
                              type="text"
                              value={item.name}
                              maxLength={FIELD_LIMITS.lineItemName}
                              onChange={(e) =>
                                updateLineItem(item.id, { name: e.target.value })
                              }
                              className="w-full text-sm font-medium text-slate-900 bg-transparent border-b border-transparent focus:border-orange-500 focus:outline-none"
                            />
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <input
                            type="number"
                            min="1"
                            step="1"
                            value={item.quantity}
                            onChange={(e) =>
                              updateLineItem(item.id, {
                                quantity: Math.max(1, Number(e.target.value) || 1),
                              })
                            }
                            className="w-16 min-h-[38px] rounded-lg border border-slate-200 px-2 text-xs font-mono tabular-nums text-center"
                            aria-label="Quantidade"
                          />
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={item.unitPrice}
                            onChange={(e) =>
                              updateLineItem(item.id, {
                                unitPrice: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            className="w-24 min-h-[38px] rounded-lg border border-slate-200 px-2 text-xs font-mono tabular-nums text-right"
                            aria-label="Preço unitário"
                          />
                          <span className="w-24 text-right font-mono text-xs font-bold tabular-nums text-slate-900">
                            {formatBRL(item.quantity * item.unitPrice)}
                          </span>
                          <button
                            type="button"
                            onClick={() => removeLineItem(item.id)}
                            className="p-2 text-slate-400 hover:text-red-600"
                            aria-label="Remover item"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Condições, Desconto e Totais */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 border-t border-slate-200 pt-4">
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
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Validade (dias)
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="365"
                    value={form.validityDays}
                    onChange={(e) => setForm({ ...form, validityDays: e.target.value })}
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Status</label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value as QuoteStatus })}
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
                  >
                    {QUOTE_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Condições de Pagamento
                  </label>
                  <input
                    type="text"
                    maxLength={FIELD_LIMITS.paymentTerms}
                    value={form.paymentTerms}
                    onChange={(e) => setForm({ ...form, paymentTerms: e.target.value })}
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm"
                  />
                </div>
                <div className="rounded-xl bg-slate-900 text-white p-3.5 flex items-center justify-between">
                  <div>
                    <div className="text-xs text-slate-400">
                      Subtotal {formatBRL(subtotal)}
                      {discountNum > 0 ? ` · Desc. -${formatBRL(discountNum)}` : ''}
                    </div>
                    <div className="text-xs font-semibold text-orange-400">TOTAL ORÇAMENTO</div>
                  </div>
                  <div className="font-mono text-xl font-bold tabular-nums">
                    {formatBRL(total)}
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Observações / Diagnóstico
                </label>
                <textarea
                  rows={2}
                  maxLength={FIELD_LIMITS.quoteNotes}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="Detalhes adicionais para o cliente..."
                  className="w-full rounded-xl border border-slate-300 p-3 text-sm"
                />
              </div>

              <div className="pt-2 flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setEditorOpen(false)}
                  className="min-h-[44px] rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => saveQuote(false)}
                  className="min-h-[44px] rounded-xl bg-slate-900 px-5 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                >
                  {saving ? 'Salvando...' : 'Salvar Orçamento'}
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => saveQuote(true)}
                  className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Salvar e Enviar WhatsApp / PDF</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal WhatsApp Texto + Arquivo PDF */}
      {shareQuote && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4">
          <div className="w-full sm:max-w-xl max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-white border border-slate-200 shadow-2xl">
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-white px-5 py-4">
              <div>
                <h3 className="font-display text-xl font-bold text-slate-900">
                  Enviar {shareQuote.code} ao Cliente
                </h3>
                <p className="text-xs text-slate-500">
                  {shareQuote.customerName} · {shareQuote.motoModel}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShareQuote(null)}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
                aria-label="Fechar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-5">
              {/* Seção 1: Texto Normal para WhatsApp */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold uppercase tracking-wide text-slate-600">
                    1. Texto para WhatsApp (editável)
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
                  rows={10}
                  value={shareText}
                  onChange={(e) => setShareText(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 p-3 text-xs font-mono leading-relaxed text-slate-800 focus:border-orange-500 focus:bg-white focus:outline-none"
                />

                <a
                  href={buildWhatsAppUrl(shareQuote.customerPhone, shareText)}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => markAsSentIfDraft(shareQuote)}
                  className="w-full min-h-[48px] flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-bold text-white hover:bg-emerald-700 active:scale-[0.99] transition-all"
                >
                  <Send className="w-4 h-4" />
                  <span>
                    Enviar Texto no WhatsApp
                    {shareQuote.customerPhone ? ` (${shareQuote.customerPhone})` : ''}
                  </span>
                </a>
              </div>

              {/* Seção 2: Arquivo PDF */}
              <div className="border-t border-slate-200 pt-4 space-y-3">
                <div className="flex items-center gap-2">
                  <FileText className="w-4 h-4 text-orange-600" />
                  <span className="text-xs font-bold uppercase tracking-wide text-slate-600">
                    2. Arquivo PDF com Logotipo RD Motos
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={generatingPdf}
                    onClick={() => handleSharePdfWhatsApp(shareQuote)}
                    className="min-h-[48px] flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                  >
                    <Share2 className="w-4 h-4 text-orange-400" />
                    <span>{generatingPdf ? 'Gerando PDF...' : 'Enviar PDF (WhatsApp)'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={generatingPdf}
                    onClick={() => handleDownloadPdf(shareQuote)}
                    className="min-h-[48px] flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60"
                  >
                    <FileDown className="w-4 h-4" />
                    <span>Baixar Arquivo PDF</span>
                  </button>
                </div>

                <p className="text-[11px] text-slate-500 leading-relaxed">
                  No celular Android, <strong>Enviar PDF (WhatsApp)</strong> abre o compartilhamento
                  direto com o arquivo anexado para escolher o WhatsApp. No computador, o PDF é
                  baixado para anexar no WhatsApp Web.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
