import type { ItemApprovalMode } from '../types';

export interface ItemApprovalOption {
  value: ItemApprovalMode;
  label: string;
  description: string;
}

/** Opções exibidas nos formulários de criação/edição e na seção "O que levar". */
export const ITEM_APPROVAL_OPTIONS: ItemApprovalOption[] = [
  {
    value: 'CREATOR_OR_MAJORITY',
    label: 'Criador ou maioria dos membros',
    description:
      'O criador pode aprovar ou rejeitar sugestões, ou os membros aprovam automaticamente por maioria de votos.',
  },
  {
    value: 'CREATOR_ONLY',
    label: 'Somente o criador',
    description: 'Apenas o criador aprova ou rejeita as sugestões dos membros.',
  },
  {
    value: 'MAJORITY_ONLY',
    label: 'Somente maioria dos membros',
    description:
      'A aprovação depende apenas da votação por maioria dos membros ativos; o criador não decide manualmente.',
  },
];

export const ITEM_APPROVAL_LABELS: Record<ItemApprovalMode, string> = {
  CREATOR_OR_MAJORITY: 'Criador ou maioria dos membros',
  CREATOR_ONLY: 'Somente o criador',
  MAJORITY_ONLY: 'Somente maioria dos membros',
};

export function itemApprovalDescription(mode: ItemApprovalMode): string {
  return (
    ITEM_APPROVAL_OPTIONS.find((option) => option.value === mode)?.description ??
    ITEM_APPROVAL_OPTIONS[0]!.description
  );
}
