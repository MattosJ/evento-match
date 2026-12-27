import { z } from 'zod';
import { itemApprovalModeSchema } from '../items/items.schemas';

/** E-mail normalizado (trim + lowercase) para convites por e-mail. */
export const inviteEmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email('E-mail inválido')
  .max(254, 'E-mail muito longo');

/** Data em texto, no mesmo formato usado em Availability.dateStr. */
export const dateStrSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Data deve estar no formato YYYY-MM-DD');

/** Slot de horário, ex.: "19:00". */
export const hourSlotSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Horário deve estar no formato HH:mm');

/** Código curto do grupo, normalizado para maiúsculas. */
export const groupCodeSchema = z
  .string()
  .trim()
  .min(4, 'Código muito curto')
  .max(12, 'Código muito longo')
  .transform((code) => code.toUpperCase());

export const createGroupSchema = z
  .object({
    title: z.string().trim().min(1, 'Título obrigatório').max(120),
    mode: z.enum(['DAY', 'DAY_TIME']).default('DAY'),
    matchRule: z.enum(['ALL', 'MAJORITY']).default('MAJORITY'),
    startDate: dateStrSchema.nullish(),
    endDate: dateStrSchema.nullish(),
    slotStartHour: z.number().int().min(0).max(23).default(8),
    slotEndHour: z.number().int().min(1).max(24).default(22),
    creatorOnlyInvite: z.boolean().default(false),
    itemApprovalMode: itemApprovalModeSchema.default('CREATOR_OR_MAJORITY'),
  })
  .refine((group) => !group.startDate || !group.endDate || group.startDate <= group.endDate, {
    message: 'startDate deve ser anterior ou igual a endDate',
    path: ['endDate'],
  })
  .refine((group) => group.slotStartHour < group.slotEndHour, {
    message: 'slotStartHour deve ser menor que slotEndHour',
  });

export const updateGroupSchema = z
  .object({
    title: z.string().trim().min(1, 'Título obrigatório').max(120).optional(),
    description: z.string().trim().max(500, 'Descrição muito longa').nullable().optional(),
    itemApprovalMode: itemApprovalModeSchema.optional(),
  })
  .refine(
    (input) =>
      input.title !== undefined ||
      input.description !== undefined ||
      input.itemApprovalMode !== undefined,
    {
      message: 'Informe ao menos um campo para atualizar',
    },
  );

export const joinGroupSchema = z.object({
  code: groupCodeSchema,
});

export const slotSchema = z.object({
  dateStr: dateStrSchema,
  hourSlot: hourSlotSchema.nullish(),
});

export const replaceAvailabilitySchema = z.object({
  slots: z.array(slotSchema).max(500, 'Muitos slots informados'),
});

export const confirmSlotSchema = slotSchema;

export const codeParamSchema = z.object({
  code: groupCodeSchema,
});

export const groupIdParamSchema = z.object({
  id: z.string().trim().min(1, 'Grupo inválido'),
});

export const groupIdPathParamSchema = z.object({
  groupId: z.string().trim().min(1, 'Grupo inválido'),
});

export const groupInviteParamsSchema = z.object({
  id: z.string().trim().min(1, 'Grupo inválido'),
  inviteId: z.string().trim().min(1, 'Convite inválido'),
});

export const inviteIdParamSchema = z.object({
  inviteId: z.string().trim().min(1, 'Convite inválido'),
});

export const createInviteSchema = z.object({
  email: inviteEmailSchema,
});

export type CreateGroupInput = z.infer<typeof createGroupSchema>;
export type UpdateGroupInput = z.infer<typeof updateGroupSchema>;
export type SlotInput = z.infer<typeof slotSchema>;
