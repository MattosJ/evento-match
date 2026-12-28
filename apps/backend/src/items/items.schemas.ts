import { z } from 'zod';

export const itemApprovalModeSchema = z.enum([
  'CREATOR_ONLY',
  'CREATOR_OR_MAJORITY',
  'MAJORITY_ONLY',
]);

export const createEventItemSchema = z.strictObject({
  name: z.string().trim().min(1, 'Nome do item obrigatório').max(120, 'Nome do item muito longo'),
  quantity: z.string().trim().max(80, 'Quantidade muito longa').nullable().optional(),
});

export const itemDecisionSchema = z.strictObject({
  decision: z.enum(['APPROVED', 'REJECTED']),
});

export const eventItemParamsSchema = z.object({
  groupId: z.string().trim().min(1, 'Grupo inválido'),
  itemId: z.string().trim().min(1, 'Item inválido'),
});

export type CreateEventItemInput = z.infer<typeof createEventItemSchema>;
export type ItemDecisionInput = z.infer<typeof itemDecisionSchema>;
