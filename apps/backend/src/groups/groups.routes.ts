import { Router } from 'express';
import { requireAuth } from '../middleware/require-auth';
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
  getGroupDetails,
  getMyGroups,
  joinGroup,
  replaceAvailability,
} from './groups.service';

export const groupsRouter = Router();

groupsRouter.use(requireAuth);

/** Cria um grupo: gera code único e adiciona o criador como membro. */
groupsRouter.post('/', async (req, res) => {
  const input = createGroupSchema.parse(req.body);
  const group = await createGroup(req.user, input);
  res.status(201).json({ group });
});

/** Entra em um grupo pelo código (idempotente). */
groupsRouter.post('/join', async (req, res) => {
  const { code } = joinGroupSchema.parse(req.body);
  const result = await joinGroup(req.user.id, code);
  res.json(result);
});

/** Grupos do usuário autenticado (criados ou ingressados via convite) com métricas. */
groupsRouter.get('/my', async (req, res) => {
  const groups = await getMyGroups(req.user.id);
  res.json({ groups });
});

/** Detalhes do grupo + membros + disponibilidades + match calculado. */
groupsRouter.get('/:code', async (req, res) => {
  const { code } = codeParamSchema.parse(req.params);
  const details = await getGroupDetails(code);
  res.json(details);
});

/** Substitui por completo as disponibilidades do usuário logado no grupo. */
groupsRouter.put('/:code/availability', async (req, res) => {
  const { code } = codeParamSchema.parse(req.params);
  const { slots } = replaceAvailabilitySchema.parse(req.body);
  const details = await replaceAvailability(req.user.id, code, slots);
  res.json(details);
});

/** Só o dono confirma o slot final; muda o status para CONFIRMED. */
groupsRouter.post('/:code/confirm', async (req, res) => {
  const { code } = codeParamSchema.parse(req.params);
  const slot = confirmSlotSchema.parse(req.body);
  const group = await confirmSlot(req.user.id, code, slot);
  res.json({ group });
});
