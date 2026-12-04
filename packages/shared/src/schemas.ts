import { z } from 'zod';
import { FACE_DESCRIPTOR_LENGTH, isValidFaceDescriptor } from './face-math.js';
import { SELF_REGISTERABLE_ROLES, USER_ROLES } from './types.js';

export const userRoleSchema = z.enum(USER_ROLES);
export const selfRegisterRoleSchema = z.enum(SELF_REGISTERABLE_ROLES);
export const accessDirectionSchema = z.enum(['entry', 'exit']);

export const faceDescriptorSchema = z
  .array(z.number().finite())
  .length(FACE_DESCRIPTOR_LENGTH, `O descritor facial deve conter exatamente ${FACE_DESCRIPTOR_LENGTH} valores.`)
  .refine((arr) => isValidFaceDescriptor(arr), {
    message: 'Descritor facial inválido (vetor zerado ou corrompido).',
  });

export const loginSchema = z.object({
  email: z.string().trim().email('E-mail inválido.'),
  password: z.string().min(6, 'A senha deve ter pelo menos 6 caracteres.'),
});

/**
 * Auto-cadastro: permite apenas aluno, professor ou administrativo.
 * Nunca permite que o próprio usuário escolha 'admin' ou 'portaria'.
 */
export const selfRegisterSchema = z.object({
  full_name: z.string().trim().min(2, 'Informe o nome completo.').max(120),
  email: z.string().trim().email('E-mail inválido.'),
  password: z.string().min(6, 'A senha deve ter no mínimo 6 caracteres.').max(100),
  role: selfRegisterRoleSchema.default('aluno'),
  registration_code: z.string().trim().max(40).optional().nullable(),
  department_or_class: z.string().trim().max(80).optional().nullable(),
  phone: z.string().trim().max(30).optional().nullable(),
  face_descriptor: faceDescriptorSchema.optional(),
  photo_base64: z.string().max(4_000_000).optional().nullable(),
  quality_score: z.number().min(0).max(1).optional().nullable(),
});

/**
 * Criação de usuário pelo Admin (pode criar qualquer perfil: admin, portaria, aluno, professor, administrativo).
 */
export const adminCreateUserSchema = z.object({
  full_name: z.string().trim().min(2, 'Informe o nome completo.').max(120),
  email: z.string().trim().email('E-mail inválido.'),
  password: z.string().min(6, 'A senha deve ter no mínimo 6 caracteres.').max(100),
  role: userRoleSchema,
  registration_code: z.string().trim().max(40).optional().nullable(),
  department_or_class: z.string().trim().max(80).optional().nullable(),
  phone: z.string().trim().max(30).optional().nullable(),
  is_active: z.boolean().optional().default(true),
  face_descriptor: faceDescriptorSchema.optional(),
  photo_base64: z.string().max(4_000_000).optional().nullable(),
  quality_score: z.number().min(0).max(1).optional().nullable(),
});

/**
 * Edição do próprio cadastro: NÃO aceita role nem is_active.
 */
export const updateSelfProfileSchema = z.object({
  full_name: z.string().trim().min(2, 'Informe o nome completo.').max(120).optional(),
  registration_code: z.string().trim().max(40).optional().nullable(),
  department_or_class: z.string().trim().max(80).optional().nullable(),
  phone: z.string().trim().max(30).optional().nullable(),
});

/**
 * Edição de qualquer usuário pelo Admin.
 */
export const adminUpdateUserSchema = updateSelfProfileSchema.extend({
  role: userRoleSchema.optional(),
  is_active: z.boolean().optional(),
  password: z.string().min(6, 'A nova senha deve ter no mínimo 6 caracteres.').max(100).optional(),
});

/**
 * Cadastro/atualização de biometria facial a partir de 1 foto.
 */
export const enrollFaceSchema = z.object({
  user_id: z.string().uuid().optional(),
  descriptor: faceDescriptorSchema,
  photo_base64: z.string().max(4_000_000).optional().nullable(),
  quality_score: z.number().min(0).max(1).optional().nullable(),
  model_version: z.string().max(80).optional().default('face-api-resnet34-128d'),
});

/**
 * Requisição de reconhecimento facial na portaria.
 */
export const recognizeFaceSchema = z.object({
  descriptor: faceDescriptorSchema,
  direction: accessDirectionSchema.default('entry'),
  gate_name: z.string().trim().min(1).max(80).optional().default('Portaria Principal'),
  snapshot_base64: z.string().max(4_000_000).optional().nullable(),
});

/**
 * Configurações escolares (Admin).
 */
export const updateSettingsSchema = z.object({
  school_name: z.string().trim().min(2).max(120).optional(),
  match_threshold: z.number().min(0.25).max(0.80).optional(),
  cooldown_seconds: z.number().int().min(0).max(300).optional(),
  allow_self_registration: z.boolean().optional(),
});
