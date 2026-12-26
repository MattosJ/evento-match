import { Router } from 'express';
import { inviteIdParamSchema } from '../groups/groups.schemas';
import { requireAuth } from '../middleware/require-auth';
import { acceptInvite, declineInvite } from './invites.service';

export const invitesRouter = Router();

/** Aceita um convite pendente do e-mail da conta autenticada e entra no grupo. */
invitesRouter.post('/:inviteId/accept', requireAuth, async (req, res) => {
  const { inviteId } = inviteIdParamSchema.parse(req.params);
  const invite = await acceptInvite(req.user.id, req.user.email, inviteId);
  res.json({ invite });
});

/** Recusa um convite pendente do e-mail da conta autenticada. */
invitesRouter.post('/:inviteId/decline', requireAuth, async (req, res) => {
  const { inviteId } = inviteIdParamSchema.parse(req.params);
  const invite = await declineInvite(req.user.id, req.user.email, inviteId);
  res.json({ invite });
});
