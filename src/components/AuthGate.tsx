import React, { useState } from 'react';
import { ShieldCheck, Smartphone, Wrench } from 'lucide-react';
import { loginWithGoogle } from '../firebase';
import { LOGO_PATH } from '../types/workshop';
import { PWAInstallButton } from './PWAInstallButton';

export const AuthGate: React.FC = () => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleLogin = async () => {
    setLoading(true);
    setError(null);
    try {
      await loginWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Não foi possível entrar.';
      setError(msg.includes('popup-closed') ? 'Login cancelado.' : 'Falha ao conectar com sua conta Google.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6 sm:p-8 shadow-2xl">
        <div className="flex flex-col items-center text-center">
          <div className="w-28 h-28 rounded-2xl overflow-hidden bg-slate-950 border border-slate-800 p-1.5 shadow-lg">
            <img
              src={LOGO_PATH}
              alt="Logo RD Motos Oficina Especializada"
              referrerPolicy="no-referrer"
              className="w-full h-full object-contain"
            />
          </div>

          <h1 className="mt-5 font-display text-3xl font-extrabold tracking-tight text-white">
            RD MOTOS
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Gestão de Oficina · Estoque, Orçamentos e Ordens de Serviço
          </p>
        </div>

        <div className="mt-6 space-y-2.5 border-y border-slate-800 py-4 text-xs text-slate-300">
          <div className="flex items-center gap-2.5">
            <Wrench className="w-4 h-4 text-orange-500 shrink-0" />
            <span>Controle de peças, orçamentos em PDF e envio direto no WhatsApp</span>
          </div>
          <div className="flex items-center gap-2.5">
            <Smartphone className="w-4 h-4 text-orange-500 shrink-0" />
            <span>Sincronizado em tempo real entre computador Web e celular Android</span>
          </div>
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-4 h-4 text-orange-500 shrink-0" />
            <span>Dados protegidos na nuvem vinculados à sua conta Google</span>
          </div>
        </div>

        {error && (
          <div className="mt-4 rounded-xl border border-red-900/60 bg-red-950/60 px-3.5 py-2.5 text-xs text-red-200">
            {error}
          </div>
        )}

        <div className="mt-6 space-y-3">
          <button
            type="button"
            onClick={handleLogin}
            disabled={loading}
            className="w-full min-h-[48px] flex items-center justify-center gap-3 rounded-xl bg-orange-600 px-5 py-3 text-sm font-bold text-white hover:bg-orange-500 active:scale-[0.99] transition-all disabled:opacity-60"
          >
            <svg className="w-5 h-5" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="currentColor"
                d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81z"
              />
            </svg>
            <span>{loading ? 'Conectando...' : 'Entrar com Google'}</span>
          </button>

          <PWAInstallButton />
        </div>
      </div>
    </div>
  );
};
