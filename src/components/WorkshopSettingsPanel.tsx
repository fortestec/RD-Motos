import React, { useEffect, useState } from 'react';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { Building2, LogOut, Save, Smartphone } from 'lucide-react';
import { db, handleFirestoreError, logoutUser, OperationType } from '../firebase';
import { FIELD_LIMITS, LOGO_PATH, sanitizeNum, sanitizeStr, type WorkshopSettings } from '../types/workshop';
import { PWAInstallButton } from './PWAInstallButton';

interface WorkshopSettingsPanelProps {
  userId: string;
  userEmail: string | null;
  settings: WorkshopSettings | null;
  onNotify: (msg: string) => void;
}

export const WorkshopSettingsPanel: React.FC<WorkshopSettingsPanelProps> = ({
  userId,
  userEmail,
  settings,
  onNotify,
}) => {
  const [workshopName, setWorkshopName] = useState('RD Motos — Oficina Especializada');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [cnpj, setCnpj] = useState('');
  const [defaultValidityDays, setDefaultValidityDays] = useState('7');
  const [warrantyText, setWarrantyText] = useState(
    'Garantia de 90 dias para mão de obra e peças substituídas na RD Motos.'
  );
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (settings) {
      setWorkshopName(settings.workshopName || 'RD Motos — Oficina Especializada');
      setPhone(settings.phone || '');
      setAddress(settings.address || '');
      setCnpj(settings.cnpj || '');
      setDefaultValidityDays(String(settings.defaultValidityDays || 7));
      setWarrantyText(settings.warrantyText || '');
    }
  }, [settings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);

    const cleanName =
      sanitizeStr(workshopName, FIELD_LIMITS.workshopName) || 'RD Motos — Oficina Especializada';
    const ref = doc(db, 'workshopSettings', userId);

    try {
      if (settings) {
        await updateDoc(ref, {
          workshopName: cleanName,
          phone: sanitizeStr(phone, FIELD_LIMITS.phone),
          address: sanitizeStr(address, FIELD_LIMITS.address),
          cnpj: sanitizeStr(cnpj, FIELD_LIMITS.cnpj),
          warrantyText: sanitizeStr(warrantyText, FIELD_LIMITS.warrantyText),
          defaultValidityDays: Math.min(365, Math.max(1, sanitizeNum(Number(defaultValidityDays), 7))),
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          ownerId: userId,
          workshopName: cleanName,
          phone: sanitizeStr(phone, FIELD_LIMITS.phone),
          address: sanitizeStr(address, FIELD_LIMITS.address),
          cnpj: sanitizeStr(cnpj, FIELD_LIMITS.cnpj),
          warrantyText: sanitizeStr(warrantyText, FIELD_LIMITS.warrantyText),
          defaultValidityDays: Math.min(365, Math.max(1, sanitizeNum(Number(defaultValidityDays), 7))),
          nextQuoteSeq: 1,
          nextOrderSeq: 1,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      onNotify('Dados da oficina atualizados.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `workshopSettings/${userId}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
          Dados da Oficina & App
        </h2>
        <p className="text-sm text-slate-500">
          Estas informações aparecem automaticamente nos orçamentos em PDF e mensagens de WhatsApp
        </p>
      </div>

      <form onSubmit={handleSave} className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 space-y-5">
        <div className="flex items-center gap-4 pb-4 border-b border-slate-100">
          <div className="w-16 h-16 rounded-xl bg-slate-950 p-1.5 shrink-0 overflow-hidden">
            <img
              src={LOGO_PATH}
              alt="Logo RD Motos"
              referrerPolicy="no-referrer"
              className="w-full h-full object-contain"
            />
          </div>
          <div>
            <div className="flex items-center gap-2 font-bold text-slate-900">
              <Building2 className="w-4 h-4 text-orange-600" />
              <span>Identidade nos Documentos</span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              O logotipo da RD Motos já está configurado no aplicativo, PDFs e ícone do Android.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Nome da Oficina
            </label>
            <input
              type="text"
              required
              maxLength={FIELD_LIMITS.workshopName}
              value={workshopName}
              onChange={(e) => setWorkshopName(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm focus:border-orange-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Telefone / WhatsApp da Oficina
            </label>
            <input
              type="text"
              maxLength={FIELD_LIMITS.phone}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="(11) 99999-9999"
              className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm focus:border-orange-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">CNPJ / CPF</label>
            <input
              type="text"
              maxLength={FIELD_LIMITS.cnpj}
              value={cnpj}
              onChange={(e) => setCnpj(e.target.value)}
              placeholder="00.000.000/0001-00"
              className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm font-mono focus:border-orange-500 focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Endereço</label>
            <input
              type="text"
              maxLength={FIELD_LIMITS.address}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Rua das Oficinas, 123 - Centro"
              className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm focus:border-orange-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Validade Padrão dos Orçamentos (dias)
            </label>
            <input
              type="number"
              min="1"
              max="365"
              value={defaultValidityDays}
              onChange={(e) => setDefaultValidityDays(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm font-mono tabular-nums focus:border-orange-500 focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Texto de Garantia / Rodapé do PDF
            </label>
            <textarea
              rows={3}
              maxLength={FIELD_LIMITS.warrantyText}
              value={warrantyText}
              onChange={(e) => setWarrantyText(e.target.value)}
              className="w-full rounded-xl border border-slate-300 p-3 text-sm focus:border-orange-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-orange-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-orange-700 disabled:opacity-60"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Salvando...' : 'Salvar Dados da Oficina'}</span>
          </button>
        </div>
      </form>

      {/* Instalação Android / Conta */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4">
        <div className="flex items-start gap-3">
          <Smartphone className="w-5 h-5 text-orange-600 shrink-0 mt-0.5" />
          <div>
            <h3 className="font-bold text-slate-900">Aplicativo no Android e Web</h3>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
              No Android (Chrome), toque no botão abaixo ou abra o menu <strong>⋮</strong> do
              navegador e selecione <strong>Instalar aplicativo</strong> /{' '}
              <strong>Adicionar à tela inicial</strong> para usar a RD Motos como aplicativo nativo
              com ícone próprio.
            </p>
          </div>
        </div>

        <PWAInstallButton />

        <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-slate-500">
            Conectado como <strong className="text-slate-800">{userEmail || 'Conta Google'}</strong>
          </div>
          <button
            type="button"
            onClick={() => logoutUser()}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <LogOut className="w-4 h-4" />
            <span>Sair da Conta</span>
          </button>
        </div>
      </div>
    </div>
  );
};
