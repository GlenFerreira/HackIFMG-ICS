import { Loader2, Save, Sliders } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { api, ApiError } from '../lib/api';

export function SettingsPage() {
  const { refreshSchoolName } = useAuth();
  const [schoolName, setSchoolName] = useState('Escola Modelo');
  const [matchThreshold, setMatchThreshold] = useState(0.5);
  const [cooldownSeconds, setCooldownSeconds] = useState(10);
  const [allowSelfRegistration, setAllowSelfRegistration] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    api
      .getSettings()
      .then(({ settings }) => {
        if (settings.school_name) setSchoolName(settings.school_name);
        if (typeof settings.match_threshold === 'number') setMatchThreshold(settings.match_threshold);
        if (typeof settings.cooldown_seconds === 'number') setCooldownSeconds(settings.cooldown_seconds);
        if (typeof settings.allow_self_registration === 'boolean') {
          setAllowSelfRegistration(settings.allow_self_registration);
        }
      })
      .finally(() => setLoading(false));
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      await api.updateSettings({
        school_name: schoolName,
        match_threshold: matchThreshold,
        cooldown_seconds: cooldownSeconds,
        allow_self_registration: allowSelfRegistration,
      });
      await refreshSchoolName();
      setFeedback({ type: 'success', text: 'Configurações salvas com sucesso!' });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Erro ao salvar configurações.',
      });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <p className="text-sm text-slate-500">Carregando configurações...</p>;
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Configurações do Sistema</h1>
        <p className="text-sm text-slate-500">
          Ajuste a precisão do reconhecimento facial, tempo de cooldown da portaria e permissões de cadastro.
        </p>
      </div>

      <form
        onSubmit={(e) => void handleSave(e)}
        className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs"
      >
        {feedback && (
          <div
            className={`rounded-lg border px-4 py-3 text-sm font-medium ${
              feedback.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-rose-200 bg-rose-50 text-rose-700'
            }`}
          >
            {feedback.text}
          </div>
        )}

        <div>
          <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600">
            Nome da Escola / Instituição
          </label>
          <input
            type="text"
            required
            minLength={2}
            value={schoolName}
            onChange={(e) => setSchoolName(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
          />
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
          <div className="mb-2 flex items-center justify-between">
            <label className="flex items-center gap-2 text-sm font-semibold text-slate-800">
              <Sliders className="h-4 w-4 text-indigo-600" />
              Limiar de Distância Facial (Threshold)
            </label>
            <span className="rounded-md bg-indigo-100 px-2 py-0.5 text-xs font-bold text-indigo-800">
              {matchThreshold.toFixed(2)}
            </span>
          </div>
          <input
            type="range"
            min={0.35}
            max={0.65}
            step={0.01}
            value={matchThreshold}
            onChange={(e) => setMatchThreshold(Number(e.target.value))}
            className="w-full accent-indigo-600"
          />
          <div className="mt-1 flex justify-between text-[11px] text-slate-500">
            <span>0.35 (Muito rigoroso)</span>
            <span>0.50 (Recomendado)</span>
            <span>0.65 (Mais flexível)</span>
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600">
            Cooldown entre Registros do Mesmo Usuário (segundos)
          </label>
          <input
            type="number"
            min={0}
            max={300}
            value={cooldownSeconds}
            onChange={(e) => setCooldownSeconds(Number(e.target.value))}
            className="w-40 rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
          />
          <p className="mt-1 text-xs text-slate-500">
            Evita que a câmera automática gere vários logs seguidos enquanto o aluno passa pela catraca.
          </p>
        </div>

        <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 p-4">
          <input
            type="checkbox"
            checked={allowSelfRegistration}
            onChange={(e) => setAllowSelfRegistration(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
          />
          <div>
            <p className="text-sm font-semibold text-slate-800">
              Permitir auto-cadastro pela tela inicial
            </p>
            <p className="text-xs text-slate-500">
              Quando ativo, alunos, professores e servidores administrativos podem criar o próprio cadastro e enviar a foto facial. Porteiros e Administradores continuam sendo criados exclusivamente por um Admin.
            </p>
          </div>
        </label>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-60"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          Salvar Configurações
        </button>
      </form>
    </div>
  );
}
