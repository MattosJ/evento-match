import { Router } from 'express';
import { requireAuth, resolveOptionalUser } from '../middleware/require-auth';
import {
  codeParamSchema,
  confirmSlotSchema,
  createGroupSchema,
  joinGroupSchema,
  replaceAvailabilitySchema,
} from './groups.schemas';
import {
  confirmSlot,
  createGroup,
  getGroupView,
  getMyGroups,
  joinGroup,
  replaceAvailability,
} from './groups.service';

export const groupsRouter = Router();

/** Cria um grupo: gera code único e adiciona o criador como membro. */
groupsRouter.post('/', requireAuth, async (req, res) => {
  const input = createGroupSchema.parse(req.body);
  const group = await createGroup(req.user, input);
  res.status(201).json({ group });
});

/** Entra em um grupo pelo código (idempotente). */
groupsRouter.post('/join', requireAuth, async (req, res) => {
  const { code } = joinGroupSchema.parse(req.body);
  const result = await joinGroup(req.user.id, code);
  res.json(result);
});

/** Grupos do usuário autenticado (criados ou ingressados via convite) com métricas. */
groupsRouter.get('/my', requireAuth, async (req, res) => {
  const groups = await getMyGroups(req.user.id);
  res.json({ groups });
});

/**
 * Visão do grupo por code (link de convite):
 * - sem sessão ou não-membro → prévia anonimizada (sem membros, nomes ou votos);
 * - membro autenticado → detalhes completos + membros + disponibilidades + match.
 */
groupsRouter.get('/:code', async (req, res) => {
  const { code } = codeParamSchema.parse(req.params);
  const user = await resolveOptionalUser(req);
  const view = await getGroupView(code, user?.id);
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
