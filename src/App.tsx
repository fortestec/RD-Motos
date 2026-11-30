import React, { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  doc,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
} from 'firebase/firestore';
import {
  Building2,
  ClipboardList,
  FileSpreadsheet,
  LogOut,
  Package,
  Wrench,
} from 'lucide-react';
import { AuthGate } from './components/AuthGate';
import { ErrorBoundary } from './components/ErrorBoundary';
import { InventoryTab } from './components/InventoryTab';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { QuotesTab } from './components/QuotesTab';
import { ServiceOrdersTab } from './components/ServiceOrdersTab';
import { WorkshopSettingsPanel } from './components/WorkshopSettingsPanel';
import { auth, db, handleFirestoreError, logoutUser, OperationType } from './firebase';
import {
  LOGO_PATH,
  type InventoryItem,
  type Quote,
  type ServiceOrder,
  type WorkshopSettings,
} from './types/workshop';

type ActiveTab = 'estoque' | 'orcamentos' | 'ordens' | 'oficina';

function toMillis(ts?: Timestamp | null): number {
  if (!ts || typeof ts.toMillis !== 'function') return 0;
  return ts.toMillis();
}

function AppContent() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('estoque');
  const [toast, setToast] = useState<string | null>(null);

  const [settings, setSettings] = useState<WorkshopSettings | null>(null);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [orders, setOrders] = useState<ServiceOrder[]>([]);

  const [loadingInventory, setLoadingInventory] = useState(true);
  const [loadingQuotes, setLoadingQuotes] = useState(true);
  const [loadingOrders, setLoadingOrders] = useState(true);

  const notify = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  // Monitorar autenticação Firebase
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  // Sincronização em tempo real com Firestore quando autenticado
  useEffect(() => {
    if (!authReady || !user) {
      setSettings(null);
      setInventory([]);
      setQuotes([]);
      setOrders([]);
      return;
    }

    const uid = user.uid;

    // 1. Workshop Settings (garantir documento inicial)
    const settingsRef = doc(db, 'workshopSettings', uid);
    const unsubSettings = onSnapshot(
      settingsRef,
      (snap) => {
        if (snap.exists()) {
          setSettings(snap.data() as WorkshopSettings);
        } else {
          setDoc(settingsRef, {
            ownerId: uid,
            workshopName: 'RD Motos — Oficina Especializada',
            phone: '',
            address: '',
            cnpj: '',
            warrantyText:
              'Garantia de 90 dias para mão de obra e peças substituídas na RD Motos.',
            defaultValidityDays: 7,
            nextQuoteSeq: 1,
            nextOrderSeq: 1,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }).catch((err) =>
            handleFirestoreError(err, OperationType.CREATE, `workshopSettings/${uid}`)
          );
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `workshopSettings/${uid}`)
    );

    // 2. Inventory
    setLoadingInventory(true);
    const invQuery = query(collection(db, 'inventory'), where('ownerId', '==', uid));
    const unsubInv = onSnapshot(
      invQuery,
      (snap) => {
        const list: InventoryItem[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<InventoryItem, 'id'>),
        }));
        list.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
        setInventory(list);
        setLoadingInventory(false);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'inventory')
    );

    // 3. Quotes
    setLoadingQuotes(true);
    const quotesQuery = query(collection(db, 'quotes'), where('ownerId', '==', uid));
    const unsubQuotes = onSnapshot(
      quotesQuery,
      (snap) => {
        const list: Quote[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Quote, 'id'>),
        }));
        list.sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
        setQuotes(list);
        setLoadingQuotes(false);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'quotes')
    );

    // 4. Service Orders
    setLoadingOrders(true);
    const ordersQuery = query(collection(db, 'serviceOrders'), where('ownerId', '==', uid));
    const unsubOrders = onSnapshot(
      ordersQuery,
      (snap) => {
        const list: ServiceOrder[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ServiceOrder, 'id'>),
        }));
        list.sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
        setOrders(list);
        setLoadingOrders(false);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'serviceOrders')
    );

    return () => {
      unsubSettings();
      unsubInv();
      unsubQuotes();
      unsubOrders();
    };
  }, [authReady, user]);

  const reserveSequentialCode = useCallback(
    async (field: 'nextQuoteSeq' | 'nextOrderSeq', prefix: string): Promise<string> => {
      if (!user) return `${prefix}-0001`;
      const settingsRef = doc(db, 'workshopSettings', user.uid);
      try {
        const num = await runTransaction(db, async (tx) => {
          const snap = await tx.get(settingsRef);
          if (!snap.exists()) {
            tx.set(settingsRef, {
              ownerId: user.uid,
              workshopName: 'RD Motos — Oficina Especializada',
              phone: '',
              address: '',
              cnpj: '',
              warrantyText:
                'Garantia de 90 dias para mão de obra e peças substituídas na RD Motos.',
              defaultValidityDays: 7,
              nextQuoteSeq: field === 'nextQuoteSeq' ? 2 : 1,
              nextOrderSeq: field === 'nextOrderSeq' ? 2 : 1,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            return 1;
          }
          const current = Number(snap.data()[field] || 1);
          tx.update(settingsRef, {
            [field]: current + 1,
            updatedAt: serverTimestamp(),
          });
          return current;
        });
        return `${prefix}-${String(num).padStart(4, '0')}`;
      } catch {
        return `${prefix}-${String(Date.now()).slice(-4)}`;
      }
    },
    [user]
  );

  const handleReserveQuoteCode = useCallback(
    () => reserveSequentialCode('nextQuoteSeq', 'ORC'),
    [reserveSequentialCode]
  );

  const handleReserveOrderCode = useCallback(
    () => reserveSequentialCode('nextOrderSeq', 'OS'),
    [reserveSequentialCode]
  );

  const handleConvertToServiceOrder = useCallback(
    async (quote: Quote) => {
      if (!user) return;
      try {
        const code = await handleReserveOrderCode();
        const newRef = doc(collection(db, 'serviceOrders'));
        await setDoc(newRef, {
          ownerId: user.uid,
          code,
          quoteId: quote.id,
          customerName: quote.customerName,
          customerPhone: quote.customerPhone,
          motoModel: quote.motoModel,
          motoPlate: quote.motoPlate,
          motoKm: quote.motoYearKm,
          mechanicName: '',
          status: 'Aberta',
          paymentStatus: 'Pendente',
          reportedIssue: quote.notes || '',
          technicalNotes: '',
          checklist: '',
          items: quote.items,
          discount: quote.discount,
          total: quote.total,
          stockDeducted: false,
          estimatedDelivery: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        if (quote.status !== 'Aprovado' && quote.status !== 'Recusado') {
          await updateDoc(doc(db, 'quotes', quote.id), {
            status: 'Aprovado',
            updatedAt: serverTimestamp(),
          });
        }

        notify(`Ordem de Serviço ${code} gerada a partir de ${quote.code}.`);
        setActiveTab('ordens');
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, 'serviceOrders');
      }
    },
    [user, handleReserveOrderCode, notify]
  );

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center gap-4">
        <img
          src={LOGO_PATH}
          alt="RD Motos"
          referrerPolicy="no-referrer"
          className="w-20 h-20 object-contain animate-pulse"
        />
        <p className="text-xs font-medium text-slate-400">Carregando RD Motos...</p>
      </div>
    );
  }

  if (!user) {
    return <AuthGate />;
  }

  const navItems: { id: ActiveTab; label: string; shortLabel: string; icon: React.ReactNode }[] = [
    {
      id: 'estoque',
      label: 'Estoque',
      shortLabel: 'Estoque',
      icon: <Package className="w-5 h-5" />,
    },
    {
      id: 'orcamentos',
      label: 'Orçamentos',
      shortLabel: 'Orçamentos',
      icon: <FileSpreadsheet className="w-5 h-5" />,
    },
    {
      id: 'ordens',
      label: 'Ordens de Serviço',
      shortLabel: 'Ordens',
      icon: <Wrench className="w-5 h-5" />,
    },
    {
      id: 'oficina',
      label: 'Oficina & App',
      shortLabel: 'Oficina',
      icon: <Building2 className="w-5 h-5" />,
    },
  ];

  const lowStockCount = inventory.filter((i) => i.quantity <= i.minQuantity).length;
  const openOrdersCount = orders.filter((o) => o.status !== 'Entregue').length;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col md:flex-row">
      {/* Sidebar Desktop */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 bg-slate-950 text-slate-100 border-r border-slate-800 z-30">
        <div className="p-5 flex items-center gap-3 border-b border-slate-800">
          <div className="w-11 h-11 rounded-xl bg-slate-900 border border-slate-800 p-1 shrink-0 overflow-hidden">
            <img
              src={LOGO_PATH}
              alt="Logo RD Motos"
              referrerPolicy="no-referrer"
              className="w-full h-full object-contain"
            />
          </div>
          <div className="min-w-0">
            <span className="block font-display text-xl font-extrabold tracking-tight text-white truncate">
              RD MOTOS
            </span>
            <span className="block text-[11px] text-slate-400 truncate">
              Oficina Especializada
            </span>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            const badge =
              item.id === 'estoque' && lowStockCount > 0
                ? lowStockCount
                : item.id === 'ordens' && openOrdersCount > 0
                  ? openOrdersCount
                  : null;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full min-h-[44px] flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-orange-600 text-white'
                    : 'text-slate-300 hover:bg-slate-900 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-3">
                  {item.icon}
                  <span>{item.label}</span>
                </span>
                {badge !== null && (
                  <span
                    className={`font-mono text-xs tabular-nums ${
                      active ? 'text-orange-100' : 'text-slate-400'
                    }`}
                  >
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800 space-y-3">
          <PWAInstallButton />
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-white truncate">
                {user.displayName || 'Oficina RD Motos'}
              </div>
              <div className="text-[11px] text-slate-400 truncate">{user.email}</div>
            </div>
            <button
              type="button"
              onClick={() => logoutUser()}
              className="p-2 rounded-lg text-slate-400 hover:bg-slate-900 hover:text-white shrink-0"
              aria-label="Sair"
              title="Sair"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Top Bar Mobile (<= 52px para respeitar limite de 15% sticky no Android) */}
      <header className="md:hidden sticky top-0 z-30 h-[52px] bg-slate-950 text-white border-b border-slate-800 px-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src={LOGO_PATH}
            alt="RD Motos"
            referrerPolicy="no-referrer"
            className="w-8 h-8 object-contain shrink-0"
          />
          <span className="font-display text-lg font-extrabold tracking-tight truncate">
            RD MOTOS
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <PWAInstallButton compact />
          <button
            type="button"
            onClick={() => setActiveTab('oficina')}
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-slate-300 hover:bg-slate-800"
            aria-label="Configurações da oficina"
          >
            <ClipboardList className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Área Principal */}
      <main className="flex-1 md:pl-64 pb-20 md:pb-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-8">
          {activeTab === 'estoque' && (
            <InventoryTab
              userId={user.uid}
              items={inventory}
              loading={loadingInventory}
              onNotify={notify}
            />
          )}

          {activeTab === 'orcamentos' && (
            <QuotesTab
              userId={user.uid}
              quotes={quotes}
              inventory={inventory}
              settings={settings}
              loading={loadingQuotes}
              onConvertToServiceOrder={handleConvertToServiceOrder}
              onReserveQuoteCode={handleReserveQuoteCode}
              onNotify={notify}
            />
          )}

          {activeTab === 'ordens' && (
            <ServiceOrdersTab
              userId={user.uid}
              orders={orders}
              inventory={inventory}
              settings={settings}
              loading={loadingOrders}
              onReserveOrderCode={handleReserveOrderCode}
              onNotify={notify}
            />
          )}

          {activeTab === 'oficina' && (
            <WorkshopSettingsPanel
              userId={user.uid}
              userEmail={user.email}
              settings={settings}
              onNotify={notify}
            />
          )}
        </div>
      </main>

      {/* Bottom Tab Bar Mobile (Thumb-zone ergonomia Android) */}
      <nav
        aria-label="Navegação principal"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe"
      >
        <div className="grid grid-cols-4 h-15">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
                  active ? 'text-orange-600' : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                {item.icon}
                <span className="text-[10px] font-semibold tracking-tight whitespace-nowrap">
                  {item.shortLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Toast Feedback */}
      {toast && (
        <div className="fixed top-16 md:top-5 right-4 z-50 max-w-sm rounded-xl bg-slate-900 text-white px-4 py-3 text-xs font-semibold shadow-xl border border-slate-800">
          {toast}
        </div>
      )}

      <OfflineIndicator />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppContent />
    </ErrorBoundary>
  );
}
