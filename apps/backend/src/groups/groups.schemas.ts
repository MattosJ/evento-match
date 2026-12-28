import { z } from 'zod';
import { itemApprovalModeSchema } from '../items/items.schemas';

/** E-mail normalizado (trim + lowercase) para convites por e-mail. */
const inviteEmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email('E-mail inválido')
  .max(254, 'E-mail muito longo');

const MIN_DATE_STR = '1900-01-01';
const MAX_DATE_STR = '2100-12-31';
const MAX_GROUP_RANGE_DAYS = 400;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

function isValidCalendarDate(value: string): boolean {
  const [yearRaw, monthRaw, dayRaw] = value.split('-');
  const year = Number(yearRaw);
  const month = Number(monthRaw);
  const day = Number(dayRaw);
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

/** Data em texto, no mesmo formato usado em Availability.dateStr. */
const dateStrSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Data deve estar no formato YYYY-MM-DD')
  .refine(isValidCalendarDate, 'Data inválida no calendário')
  .refine(
    (value) => value >= MIN_DATE_STR && value <= MAX_DATE_STR,
    `Data deve estar entre ${MIN_DATE_STR} e ${MAX_DATE_STR}`,
  );

/** Slot de horário, ex.: "19:00" (o app usa grade de horas cheias). */
const hourSlotSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):00$/, 'Horário deve estar no formato HH:00');

/** Código curto do grupo, normalizado para maiúsculas. */
const groupCodeSchema = z
  .string()
  .trim()
  .min(4, 'Código muito curto')
  .max(12, 'Código muito longo')
  .transform((code) => code.toUpperCase());

export const createGroupSchema = z
  .strictObject({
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
  .refine(
    (group) => {
      if (!group.startDate || !group.endDate) return true;
      const start = Date.parse(`${group.startDate}T00:00:00.000Z`);
      const end = Date.parse(`${group.endDate}T00:00:00.000Z`);
      const inclusiveDays = Math.floor((end - start) / MS_PER_DAY) + 1;
      return inclusiveDays <= MAX_GROUP_RANGE_DAYS;
    },
    {
      message: `O intervalo do grupo pode ter no máximo ${MAX_GROUP_RANGE_DAYS} dias`,
      path: ['endDate'],
    },
  )
  .refine((group) => group.slotStartHour < group.slotEndHour, {
    message: 'slotStartHour deve ser menor que slotEndHour',
  });

export const updateGroupSchema = z
  .strictObject({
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

export const joinGroupSchema = z.strictObject({
  code: groupCodeSchema,
});

const slotSchema = z.strictObject({
  dateStr: dateStrSchema,
  hourSlot: hourSlotSchema.nullish(),
});

export const replaceAvailabilitySchema = z.strictObject({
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

export const createInviteSchema = z.strictObject({
  email: inviteEmailSchema,
});

export type CreateGroupInput = z.infer<typeof createGroupSchema>;
export type UpdateGroupInput = z.infer<typeof updateGroupSchema>;
export type SlotInput = z.infer<typeof slotSchema>;
