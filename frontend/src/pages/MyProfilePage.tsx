import {
  CheckCircle2,
  Loader2,
  Save,
  ScanFace,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { ROLE_METADATA } from '@school-access/shared';
import { FaceCaptureWidget } from '../components/FaceCaptureWidget';
import { RoleBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { api, ApiError } from '../lib/api';
import type { ExtractedFaceData } from '../lib/faceEngine';

export function MyProfilePage() {
  const { user, refreshUser } = useAuth();

  const [fullName, setFullName] = useState('');
  const [registrationCode, setRegistrationCode] = useState('');
  const [departmentOrClass, setDepartmentOrClass] = useState('');
  const [phone, setPhone] = useState('');

  const [savingProfile, setSavingProfile] = useState(false);
  const [savingFace, setSavingFace] = useState(false);
  const [profileMsg, setProfileMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [faceMsg, setFaceMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (user) {
      setFullName(user.full_name);
      setRegistrationCode(user.registration_code ?? '');
      setDepartmentOrClass(user.department_or_class ?? '');
      setPhone(user.phone ?? '');
    }
  }, [user]);

  if (!user) return null;

  const meta = ROLE_METADATA[user.role];

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setProfileMsg(null);
    try {
      await api.updateMyProfile({
        full_name: fullName,
        registration_code: registrationCode || null,
        department_or_class: departmentOrClass || null,
        phone: phone || null,
      });
      await refreshUser();
      setProfileMsg({ type: 'success', text: 'Seus dados cadastrais foram atualizados!' });
    } catch (err) {
      setProfileMsg({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Erro ao atualizar seus dados.',
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleFaceCaptured = async (data: ExtractedFaceData) => {
    setSavingFace(true);
    setFaceMsg(null);
    try {
      await api.enrollFace({
        descriptor: data.descriptor,
        photo_base64: data.photoBase64,
        quality_score: data.score,
      });
      await refreshUser();
      setFaceMsg({
        type: 'success',
        text: 'Rosto cadastrado com sucesso! Na próxima vez você já poderá entrar na portaria apenas olhando para a câmera.',
      });
    } catch (err) {
      setFaceMsg({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Erro ao salvar sua biometria facial.',
      });
    } finally {
      setSavingFace(false);
    }
  };

  const handleRemoveFace = async () => {
    if (!window.confirm('Deseja remover sua foto facial cadastrada? Você precisará recadastrar para entrar na portaria.')) {
      return;
    }
    setSavingFace(true);
    setFaceMsg(null);
    try {
      await api.deleteFace(user.id);
      await refreshUser();
      setFaceMsg({ type: 'success', text: 'Biometria facial removida.' });
    } catch (err) {
      setFaceMsg({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Erro ao remover biometria.',
      });
    } finally {
      setSavingFace(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Meu Cadastro & Reconhecimento Facial</h1>
        <p className="text-sm text-slate-500">
          Mantenha seus dados pessoais e sua foto facial atualizados para acesso rápido na portaria.
        </p>
      </div>

      {/* Status Biométrico */}
      <div
        className={`flex flex-wrap items-center justify-between gap-4 rounded-2xl border p-5 ${
          user.has_face_enrolled
            ? 'border-emerald-200 bg-emerald-50/70'
            : 'border-amber-200 bg-amber-50/70'
        }`}
      >
        <div className="flex items-center gap-4">
          {user.avatar_url ? (
            <img
              src={user.avatar_url}
              alt={user.full_name}
              className="h-16 w-16 rounded-2xl border-2 border-white object-cover shadow-sm"
            />
          ) : (
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-white text-indigo-600 shadow-xs">
              <ScanFace className="h-8 w-8" />
            </div>
          )}
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold text-slate-900">{user.full_name}</h2>
              <RoleBadge role={user.role} />
            </div>
            {user.has_face_enrolled ? (
              <p className="mt-1 flex items-center gap-1.5 text-sm font-medium text-emerald-800">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                Biometria facial ativa — pronto para acessar a portaria somente com o rosto!
              </p>
            ) : (
              <p className="mt-1 flex items-center gap-1.5 text-sm font-medium text-amber-800">
                <ShieldAlert className="h-4 w-4 text-amber-600" />
                Você ainda não cadastrou seu rosto. Envie ou capture 1 foto abaixo.
              </p>
            )}
          </div>
        </div>

        {user.has_face_enrolled && (
          <button
            type="button"
            disabled={savingFace}
            onClick={() => void handleRemoveFace()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Remover Biometria
          </button>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Formulário de Dados Próprios */}
        <form
          onSubmit={(e) => void handleSaveProfile(e)}
          className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs"
        >
          <div>
            <h3 className="text-base font-bold text-slate-900">Meus Dados Pessoais</h3>
            <p className="text-xs text-slate-500">
              Você pode editar apenas o seu próprio cadastro. Alterações de perfil (role) são exclusivas do setor Administrativo.
            </p>
          </div>

          {profileMsg && (
            <div
              className={`rounded-lg border px-3 py-2 text-xs font-medium ${
                profileMsg.type === 'success'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-rose-200 bg-rose-50 text-rose-700'
              }`}
            >
              {profileMsg.text}
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">E-mail</label>
            <input
              type="email"
              disabled
              value={user.email}
              className="w-full rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 text-sm text-slate-500"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Nome Completo *
            </label>
            <input
              type="text"
              required
              minLength={2}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                {meta.registrationLabel}
              </label>
              <input
                type="text"
                value={registrationCode}
                onChange={(e) => setRegistrationCode(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                {meta.departmentLabel}
              </label>
              <input
                type="text"
                value={departmentOrClass}
                onChange={(e) => setDepartmentOrClass(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Telefone / WhatsApp
            </label>
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
            />
          </div>

          <button
            type="submit"
            disabled={savingProfile}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-60"
          >
            {savingProfile ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}
            Salvar Meu Cadastro
          </button>
        </form>

        {/* Cadastro Facial (1 Foto) */}
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              {user.has_face_enrolled ? 'Atualizar Minha Foto Facial' : 'Cadastrar Meu Rosto (1 Foto)'}
            </h3>
            <p className="text-xs text-slate-500">
              Basta 1 foto frontal bem iluminada (sem óculos escuros ou boné). Ao capturar ou enviar, sua biometria é salva automaticamente.
            </p>
          </div>

          {savingFace && (
            <div className="flex items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-700">
              <Loader2 className="h-4 w-4 animate-spin" />
              Salvando vetor biométrico 128D no banco de dados...
            </div>
          )}

          {faceMsg && (
            <div
              className={`rounded-lg border px-3 py-2 text-xs font-medium ${
                faceMsg.type === 'success'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-rose-200 bg-rose-50 text-rose-700'
              }`}
            >
              {faceMsg.text}
            </div>
          )}

          <FaceCaptureWidget
            existingPhotoUrl={user.avatar_url}
            actionLabel="Capturar e Salvar Meu Rosto"
            onCaptured={(data) => void handleFaceCaptured(data)}
          />
        </div>
      </div>
    </div>
  );
}
