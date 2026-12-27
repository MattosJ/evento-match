import { Router } from 'express';
import {
  createGroupInvite,
  listGroupInvites,
  listPendingInvites,
  revokeGroupInvite,
} from '../invites/invites.service';
import { requireAuth, resolveOptionalUser } from '../middleware/require-auth';
import {
  codeParamSchema,
  confirmSlotSchema,
  createGroupSchema,
  createInviteSchema,
  groupIdParamSchema,
  groupIdPathParamSchema,
  groupInviteParamsSchema,
  joinGroupSchema,
  replaceAvailabilitySchema,
  updateGroupSchema,
} from './groups.schemas';
import {
  confirmSlot,
  createGroup,
  deleteGroup,
  getGroupView,
  getMyGroups,
  joinGroup,
  leaveGroup,
  replaceAvailability,
  updateGroup,
} from './groups.service';

export const groupsRouter = Router();

/** Cria um grupo: gera code único e adiciona o criador como membro. */
groupsRouter.post('/', requireAuth, async (req, res) => {
  const input = createGroupSchema.parse(req.body);
  const group = await createGroup(req.user, input);
  res.status(201).json({ group });
});

/** Entra em um grupo pelo código (idempotente; grupos restritos exigem convite). */
groupsRouter.post('/join', requireAuth, async (req, res) => {
  const { code } = joinGroupSchema.parse(req.body);
  const result = await joinGroup(req.user, code);
  res.json(result);
});

/** Grupos do usuário autenticado + convites pendentes para o e-mail da conta. */
groupsRouter.get('/my', requireAuth, async (req, res) => {
  const [groups, pendingInvites] = await Promise.all([
    getMyGroups(req.user.id),
    listPendingInvites(req.user.id, req.user.email),
  ]);
  res.json({ groups, pendingInvites });
});

/** Atualiza título/descrição do grupo (somente o criador). */
groupsRouter.patch('/:groupId', requireAuth, async (req, res) => {
  const { groupId } = groupIdPathParamSchema.parse(req.params);
  const input = updateGroupSchema.parse(req.body);
  const group = await updateGroup(req.user.id, groupId, input);
  res.json({ group });
});

/** Sai do grupo removendo disponibilidades e participação (somente membros comuns). */
groupsRouter.delete('/:groupId/leave', requireAuth, async (req, res) => {
  const { groupId } = groupIdPathParamSchema.parse(req.params);
  await leaveGroup(req.user.id, groupId);
  res.status(204).send();
});

/** Exclui o grupo e os dados dependentes (somente o criador). */
groupsRouter.delete('/:groupId', requireAuth, async (req, res) => {
  const { groupId } = groupIdPathParamSchema.parse(req.params);
  await deleteGroup(req.user.id, groupId);
  res.status(204).send();
});

/** Lista os convites por e-mail de um grupo restrito (somente o criador). */
groupsRouter.get('/:id/invites', requireAuth, async (req, res) => {
  const { id } = groupIdParamSchema.parse(req.params);
  const invites = await listGroupInvites(req.user.id, id);
  res.json({ invites });
});

/** Convida um e-mail Google para um grupo restrito (somente o criador). */
groupsRouter.post('/:id/invites', requireAuth, async (req, res) => {
  const { id } = groupIdParamSchema.parse(req.params);
  const { email } = createInviteSchema.parse(req.body);
  const invite = await createGroupInvite(req.user.id, id, email);
  res.status(201).json({ invite });
});

/** Remove um convite pendente de um grupo restrito (somente o criador). */
groupsRouter.delete('/:id/invites/:inviteId', requireAuth, async (req, res) => {
  const { id, inviteId } = groupInviteParamsSchema.parse(req.params);
  await revokeGroupInvite(req.user.id, id, inviteId);
  res.status(204).send();
});

/**
 * Visão do grupo por code (link de convite):
 * - sem sessão ou não-membro → prévia anonimizada (sem membros, nomes ou votos);
 * - membro autenticado → detalhes completos + membros + disponibilidades + match.
 */
groupsRouter.get('/:code', async (req, res) => {
  const { code } = codeParamSchema.parse(req.params);
  const user = await resolveOptionalUser(req);
  const view = await getGroupView(code, user);
  res.json(view);
});

/** Substitui por completo as disponibilidades do usuário logado no grupo. */
groupsRouter.put('/:code/availability', requireAuth, async (req, res) => {
  const { code } = codeParamSchema.parse(req.params);
  const { slots } = replaceAvailabilitySchema.parse(req.body);
  const details = await replaceAvailability(req.user.id, code, slots);
  res.json(details);
});

/** Só o dono confirma o slot final; muda o status para CONFIRMED. */
groupsRouter.post('/:code/confirm', requireAuth, async (req, res) => {
  const { code } = codeParamSchema.parse(req.params);
  const slot = confirmSlotSchema.parse(req.body);
  const group = await confirmSlot(req.user.id, code, slot);
  res.json({ group });
});
