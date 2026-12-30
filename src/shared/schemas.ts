import { z } from 'zod';
import { isValidIsoDate } from './working-days';

export const matriculeSchema = z
  .string()
  .trim()
  .min(3, 'Le matricule doit contenir au moins 3 caractères')
  .max(32, 'Le matricule ne doit pas dépasser 32 caractères')
  .regex(/^[A-Za-z0-9-]+$/, 'Le matricule ne peut contenir que des lettres, chiffres et tirets')
  .transform((v) => v.toUpperCase());

export const passwordSchema = z
  .string()
  .min(8, 'Le mot de passe doit contenir au moins 8 caractères')
  .max(128, 'Le mot de passe est trop long');

export const loginSchema = z.object({
  matricule: matriculeSchema,
  password: z.string().min(1, 'Le mot de passe est requis').max(128),
  rememberMe: z.boolean().default(false),
});

export const resetRequestSchema = z.object({
  matricule: matriculeSchema,
});

export const resetConfirmSchema = z.object({
  matricule: matriculeSchema,
  token: z.string().trim().min(6, 'Jeton invalide').max(128),
  newPassword: passwordSchema,
});

export const createLeaveRequestSchema = z
  .object({
    leaveTypeId: z.number().int().positive('Le type de congé est requis'),
    startDate: z.string().refine(isValidIsoDate, 'Date de début invalide'),
    endDate: z.string().refine(isValidIsoDate, 'Date de fin invalide'),
    halfDay: z.enum(['none', 'morning', 'afternoon']).default('none'),
    reason: z
      .string()
      .trim()
      .min(3, 'Le motif doit contenir au moins 3 caractères')
      .max(400, 'Le motif ne doit pas dépasser 400 caractères'),
  })
  .refine((data) => data.startDate <= data.endDate, {
    message: 'La date de fin doit être postérieure ou égale à la date de début',
    path: ['endDate'],
  });

export const updateLeaveRequestSchema = z
  .object({
    leaveTypeId: z.number().int().positive('Le type de congé est requis').optional(),
    startDate: z.string().refine(isValidIsoDate, 'Date de début invalide').optional(),
    endDate: z.string().refine(isValidIsoDate, 'Date de fin invalide').optional(),
    halfDay: z.enum(['none', 'morning', 'afternoon']).optional(),
    reason: z
      .string()
      .trim()
      .min(3, 'Le motif doit contenir au moins 3 caractères')
      .max(400, 'Le motif ne doit pas dépasser 400 caractères')
      .optional(),
  })
  .refine((data) => {
    if (data.startDate && data.endDate) {
      return data.startDate <= data.endDate;
    }
    return true;
  }, {
    message: 'La date de fin doit être postérieure ou égale à la date de début',
    path: ['endDate'],
  });

export const processApprovalSchema = z.object({
  decision: z.enum(['approve', 'reject']),
  comment: z
    .string()
    .trim()
    .min(1, 'Un commentaire est obligatoire pour toute décision.')
    .max(400, 'Le commentaire ne doit pas dépasser 400 caractères'),
});

export const createHrUserSchema = z.object({
  matricule: matriculeSchema,
  firstName: z.string().trim().min(1, 'Le prénom est requis').max(80),
  lastName: z.string().trim().min(1, 'Le nom est requis').max(80),
  email: z.string().trim().email('Adresse e-mail invalide').max(160),
  teamId: z.number().int().positive('Une équipe est requise.'),
  timeZone: z.string().trim().min(2).max(64).default('Europe/Paris'),
  initialPassword: passwordSchema,
});

export const createUserSchema = z.object({
  matricule: matriculeSchema,
  firstName: z.string().trim().min(1, 'Le prénom est requis').max(80),
  lastName: z.string().trim().min(1, 'Le nom est requis').max(80),
  email: z.string().trim().email('Adresse e-mail invalide').max(160),
  role: z.enum(['agent', 'manager', 'hr']),
  teamId: z.number().int().positive().nullable(),
  timeZone: z.string().trim().min(2).max(64).default('Europe/Paris'),
  initialPassword: passwordSchema,
}).refine((input) => input.role !== 'agent' || input.teamId !== null, {
  message: 'Un agent doit être associé à une équipe gérée par un manager.',
  path: ['teamId'],
});

export const createEstablishmentSchema = z.object({
  name: z.string().trim().min(2, 'Le nom de l’établissement est requis').max(128),
  code: z.string().trim().min(2).max(64).regex(/^[A-Za-z0-9_-]+$/).transform((value) => value.toUpperCase()),
  admin: z.object({
    matricule: matriculeSchema,
    firstName: z.string().trim().min(1).max(80),
    lastName: z.string().trim().min(1).max(80),
    email: z.string().trim().email().max(160),
    initialPassword: passwordSchema,
  }),
});

export const createHolidaySchema = z.object({
  holidayDate: z.string().refine(isValidIsoDate, 'Date invalide'),
  label: z.string().trim().min(2, 'Le libellé est requis').max(120),
});

export const createTeamSchema = z.object({
  name: z.string().trim().min(2, 'Le nom de l\'équipe est requis').max(100),
  managerUserId: z.number().int().positive().nullable(),
});

export const updateConfigSchema = z.object({
  monthlyAccrualDays: z
    .number()
    .min(0.5, 'Minimum 0,5 jour par mois')
    .max(10, 'Maximum 10 jours par mois'),
});

export const runAccrualSchema = z
  .object({
    periodKey: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}$/, 'Période invalide (format attendu : YYYY-MM)')
      .optional(),
  })
  .default({});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Le mot de passe actuel est requis').max(128),
  newPassword: passwordSchema,
});

export const updateUserSchema = z
  .object({
    firstName: z.string().trim().min(1, 'Le prénom est requis').max(80).optional(),
    lastName: z.string().trim().min(1, 'Le nom est requis').max(80).optional(),
    email: z.string().trim().email('Adresse e-mail invalide').max(160).optional(),
    role: z.enum(['agent', 'manager', 'hr']).optional(),
    teamId: z.number().int().positive().nullable().optional(),
    timeZone: z.string().trim().min(2).max(64).optional(),
    isActive: z.boolean().optional(),
    unlockAccount: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Au moins un champ à mettre à jour est requis',
  });

export const updateTeamSchema = z
  .object({
    name: z.string().trim().min(2, 'Le nom de l\'équipe est requis').max(100).optional(),
    managerUserId: z.number().int().positive().nullable().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Au moins un champ à mettre à jour est requis',
  });

export const updateTeamMembersSchema = z.object({
  agentUserIds: z.array(z.number().int().positive()).max(500).refine(
    (ids) => new Set(ids).size === ids.length,
    'Un agent ne peut être sélectionné qu’une seule fois.',
  ),
});

export const createLeaveTypeSchema = z.object({
  code: z.string().trim().min(2, 'Le code doit contenir au moins 2 caractères').max(64).regex(/^[A-Z0-9_]+$/, 'Le code ne peut contenir que des lettres majuscules, chiffres et underscores'),
  label: z.string().trim().min(2, 'Le libellé est requis').max(128),
  isActive: z.boolean().default(true),
  isSystem: z.boolean().default(false),
});

export const updateLeaveTypeSchema = z.object({
  label: z.string().trim().min(2, 'Le libellé est requis').max(128).optional(),
  isActive: z.boolean().optional(),
  isSystem: z.boolean().optional(),
}).refine((data) => Object.keys(data).length > 0, {
  message: 'Au moins un champ à mettre à jour est requis',
});

export const manualBalanceAdjustmentSchema = z.object({
  userId: z.number().int().positive('Identifiant utilisateur invalide'),
  daysDelta: z
    .number()
    .finite()
    .min(-365, 'Le delta ne peut pas dépasser 365 jours')
    .max(365, 'Le delta ne peut pas dépasser 365 jours')
    .refine((v) => v !== 0, 'Le delta doit être différent de zéro'),
  reason: z.string().trim().min(3, 'Le motif doit contenir au moins 3 caractères').max(512),
});

export const approvalWorkflowConfigSchema = z.object({
  configKey: z.string().trim().min(1, 'La clé est requise').max(128),
  configValue: z.string().trim().min(1, 'La valeur est requise'),
});

export const importLegalHolidaysSchema = z.object({
  year: z.coerce.number().int().min(2000).max(2100),
  includeAlsaceMoselle: z.boolean().default(false),
});

export const companySettingsSchema = z.object({
  companyName: z.string().trim().min(2, 'Le nom de la société est requis').max(160),
  legalForm: z.string().trim().max(80).default(''),
  siret: z.string().trim().max(32).default(''),
  address: z.string().trim().max(400).default(''),
  phone: z.string().trim().max(40).default(''),
  contactEmail: z.string().trim().email('Adresse e-mail invalide').or(z.literal('')).default(''),
  timeZone: z.string().trim().min(2).max(64).default('Europe/Paris'),
  workingDays: z.array(z.number().int().min(0).max(6))
    .min(1, 'Sélectionnez au moins un jour ouvré')
    .max(7)
    .refine((days) => new Set(days).size === days.length, 'Jours en doublon'),
  startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Format d’heure attendu : HH:MM'),
  endTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Format d’heure attendu : HH:MM'),
  dailyHours: z.coerce.number().min(0.5).max(12),
  accrualRule: z.string().trim().max(400).default(''),
  privacyContactEmail: z.string().trim().email('Adresse e-mail invalide').or(z.literal('')).default(''),
  dpoName: z.string().trim().max(160).default(''),
  customDomain: z.string().trim().max(160).default(''),
  brandColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/, 'Couleur hexadécimale attendue (#RRGGBB)').default('#141517'),
  logoUrl: z.string().trim().max(512).default(''),
}).refine((data) => data.startTime < data.endTime, {
  message: 'L’heure de fin doit être postérieure à l’heure de début',
  path: ['endTime'],
});
