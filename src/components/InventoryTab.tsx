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
  AlertTriangle,
  Minus,
  PackagePlus,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { STARTER_CATALOG } from '../data/starterCatalog';
import {
  FIELD_LIMITS,
  INVENTORY_CATEGORIES,
  sanitizeNum,
  sanitizeStr,
  type InventoryCategory,
  type InventoryItem,
} from '../types/workshop';
import { formatBRL } from '../utils/formatters';

interface InventoryTabProps {
  userId: string;
  items: InventoryItem[];
  loading: boolean;
  onNotify: (msg: string) => void;
}

interface ItemFormState {
  name: string;
  sku: string;
  category: InventoryCategory;
  brand: string;
  compatibility: string;
  location: string;
  quantity: string;
  minQuantity: string;
  costPrice: string;
  salePrice: string;
}

const EMPTY_FORM: ItemFormState = {
  name: '',
  sku: '',
  category: 'Pecas',
  brand: '',
  compatibility: '',
  location: '',
  quantity: '1',
  minQuantity: '2',
  costPrice: '0',
  salePrice: '0',
};

export const InventoryTab: React.FC<InventoryTabProps> = ({
  userId,
  items,
  loading,
  onNotify,
}) => {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'Todas' | InventoryCategory>('Todas');
  const [onlyLowStock, setOnlyLowStock] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null);
  const [form, setForm] = useState<ItemFormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const stats = useMemo(() => {
    const totalSkus = items.length;
    const totalUnits = items.reduce((acc, i) => acc + i.quantity, 0);
    const lowStockCount = items.filter((i) => i.quantity <= i.minQuantity).length;
    const stockValue = items.reduce((acc, i) => acc + i.quantity * i.salePrice, 0);
    return { totalSkus, totalUnits, lowStockCount, stockValue };
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (categoryFilter !== 'Todas' && item.category !== categoryFilter) return false;
      if (onlyLowStock && item.quantity > item.minQuantity) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.sku.toLowerCase().includes(q) ||
        item.brand.toLowerCase().includes(q) ||
        item.compatibility.toLowerCase().includes(q)
      );
    });
  }, [items, search, categoryFilter, onlyLowStock]);

  const openCreateModal = () => {
    setEditingItem(null);
    setForm(EMPTY_FORM);
    setModalOpen(true);
  };

  const openEditModal = (item: InventoryItem) => {
    setEditingItem(item);
    setForm({
      name: item.name,
      sku: item.sku,
      category: item.category,
      brand: item.brand,
      compatibility: item.compatibility,
      location: item.location,
      quantity: String(item.quantity),
      minQuantity: String(item.minQuantity),
      costPrice: String(item.costPrice),
      salePrice: String(item.salePrice),
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = sanitizeStr(form.name, FIELD_LIMITS.itemName);
    if (!cleanName) {
      onNotify('Informe o nome da peça ou produto.');
      return;
    }

    setSaving(true);
    const payload = {
      name: cleanName,
      sku: sanitizeStr(form.sku, FIELD_LIMITS.sku),
      category: form.category,
      brand: sanitizeStr(form.brand, FIELD_LIMITS.brand),
      compatibility: sanitizeStr(form.compatibility, FIELD_LIMITS.compatibility),
      location: sanitizeStr(form.location, FIELD_LIMITS.location),
      quantity: sanitizeNum(Number(form.quantity), 0),
      minQuantity: sanitizeNum(Number(form.minQuantity), 0),
      costPrice: sanitizeNum(Number(form.costPrice), 0),
      salePrice: sanitizeNum(Number(form.salePrice), 0),
      updatedAt: serverTimestamp(),
    };

    try {
      if (editingItem) {
        const ref = doc(db, 'inventory', editingItem.id);
        await updateDoc(ref, payload);
        onNotify('Peça atualizada no estoque.');
      } else {
        const newRef = doc(collection(db, 'inventory'));
        await setDoc(newRef, {
          ...payload,
          ownerId: userId,
          createdAt: serverTimestamp(),
        });
        onNotify('Peça cadastrada no estoque.');
      }
      setModalOpen(false);
    } catch (err) {
      handleFirestoreError(
        err,
        editingItem ? OperationType.UPDATE : OperationType.CREATE,
        'inventory'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleQuickAdjust = async (item: InventoryItem, delta: number) => {
    const nextQty = Math.max(0, item.quantity + delta);
    if (nextQty === item.quantity) return;
    try {
      await updateDoc(doc(db, 'inventory', item.id), {
        quantity: nextQty,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `inventory/${item.id}`);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'inventory', id));
      setConfirmDeleteId(null);
      onNotify('Item removido do estoque.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `inventory/${id}`);
    }
  };

  const handleSeedCatalog = async () => {
    setSeeding(true);
    try {
      const batch = writeBatch(db);
      STARTER_CATALOG.forEach((seed) => {
        const ref = doc(collection(db, 'inventory'));
        batch.set(ref, {
          ...seed,
          ownerId: userId,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
      await batch.commit();
      onNotify('Catálogo inicial de moto-peças carregado.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'inventory');
    } finally {
      setSeeding(false);
    }
  };

  const getCategoryLabel = (cat: InventoryCategory) =>
    INVENTORY_CATEGORIES.find((c) => c.value === cat)?.label || cat;

  return (
    <div className="space-y-6">
      {/* Cabeçalho da Aba */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Controle de Estoque
          </h2>
          <p className="text-sm text-slate-500">
            Peças, óleos e insumos sincronizados para uso em orçamentos e ordens de serviço
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-orange-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-orange-700 active:scale-[0.98] transition-all whitespace-nowrap shrink-0"
        >
          <PackagePlus className="w-4 h-4" />
          <span>Nova Peça</span>
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Itens Cadastrados</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900">
            {stats.totalSkus}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Unidades Totais</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900">
            {stats.totalUnits}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Estoque Baixo</p>
          <p
            className={`mt-1 font-mono text-2xl font-bold tabular-nums ${
              stats.lowStockCount > 0 ? 'text-amber-600' : 'text-emerald-600'
            }`}
          >
            {stats.lowStockCount}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Valor em Venda</p>
          <p className="mt-1 font-mono text-xl sm:text-2xl font-bold tabular-nums text-slate-900 truncate">
            {formatBRL(stats.stockValue)}
          </p>
        </div>
      </div>

      {/* Filtros e Busca */}
      <div className="rounded-xl border border-slate-200 bg-white p-3 sm:p-4 space-y-3">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por peça, código SKU, marca ou modelo da moto..."
              className="w-full min-h-[44px] rounded-lg border border-slate-200 bg-slate-50 pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-orange-500 focus:bg-white focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={() => setOnlyLowStock((prev) => !prev)}
            className={`min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg border px-4 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
              onlyLowStock
                ? 'border-amber-600 bg-amber-50 text-amber-800'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <AlertTriangle className="w-4 h-4" />
            <span>Estoque Baixo ({stats.lowStockCount})</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setCategoryFilter('Todas')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              categoryFilter === 'Todas'
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Todas
          </button>
          {INVENTORY_CATEGORIES.map((cat) => (
            <button
              key={cat.value}
              type="button"
              onClick={() => setCategoryFilter(cat.value)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                categoryFilter === cat.value
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </div>

      {/* Lista / Tabela */}
      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-12 rounded-lg bg-slate-100 animate-pulse" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 sm:p-12 text-center">
          <h3 className="text-lg font-bold text-slate-900">Seu estoque está vazio</h3>
          <p className="mt-1.5 text-sm text-slate-500 max-w-md mx-auto">
            Cadastre suas peças e lubrificantes manualmente ou carregue um catálogo inicial com itens
            comuns de oficina de motos.
          </p>
          <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-3">
            <button
              type="button"
              onClick={openCreateModal}
              className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-orange-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-orange-700"
            >
              <PackagePlus className="w-4 h-4" />
              <span>Cadastrar Primeira Peça</span>
            </button>
            <button
              type="button"
              onClick={handleSeedCatalog}
              disabled={seeding}
              className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              <Sparkles className="w-4 h-4 text-orange-600" />
              <span>{seeding ? 'Carregando...' : 'Carregar Catálogo Inicial (8 peças)'}</span>
            </button>
          </div>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center">
          <p className="text-sm font-medium text-slate-700">
            Nenhuma peça encontrada com os filtros atuais.
          </p>
        </div>
      ) : (
        <>
          {/* Tabela Desktop */}
          <div className="hidden md:block rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500">
                    <th className="py-3 px-4">Peça / Aplicação</th>
                    <th className="py-3 px-4">Categoria · Local</th>
                    <th className="py-3 px-4 text-right">Custo</th>
                    <th className="py-3 px-4 text-right">Venda</th>
                    <th className="py-3 px-4 text-center">Qtd.</th>
                    <th className="py-3 px-4 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredItems.map((item) => {
                    const isLow = item.quantity <= item.minQuantity;
                    return (
                      <tr key={item.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900">{item.name}</div>
                          <div className="text-xs text-slate-500 mt-0.5">
                            {[item.sku && `SKU ${item.sku}`, item.brand, item.compatibility]
                              .filter(Boolean)
                              .join(' · ') || 'Sem detalhes adicionais'}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600">
                          <div>{getCategoryLabel(item.category)}</div>
                          {item.location && (
                            <div className="text-slate-400 mt-0.5">{item.location}</div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-500">
                          {formatBRL(item.costPrice)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                          {formatBRL(item.salePrice)}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleQuickAdjust(item, -1)}
                              disabled={item.quantity <= 0}
                              className="w-8 h-8 flex items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 disabled:opacity-40"
                              aria-label="Diminuir quantidade"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span
                              className={`min-w-[3rem] text-center font-mono tabular-nums font-bold ${
                                isLow ? 'text-amber-600' : 'text-slate-900'
                              }`}
                            >
                              {item.quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleQuickAdjust(item, 1)}
                              className="w-8 h-8 flex items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                              aria-label="Aumentar quantidade"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          {isLow && (
                            <div className="text-center text-[11px] font-medium text-amber-600 mt-0.5">
                              Baixo (mín. {item.minQuantity})
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditModal(item)}
                              className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                              aria-label="Editar peça"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            {confirmDeleteId === item.id ? (
                              <button
                                type="button"
                                onClick={() => handleDelete(item.id)}
                                className="px-2.5 py-1.5 rounded-lg bg-red-600 text-xs font-semibold text-white hover:bg-red-700"
                              >
                                Confirmar
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(item.id)}
                                className="p-2 rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600"
                                aria-label="Excluir peça"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Cards Mobile (Touch-first para Android) */}
          <div className="md:hidden space-y-3">
            {filteredItems.map((item) => {
              const isLow = item.quantity <= item.minQuantity;
              return (
                <div
                  key={item.id}
                  className="rounded-xl border border-slate-200 bg-white p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="font-semibold text-slate-900 leading-snug">{item.name}</h3>
                      <p className="text-xs text-slate-500 mt-1">
                        {[getCategoryLabel(item.category), item.brand, item.location]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                      {item.compatibility && (
                        <p className="text-xs text-slate-400 mt-0.5 truncate">
                          {item.compatibility}
                        </p>
                      )}
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-mono text-base font-bold tabular-nums text-slate-900">
                        {formatBRL(item.salePrice)}
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-slate-400">
                        Custo {formatBRL(item.costPrice)}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleQuickAdjust(item, -1)}
                        disabled={item.quantity <= 0}
                        className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 active:bg-slate-200 disabled:opacity-40"
                        aria-label="Diminuir quantidade"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <div className="min-w-[3.5rem] text-center">
                        <span
                          className={`font-mono text-lg font-bold tabular-nums ${
                            isLow ? 'text-amber-600' : 'text-slate-900'
                          }`}
                        >
                          {item.quantity}
                        </span>
                        <div className="text-[10px] text-slate-400">
                          {isLow ? `Baixo (mín ${item.minQuantity})` : 'em estoque'}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleQuickAdjust(item, 1)}
                        className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 active:bg-slate-200"
                        aria-label="Aumentar quantidade"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditModal(item)}
                        className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100"
                        aria-label="Editar peça"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      {confirmDeleteId === item.id ? (
                        <button
                          type="button"
                          onClick={() => handleDelete(item.id)}
                          className="min-h-[44px] px-3 rounded-xl bg-red-600 text-xs font-semibold text-white"
                        >
                          Confirmar
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(item.id)}
                          className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-red-600"
                          aria-label="Excluir peça"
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
        </>
      )}

      {/* Modal Criar/Editar Peça */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4">
          <div className="w-full sm:max-w-lg max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-white border border-slate-200 shadow-2xl">
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-white px-5 py-4">
              <h3 className="font-display text-xl font-bold text-slate-900">
                {editingItem ? 'Editar Item do Estoque' : 'Cadastrar Peça / Produto'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
                aria-label="Fechar modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nome da Peça / Produto *
                </label>
                <input
                  type="text"
                  required
                  maxLength={FIELD_LIMITS.itemName}
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Ex: Kit Relação CG 160 c/ Retentor"
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm focus:border-orange-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Categoria
                  </label>
                  <select
                    value={form.category}
                    onChange={(e) =>
                      setForm({ ...form, category: e.target.value as InventoryCategory })
                    }
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm focus:border-orange-500 focus:outline-none"
                  >
                    {INVENTORY_CATEGORIES.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Código / SKU
                  </label>
                  <input
                    type="text"
                    maxLength={FIELD_LIMITS.sku}
                    value={form.sku}
                    onChange={(e) => setForm({ ...form, sku: e.target.value })}
                    placeholder="Ex: REL-CG160"
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm font-mono focus:border-orange-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Marca</label>
                  <input
                    type="text"
                    maxLength={FIELD_LIMITS.brand}
                    value={form.brand}
                    onChange={(e) => setForm({ ...form, brand: e.target.value })}
                    placeholder="Ex: Vaz, Motul, Cobreq"
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm focus:border-orange-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Localização / Prateleira
                  </label>
                  <input
                    type="text"
                    maxLength={FIELD_LIMITS.location}
                    value={form.location}
                    onChange={(e) => setForm({ ...form, location: e.target.value })}
                    placeholder="Ex: Gaveta B2"
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm focus:border-orange-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Aplicação / Motos Compatíveis
                </label>
                <input
                  type="text"
                  maxLength={FIELD_LIMITS.compatibility}
                  value={form.compatibility}
                  onChange={(e) => setForm({ ...form, compatibility: e.target.value })}
                  placeholder="Ex: CG 160 Titan, Fan, Start, Bros 160"
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm focus:border-orange-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Qtd.</label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    required
                    value={form.quantity}
                    onChange={(e) => setForm({ ...form, quantity: e.target.value })}
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm font-mono tabular-nums focus:border-orange-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Qtd. Mínima
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    required
                    value={form.minQuantity}
                    onChange={(e) => setForm({ ...form, minQuantity: e.target.value })}
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm font-mono tabular-nums focus:border-orange-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Custo (R$)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={form.costPrice}
                    onChange={(e) => setForm({ ...form, costPrice: e.target.value })}
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm font-mono tabular-nums focus:border-orange-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Venda (R$)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={form.salePrice}
                    onChange={(e) => setForm({ ...form, salePrice: e.target.value })}
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm font-mono tabular-nums focus:border-orange-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[44px] rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[44px] rounded-xl bg-orange-600 px-6 py-2 text-sm font-semibold text-white hover:bg-orange-700 disabled:opacity-60"
                >
                  {saving ? 'Salvando...' : editingItem ? 'Salvar Alterações' : 'Adicionar ao Estoque'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
