/**
 * Teste ponta a ponta da API (dev): cria dois usuários "smoke" direto no banco,
 * forja cookies de sessão válidos e exercita o fluxo completo dos grupos.
 *
 * Uso, com o Postgres ativo e a API rodando em outra janela (npm run dev):
 *   npx tsx scripts/smoke.ts
 */
import 'dotenv/config';
import crypto from 'node:crypto';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const base = `http://localhost:${process.env.PORT ?? '4000'}`;
const sessionSecret = process.env.SESSION_SECRET ?? '';

let failures = 0;

function check(label: string, condition: boolean, extra?: unknown): void {
  if (condition) {
    console.log(`OK  ${label}`);
  } else {
    failures += 1;
    console.error(`FALHOU  ${label}`, extra ?? '');
  }
}

function cookieFor(userId: string): string {
  const signature = crypto
    .createHmac('sha256', sessionSecret)
    .update(userId)
    .digest('base64')
    .replace(/=+$/, '');
  return `eventos_session=s:${userId}.${signature}`;
}

async function call(
  cookie: string | null,
  method: string,
  path: string,
  body?: unknown,
): Promise<{ status: number; json: any }> {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(cookie !== null ? { cookie } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const json = (await res.json().catch(() => null)) as any;
  return { status: res.status, json };
}

function previewLeakChecks(
  response: { status: number; json: any },
  forbiddenValues: string[],
): boolean {
  const payload = JSON.stringify(response.json ?? {});
  const forbiddenKeys = [
    'members',
    'availabilities',
    'match',
    'owner',
    'count',
    'matchedUserIds',
    'missingUsers',
    'totalMembers',
    'userId',
    'avatarUrl',
    'email',
    'joinedAt',
    'invites',
    'inviteId',
    'invitedById',
  ];
  return (
    forbiddenKeys.every((key) => !payload.includes(`"${key}"`)) &&
    forbiddenValues.every((value) => value.length === 0 || !payload.includes(value))
  );
}

async function smokeUser(suffix: string) {
  return prisma.user.upsert({
    where: { googleId: `smoke-${suffix}` },
    update: { name: `Smoke ${suffix}` },
    create: {
      googleId: `smoke-${suffix}`,
      name: `Smoke ${suffix}`,
      email: `smoke-${suffix}@test.local`,
      avatarUrl: null,
    },
  });
}

const [owner, guest, invitee, linker] = await Promise.all([
  smokeUser('owner'),
  smokeUser('guest'),
  smokeUser('invitee'),
  smokeUser('linker'),
]);
const ownerCookie = cookieFor(owner.id);
const guestCookie = cookieFor(guest.id);
const inviteeCookie = cookieFor(invitee.id);
const linkerCookie = cookieFor(linker.id);

function findGroupSummary(response: { json: any }, id: string): any {
  return (response.json?.groups ?? []).find((item: any) => item.id === id);
}

check('GET /api/health → 200', (await call(null, 'GET', '/api/health')).status === 200);
check(
  'POST /api/groups sem sessão → 401',
  (await call(null, 'POST', '/api/groups', { title: 'X' })).status === 401,
);

const created = await call(ownerCookie, 'POST', '/api/groups', {
  title: 'Churrasco de teste',
  mode: 'DAY_TIME',
  matchRule: 'MAJORITY',
  startDate: '2026-12-24',
  endDate: '2026-12-31',
  slotStartHour: 8,
  slotEndHour: 23,
});
check('POST /api/groups → 201', created.status === 201, created.json);
check(
  'POST /api/groups sem creatorOnlyInvite → default false (compatibilidade)',
  created.json?.group?.creatorOnlyInvite === false,
  created.json?.group,
);
const code: string = created.json?.group?.code ?? '';
const groupId: string = created.json?.group?.id ?? '';
check('grupo criado com code de 6 chars', code.length === 6, code);
const detailsPath = `/api/groups/${code}`;

const myGroupsPath = '/api/groups/my';
const findSummary = (response: { json: any }): any =>
  (response.json?.groups ?? []).find((item: any) => item.id === groupId);

check(
  'GET /api/groups/my sem sessão → 401',
  (await call(null, 'GET', myGroupsPath)).status === 401,
);

const myOwnerPending = await call(ownerCookie, 'GET', myGroupsPath);
const ownerPendingSummary = findSummary(myOwnerPending);
check(
  'GET /api/groups/my (owner) → grupo pendente com 1 membro e role owner',
  myOwnerPending.status === 200 &&
    ownerPendingSummary?.role === 'owner' &&
    ownerPendingSummary?.inviteCode === code &&
    ownerPendingSummary?.title === 'Churrasco de teste' &&
    ownerPendingSummary?.membersCount === 1 &&
    ownerPendingSummary?.respondedCount === 0 &&
    ownerPendingSummary?.matchStatus === 'pending' &&
    ownerPendingSummary?.topSlot === null &&
    typeof ownerPendingSummary?.updatedAt === 'string',
  ownerPendingSummary,
);

const myGuestBeforeJoin = await call(guestCookie, 'GET', myGroupsPath);
check(
  'GET /api/groups/my não lista grupos de outro usuário',
  myGuestBeforeJoin.status === 200 && findSummary(myGuestBeforeJoin) === undefined,
  myGuestBeforeJoin.json,
);

const previewForbidden = [owner.id, guest.id, 'Smoke owner', 'Smoke guest', '@test.local'];
const anonPreview = await call(null, 'GET', detailsPath);
const guestPreviewBeforeJoin = await call(guestCookie, 'GET', detailsPath);
const emptyPreviewOk = (response: { status: number; json: any }): boolean =>
  response.status === 200 &&
  response.json?.preview === true &&
  response.json?.group?.id === groupId &&
  response.json?.group?.name === 'Churrasco de teste' &&
  response.json?.group?.code === code &&
  response.json?.group?.mode === 'DAY_TIME' &&
  response.json?.group?.matchRule === 'MAJORITY' &&
  response.json?.group?.status === 'OPEN' &&
  response.json?.group?.creatorOnlyInvite === false &&
  response.json?.canJoin === true &&
  Array.isArray(response.json?.slots) &&
  response.json.slots.length === 0 &&
  previewLeakChecks(response, previewForbidden);
check(
  'GET /api/groups/:code sem sessão → prévia anonimizada sem membros/votos',
  emptyPreviewOk(anonPreview),
  anonPreview.json,
);
check(
  'GET /api/groups/:code autenticado não-membro → prévia anonimizada',
  emptyPreviewOk(guestPreviewBeforeJoin),
  guestPreviewBeforeJoin.json,
);

const joined = await call(guestCookie, 'POST', '/api/groups/join', { code: code.toLowerCase() });
check(
  'POST /api/groups/join (code minúsculo) → 200 e joined=true',
  joined.status === 200 && joined.json?.joined === true,
  joined.json,
);

const myGuestAfterJoin = await call(guestCookie, 'GET', myGroupsPath);
const guestAfterJoinSummary = findSummary(myGuestAfterJoin);
check(
  'GET /api/groups/my (membro via convite) → role member e 2 membros',
  myGuestAfterJoin.status === 200 &&
    guestAfterJoinSummary?.role === 'member' &&
    guestAfterJoinSummary?.membersCount === 2 &&
    guestAfterJoinSummary?.respondedCount === 0 &&
    guestAfterJoinSummary?.matchStatus === 'pending',
  guestAfterJoinSummary,
);

const putOwner = await call(ownerCookie, 'PUT', `${detailsPath}/availability`, {
  slots: [
    { dateStr: '2026-12-25', hourSlot: '19:00' },
    { dateStr: '2026-12-25', hourSlot: '20:00' },
    { dateStr: '2026-12-26', hourSlot: '19:00' },
  ],
});
check('PUT availability (owner) → 200', putOwner.status === 200, putOwner.json);

const myOwnerPartial = await call(ownerCookie, 'GET', myGroupsPath);
const ownerPartialSummary = findSummary(myOwnerPartial);
check(
  'GET /api/groups/my após 1/2 responder → partial e topSlot 25/12 19:00',
  ownerPartialSummary?.membersCount === 2 &&
    ownerPartialSummary?.respondedCount === 1 &&
    ownerPartialSummary?.matchStatus === 'partial' &&
    ownerPartialSummary?.topSlot?.dateStr === '2026-12-25' &&
    ownerPartialSummary?.topSlot?.hourSlot === '19:00' &&
    ownerPartialSummary?.topSlot?.count === 1 &&
    ownerPartialSummary?.topSlot?.isMatch === false,
  ownerPartialSummary,
);

const putInvalid = await call(ownerCookie, 'PUT', `${detailsPath}/availability`, {
  slots: [{ dateStr: '2026-12-25', hourSlot: '23:30' }],
});
check('PUT availability fora do range de horas → 400', putInvalid.status === 400, putInvalid.json);

await call(guestCookie, 'PUT', `${detailsPath}/availability`, {
  slots: [
    { dateStr: '2026-12-25', hourSlot: '19:00' },
    { dateStr: '2026-12-25', hourSlot: '21:00' },
    { dateStr: '2026-12-27', hourSlot: '19:00' },
  ],
});

const myGuestMatched = await call(guestCookie, 'GET', myGroupsPath);
const guestMatchedSummary = findSummary(myGuestMatched);
check(
  'GET /api/groups/my após 2/2 responderem → matched e topSlot com 2/2',
  guestMatchedSummary?.respondedCount === 2 &&
    guestMatchedSummary?.matchStatus === 'matched' &&
    guestMatchedSummary?.topSlot?.dateStr === '2026-12-25' &&
    guestMatchedSummary?.topSlot?.hourSlot === '19:00' &&
    guestMatchedSummary?.topSlot?.count === 2 &&
    guestMatchedSummary?.topSlot?.isMatch === true,
  guestMatchedSummary,
);

const previewAfterVotes = await call(null, 'GET', detailsPath);
const previewSlots: any[] = previewAfterVotes.json?.slots ?? [];
check(
  'GET /api/groups/:code anônimo após votos → só rank/data/hora (sem contagens/nomes)',
  previewAfterVotes.status === 200 &&
    previewAfterVotes.json?.preview === true &&
    previewSlots.length === 5 &&
    previewSlots[0]?.rank === 1 &&
    previewSlots[0]?.date === '2026-12-25' &&
    previewSlots[0]?.hourSlot === '19:00' &&
    previewSlots.every((slot) => Object.keys(slot).sort().join(',') === 'date,hourSlot,rank') &&
    previewLeakChecks(previewAfterVotes, previewForbidden),
  previewAfterVotes.json,
);

const details = await call(ownerCookie, 'GET', detailsPath);
const match = details.json?.match;
const slots = match?.slots ?? [];
check('GET /api/groups/:code → 200', details.status === 200);
check(
  'GET /api/groups/:code como membro → visão completa intacta (members/availabilities/match)',
  details.json?.preview === undefined &&
    details.json?.group?.creatorOnlyInvite === false &&
    details.json?.members?.length === 2 &&
    details.json?.availabilities?.length === 6 &&
    details.json?.match?.totalMembers === 2,
  details.json,
);
check('match.totalMembers = 2', match?.totalMembers === 2, match);
check(
  'slot 25/12 19:00 no topo: count=2 e isMatch (MAJORITY)',
  slots[0]?.dateStr === '2026-12-25' &&
    slots[0]?.hourSlot === '19:00' &&
    slots[0]?.count === 2 &&
    slots[0]?.isMatch === true,
  slots[0],
);
check(
  'slot com 1/2 membros não é match de maioria',
  slots[1]?.count === 1 && slots[1]?.isMatch === false,
  slots[1],
);

const confirmByGuest = await call(guestCookie, 'POST', `${detailsPath}/confirm`, {
  dateStr: '2026-12-25',
  hourSlot: '19:00',
});
check('POST confirm por não-owner → 403', confirmByGuest.status === 403, confirmByGuest.json);

const confirmed = await call(ownerCookie, 'POST', `${detailsPath}/confirm`, {
  dateStr: '2026-12-25',
  hourSlot: '19:00',
});
check(
  'POST confirm por owner → 200, status CONFIRMED e confirmedSlot',
  confirmed.status === 200 &&
    confirmed.json?.group?.status === 'CONFIRMED' &&
    confirmed.json?.group?.confirmedSlot === '2026-12-25T19:00',
  confirmed.json,
);

const confirmedPreview = await call(null, 'GET', detailsPath);
check(
  'GET /api/groups/:code anônimo após confirmação → status CONFIRMED, ainda sem membros/votos',
  confirmedPreview.status === 200 &&
    confirmedPreview.json?.preview === true &&
    confirmedPreview.json?.group?.status === 'CONFIRMED' &&
    (confirmedPreview.json?.slots ?? []).length === 5 &&
    previewLeakChecks(confirmedPreview, previewForbidden),
  confirmedPreview.json,
);

const myOwnerConfirmed = await call(ownerCookie, 'GET', myGroupsPath);
const ownerConfirmedSummary = findSummary(myOwnerConfirmed);
check(
  'GET /api/groups/my após confirmação → matched com topSlot confirmado',
  ownerConfirmedSummary?.status === 'CONFIRMED' &&
    ownerConfirmedSummary?.matchStatus === 'matched' &&
    ownerConfirmedSummary?.respondedCount === 2 &&
    ownerConfirmedSummary?.topSlot?.dateStr === '2026-12-25' &&
    ownerConfirmedSummary?.topSlot?.hourSlot === '19:00' &&
    ownerConfirmedSummary?.topSlot?.isMatch === true,
  ownerConfirmedSummary,
);

/* ---------- grupos restritos (somente criador convida) + convites ---------- */

const restrictedCreated = await call(ownerCookie, 'POST', '/api/groups', {
  title: 'Jantar restrito',
  mode: 'DAY',
  matchRule: 'ALL',
  creatorOnlyInvite: true,
});
const restrictedCode: string = restrictedCreated.json?.group?.code ?? '';
const restrictedId: string = restrictedCreated.json?.group?.id ?? '';
check(
  'POST /api/groups com creatorOnlyInvite=true → 201 e flag salva',
  restrictedCreated.status === 201 &&
    restrictedCreated.json?.group?.creatorOnlyInvite === true &&
    restrictedCode.length === 6 &&
    restrictedId.length > 0,
  restrictedCreated.json,
);

const restrictedPath = `/api/groups/${restrictedCode}`;
const restrictedInvitesPath = `/api/groups/${restrictedId}/invites`;
const restrictedForbidden = [
  owner.id,
  guest.id,
  invitee.id,
  linker.id,
  'Smoke owner',
  'Smoke guest',
  'Smoke invitee',
  'Smoke linker',
  '@test.local',
];

const restrictedAnonPreview = await call(null, 'GET', restrictedPath);
const restrictedGuestPreview = await call(guestCookie, 'GET', restrictedPath);
const restrictedPreviewOk = (response: { status: number; json: any }): boolean =>
  response.status === 200 &&
  response.json?.preview === true &&
  response.json?.group?.id === restrictedId &&
  response.json?.group?.name === 'Jantar restrito' &&
  response.json?.group?.code === restrictedCode &&
  response.json?.group?.mode === 'DAY' &&
  response.json?.group?.matchRule === 'ALL' &&
  response.json?.group?.creatorOnlyInvite === true &&
  response.json?.canJoin === false &&
  Array.isArray(response.json?.slots) &&
  response.json.slots.length === 0 &&
  previewLeakChecks(response, restrictedForbidden);
check(
  'GET /api/groups/:code restrito anônimo → prévia com canJoin=false e sem dados sensíveis',
  restrictedPreviewOk(restrictedAnonPreview),
  restrictedAnonPreview.json,
);
check(
  'GET /api/groups/:code restrito não-convidado → canJoin=false',
  restrictedPreviewOk(restrictedGuestPreview),
  restrictedGuestPreview.json,
);

const blockedJoin = await call(guestCookie, 'POST', '/api/groups/join', {
  code: restrictedCode,
});
check(
  'POST /api/groups/join em grupo restrito sem convite → 403 com mensagem exata',
  blockedJoin.status === 403 &&
    blockedJoin.json?.error ===
      'Este grupo é restrito a convidados autorizados pelo criador.',
  blockedJoin.json,
);

const anonListInvites = await call(null, 'GET', restrictedInvitesPath);
const guestListInvites = await call(guestCookie, 'GET', restrictedInvitesPath);
const guestCreateInvite = await call(guestCookie, 'POST', restrictedInvitesPath, {
  email: 'x@test.local',
});
check('GET /api/groups/:id/invites sem sessão → 401', anonListInvites.status === 401, anonListInvites.json);
check('GET /api/groups/:id/invites por não-criador → 403', guestListInvites.status === 403, guestListInvites.json);
check('POST /api/groups/:id/invites por não-criador → 403', guestCreateInvite.status === 403, guestCreateInvite.json);
const defaultGroupInvites = await call(ownerCookie, 'GET', `/api/groups/${groupId}/invites`);
check('GET /api/groups/:id/invites em grupo padrão → 400', defaultGroupInvites.status === 400, defaultGroupInvites.json);

const invalidInvite = await call(ownerCookie, 'POST', restrictedInvitesPath, {
  email: 'nao-e-email',
});
check('POST /api/groups/:id/invites com e-mail inválido → 400', invalidInvite.status === 400, invalidInvite.json);
const memberInvite = await call(ownerCookie, 'POST', restrictedInvitesPath, {
  email: owner.email.toUpperCase(),
});
check('POST /api/groups/:id/invites para e-mail já membro → 409', memberInvite.status === 409, memberInvite.json);

const inviteeInviteCreated = await call(ownerCookie, 'POST', restrictedInvitesPath, {
  email: `  ${invitee.email.toUpperCase()}  `,
});
const inviteeInviteId: string = inviteeInviteCreated.json?.invite?.id ?? '';
check(
  'POST /api/groups/:id/invites → 201, e-mail normalizado e status PENDING',
  inviteeInviteCreated.status === 201 &&
    inviteeInviteId.length > 0 &&
    inviteeInviteCreated.json?.invite?.email === invitee.email.toLowerCase() &&
    inviteeInviteCreated.json?.invite?.status === 'PENDING' &&
    inviteeInviteCreated.json?.invite?.invitedById === owner.id,
  inviteeInviteCreated.json,
);
const duplicateInvite = await call(ownerCookie, 'POST', restrictedInvitesPath, {
  email: invitee.email,
});
check('POST /api/groups/:id/invites duplicado PENDING → 409', duplicateInvite.status === 409, duplicateInvite.json);

const listInvites = await call(ownerCookie, 'GET', restrictedInvitesPath);
check(
  'GET /api/groups/:id/invites (criador) → lista e-mail e status',
  listInvites.status === 200 &&
    listInvites.json?.invites?.length === 1 &&
    listInvites.json.invites[0]?.id === inviteeInviteId &&
    listInvites.json.invites[0]?.email === invitee.email.toLowerCase() &&
    listInvites.json.invites[0]?.status === 'PENDING',
  listInvites.json,
);

const inviteeMyBefore = await call(inviteeCookie, 'GET', myGroupsPath);
const pendingForInvitee = (inviteeMyBefore.json?.pendingInvites ?? []).find(
  (item: any) => item.inviteId === inviteeInviteId,
);
check(
  'GET /api/groups/my (convidado) → pendingInvites com campos esperados e grupo fora dos ativos',
  inviteeMyBefore.status === 200 &&
    (inviteeMyBefore.json?.groups ?? []).every((item: any) => item.id !== restrictedId) &&
    pendingForInvitee?.groupId === restrictedId &&
    pendingForInvitee?.groupName === 'Jantar restrito' &&
    pendingForInvitee?.groupCode === restrictedCode &&
    pendingForInvitee?.mode === 'DAY' &&
    pendingForInvitee?.matchRule === 'ALL' &&
    pendingForInvitee?.ownerName === owner.name &&
    Object.keys(pendingForInvitee).sort().join(',') ===
      'groupCode,groupId,groupName,inviteId,matchRule,mode,ownerName',
  pendingForInvitee,
);
const guestMyBeforeInvite = await call(guestCookie, 'GET', myGroupsPath);
check(
  'GET /api/groups/my (sem convite) → pendingInvites vazio',
  guestMyBeforeInvite.status === 200 &&
    Array.isArray(guestMyBeforeInvite.json?.pendingInvites) &&
    guestMyBeforeInvite.json.pendingInvites.length === 0,
  guestMyBeforeInvite.json,
);

const inviteeRestrictedPreview = await call(inviteeCookie, 'GET', restrictedPath);
check(
  'GET /api/groups/:code restrito para convidado pendente → canJoin=true',
  inviteeRestrictedPreview.status === 200 &&
    inviteeRestrictedPreview.json?.preview === true &&
    inviteeRestrictedPreview.json?.group?.creatorOnlyInvite === true &&
    inviteeRestrictedPreview.json?.canJoin === true &&
    previewLeakChecks(inviteeRestrictedPreview, restrictedForbidden),
  inviteeRestrictedPreview.json,
);

const acceptByWrongEmail = await call(guestCookie, 'POST', `/api/invites/${inviteeInviteId}/accept`);
check('POST /api/invites/:id/accept por outro e-mail → 403', acceptByWrongEmail.status === 403, acceptByWrongEmail.json);

const accepted = await call(inviteeCookie, 'POST', `/api/invites/${inviteeInviteId}/accept`);
check(
  'POST /api/invites/:id/accept → 200 e status ACCEPTED',
  accepted.status === 200 && accepted.json?.invite?.status === 'ACCEPTED',
  accepted.json,
);
const acceptedAgain = await call(inviteeCookie, 'POST', `/api/invites/${inviteeInviteId}/accept`);
check(
  'POST /api/invites/:id/accept novamente → idempotente e sem duplicar membro',
  acceptedAgain.status === 200 && acceptedAgain.json?.invite?.status === 'ACCEPTED',
  acceptedAgain.json,
);

const inviteeMyAfter = await call(inviteeCookie, 'GET', myGroupsPath);
const restrictedInviteeSummary = findGroupSummary(inviteeMyAfter, restrictedId);
check(
  'GET /api/groups/my após aceitar → grupo ativo (membro) e convite fora de pendingInvites',
  inviteeMyAfter.status === 200 &&
    restrictedInviteeSummary?.role === 'member' &&
    restrictedInviteeSummary?.creatorOnlyInvite === true &&
    restrictedInviteeSummary?.membersCount === 2 &&
    (inviteeMyAfter.json?.pendingInvites ?? []).every(
      (item: any) => item.inviteId !== inviteeInviteId,
    ),
  inviteeMyAfter.json,
);
const inviteeDetails = await call(inviteeCookie, 'GET', restrictedPath);
check(
  'GET /api/groups/:code restrito após aceitar → visão completa de membro (sem duplicar)',
  inviteeDetails.status === 200 &&
    inviteeDetails.json?.preview === undefined &&
    inviteeDetails.json?.group?.creatorOnlyInvite === true &&
    inviteeDetails.json?.members?.length === 2,
  inviteeDetails.json,
);
const inviteMemberAgain = await call(ownerCookie, 'POST', restrictedInvitesPath, {
  email: invitee.email,
});
check('POST /api/groups/:id/invites para quem já entrou → 409', inviteMemberAgain.status === 409, inviteMemberAgain.json);

// Convidado recusa, criador reenvia e o convidado entra pelo link/código.
const guestInviteCreated = await call(ownerCookie, 'POST', restrictedInvitesPath, {
  email: guest.email,
});
const guestInviteId: string = guestInviteCreated.json?.invite?.id ?? '';
check(
  'POST /api/groups/:id/invites (segundo convidado) → 201 PENDING',
  guestInviteCreated.status === 201 &&
    guestInviteId.length > 0 &&
    guestInviteCreated.json?.invite?.status === 'PENDING',
  guestInviteCreated.json,
);
const guestMyInvited = await call(guestCookie, 'GET', myGroupsPath);
check(
  'GET /api/groups/my (convidado) → convite pendente visível',
  (guestMyInvited.json?.pendingInvites ?? []).some((item: any) => item.inviteId === guestInviteId),
  guestMyInvited.json,
);
const declineByWrongEmail = await call(inviteeCookie, 'POST', `/api/invites/${guestInviteId}/decline`);
check('POST /api/invites/:id/decline por outro e-mail → 403', declineByWrongEmail.status === 403, declineByWrongEmail.json);
const declined = await call(guestCookie, 'POST', `/api/invites/${guestInviteId}/decline`);
check(
  'POST /api/invites/:id/decline → 200 e status DECLINED',
  declined.status === 200 && declined.json?.invite?.status === 'DECLINED',
  declined.json,
);
const guestMyDeclined = await call(guestCookie, 'GET', myGroupsPath);
check(
  'GET /api/groups/my após recusar → convite sai de pendingInvites',
  (guestMyDeclined.json?.pendingInvites ?? []).every((item: any) => item.inviteId !== guestInviteId),
  guestMyDeclined.json,
);
const blockedAfterDecline = await call(guestCookie, 'POST', '/api/groups/join', {
  code: restrictedCode,
});
check('POST /api/groups/join após recusar convite → 403', blockedAfterDecline.status === 403, blockedAfterDecline.json);

const ownerListDeclined = await call(ownerCookie, 'GET', restrictedInvitesPath);
const declinedInviteRow = (ownerListDeclined.json?.invites ?? []).find(
  (item: any) => item.id === guestInviteId,
);
check(
  'GET /api/groups/:id/invites (criador) → status DECLINED visível',
  declinedInviteRow?.status === 'DECLINED',
  ownerListDeclined.json,
);
const renewedInvite = await call(ownerCookie, 'POST', restrictedInvitesPath, {
  email: guest.email,
});
check(
  'POST /api/groups/:id/invites em e-mail com convite DECLINED → reenvia PENDING (mesma linha)',
  renewedInvite.status === 201 &&
    renewedInvite.json?.invite?.id === guestInviteId &&
    renewedInvite.json?.invite?.status === 'PENDING',
  renewedInvite.json,
);
const guestPreviewInvited = await call(guestCookie, 'GET', restrictedPath);
check(
  'GET /api/groups/:code restrito para convidado reenviado → canJoin=true',
  guestPreviewInvited.status === 200 &&
    guestPreviewInvited.json?.preview === true &&
    guestPreviewInvited.json?.canJoin === true,
  guestPreviewInvited.json,
);
const joinedRestrictedViaCode = await call(guestCookie, 'POST', '/api/groups/join', {
  code: restrictedCode,
});
check(
  'POST /api/groups/join com convite PENDING → 200, joined=true e convite ACCEPTED',
  joinedRestrictedViaCode.status === 200 && joinedRestrictedViaCode.json?.joined === true,
  joinedRestrictedViaCode.json,
);
const guestJoinAgain = await call(guestCookie, 'POST', '/api/groups/join', {
  code: restrictedCode,
});
check(
  'POST /api/groups/join novamente → idempotente (joined=false)',
  guestJoinAgain.status === 200 && guestJoinAgain.json?.joined === false,
  guestJoinAgain.json,
);
const guestMyJoined = await call(guestCookie, 'GET', myGroupsPath);
const restrictedGuestSummary = findGroupSummary(guestMyJoined, restrictedId);
check(
  'GET /api/groups/my após entrar pelo código → grupo ativo e convite fora de pendingInvites',
  restrictedGuestSummary?.role === 'member' &&
    restrictedGuestSummary?.membersCount === 3 &&
    (guestMyJoined.json?.pendingInvites ?? []).every((item: any) => item.inviteId !== guestInviteId),
  guestMyJoined.json,
);
const ownerListAfterJoin = await call(ownerCookie, 'GET', restrictedInvitesPath);
const joinedInviteRow = (ownerListAfterJoin.json?.invites ?? []).find(
  (item: any) => item.id === guestInviteId,
);
check(
  'GET /api/groups/:id/invites (criador) → convite de quem entrou pelo código consta ACCEPTED',
  joinedInviteRow?.status === 'ACCEPTED',
  ownerListAfterJoin.json,
);

// Convite pendente pode ser removido pelo criador e volta a bloquear a entrada.
const linkerInviteCreated = await call(ownerCookie, 'POST', restrictedInvitesPath, {
  email: linker.email,
});
const linkerInviteId: string = linkerInviteCreated.json?.invite?.id ?? '';
const linkerPreviewInvited = await call(linkerCookie, 'GET', restrictedPath);
check(
  'GET /api/groups/:code restrito para terceiro convidado → canJoin=true',
  linkerInviteCreated.status === 201 &&
    linkerPreviewInvited.status === 200 &&
    linkerPreviewInvited.json?.canJoin === true,
  linkerPreviewInvited.json,
);
const deleteByOther = await call(inviteeCookie, 'DELETE', `${restrictedInvitesPath}/${linkerInviteId}`);
check('DELETE /api/groups/:id/invites/:inviteId por não-criador → 403', deleteByOther.status === 403, deleteByOther.json);
const deletePending = await call(ownerCookie, 'DELETE', `${restrictedInvitesPath}/${linkerInviteId}`);
check('DELETE /api/groups/:id/invites/:inviteId pendente pelo criador → 204', deletePending.status === 204, deletePending.json);
const linkerMyAfterDelete = await call(linkerCookie, 'GET', myGroupsPath);
check(
  'GET /api/groups/my após remoção → convite some de pendingInvites',
  (linkerMyAfterDelete.json?.pendingInvites ?? []).every((item: any) => item.inviteId !== linkerInviteId),
  linkerMyAfterDelete.json,
);
const linkerPreviewAfterDelete = await call(linkerCookie, 'GET', restrictedPath);
check(
  'GET /api/groups/:code restrito após remoção → canJoin=false',
  linkerPreviewAfterDelete.status === 200 && linkerPreviewAfterDelete.json?.canJoin === false,
  linkerPreviewAfterDelete.json,
);
const linkerBlockedJoin = await call(linkerCookie, 'POST', '/api/groups/join', {
  code: restrictedCode,
});
check('POST /api/groups/join após convite removido → 403', linkerBlockedJoin.status === 403, linkerBlockedJoin.json);
const deleteAccepted = await call(ownerCookie, 'DELETE', `${restrictedInvitesPath}/${inviteeInviteId}`);
check('DELETE /api/groups/:id/invites/:inviteId de convite aceito → 400', deleteAccepted.status === 400, deleteAccepted.json);

/* ---------- gerenciamento: editar, excluir e sair do grupo ---------- */

// Grupo dedicado para edição e saída de membro comum.
const managedCreated = await call(ownerCookie, 'POST', '/api/groups', {
  title: 'Grupo para gerenciar',
  mode: 'DAY',
  matchRule: 'ALL',
});
const managedId: string = managedCreated.json?.group?.id ?? '';
const managedCode: string = managedCreated.json?.group?.code ?? '';
check(
  'POST /api/groups (gerenciamento) → 201 com description inicial null',
  managedCreated.status === 201 &&
    managedId.length > 0 &&
    managedCode.length === 6 &&
    managedCreated.json?.group?.description === null,
  managedCreated.json,
);
await call(guestCookie, 'POST', '/api/groups/join', { code: managedCode });
await call(inviteeCookie, 'POST', '/api/groups/join', { code: managedCode });

const patchAnon = await call(null, 'PATCH', `/api/groups/${managedId}`, {
  title: 'Não autorizado',
});
check('PATCH /api/groups/:groupId sem sessão → 401', patchAnon.status === 401, patchAnon.json);

const patchByMember = await call(guestCookie, 'PATCH', `/api/groups/${managedId}`, {
  title: 'Tentativa de membro',
});
check(
  'PATCH /api/groups/:groupId por membro comum → 403',
  patchByMember.status === 403,
  patchByMember.json,
);

const patchByNonMember = await call(linkerCookie, 'PATCH', `/api/groups/${managedId}`, {
  title: 'Tentativa de não-membro',
});
check(
  'PATCH /api/groups/:groupId por não-membro → 403',
  patchByNonMember.status === 403,
  patchByNonMember.json,
);

const patchEmpty = await call(ownerCookie, 'PATCH', `/api/groups/${managedId}`, {});
check('PATCH /api/groups/:groupId sem campos → 400', patchEmpty.status === 400, patchEmpty.json);

const patchBlankTitle = await call(ownerCookie, 'PATCH', `/api/groups/${managedId}`, {
  title: '   ',
});
check(
  'PATCH /api/groups/:groupId com título vazio → 400',
  patchBlankTitle.status === 400,
  patchBlankTitle.json,
);

const patchLongDescription = await call(ownerCookie, 'PATCH', `/api/groups/${managedId}`, {
  description: 'x'.repeat(501),
});
check(
  'PATCH /api/groups/:groupId com descrição > 500 chars → 400',
  patchLongDescription.status === 400,
  patchLongDescription.json,
);

const patchMissing = await call(ownerCookie, 'PATCH', '/api/groups/grupo-inexistente', {
  title: 'Qualquer',
});
check(
  'PATCH /api/groups/:groupId inexistente → 404',
  patchMissing.status === 404,
  patchMissing.json,
);

const patched = await call(ownerCookie, 'PATCH', `/api/groups/${managedId}`, {
  title: '  Gerenciado editado  ',
  description: '  Levar gelo e refrigerante  ',
});
check(
  'PATCH /api/groups/:groupId pelo criador → 200, título/descrição normalizados e demais campos intactos',
  patched.status === 200 &&
    patched.json?.group?.id === managedId &&
    patched.json?.group?.title === 'Gerenciado editado' &&
    patched.json?.group?.description === 'Levar gelo e refrigerante' &&
    patched.json?.group?.code === managedCode &&
    patched.json?.group?.mode === 'DAY' &&
    patched.json?.group?.matchRule === 'ALL' &&
    patched.json?.group?.owner?.id === owner.id,
  patched.json,
);

const managedPreview = await call(null, 'GET', `/api/groups/${managedCode}`);
check(
  'GET /api/groups/:code após edição → prévia reflete nome/descrição sem dados sensíveis',
  managedPreview.status === 200 &&
    managedPreview.json?.preview === true &&
    managedPreview.json?.group?.name === 'Gerenciado editado' &&
    managedPreview.json?.group?.description === 'Levar gelo e refrigerante' &&
    previewLeakChecks(managedPreview, restrictedForbidden),
  managedPreview.json,
);

const managedDetails = await call(guestCookie, 'GET', `/api/groups/${managedCode}`);
check(
  'GET /api/groups/:code como membro após edição → nome/descrição atualizados',
  managedDetails.status === 200 &&
    managedDetails.json?.preview === undefined &&
    managedDetails.json?.group?.title === 'Gerenciado editado' &&
    managedDetails.json?.group?.description === 'Levar gelo e refrigerante',
  managedDetails.json,
);

const managedMy = await call(ownerCookie, 'GET', myGroupsPath);
const managedSummary = findGroupSummary(managedMy, managedId);
check(
  'GET /api/groups/my após edição → resumo reflete nome/descrição',
  managedSummary?.title === 'Gerenciado editado' &&
    managedSummary?.description === 'Levar gelo e refrigerante' &&
    managedSummary?.role === 'owner',
  managedSummary,
);

const patchDescriptionOnly = await call(ownerCookie, 'PATCH', `/api/groups/${managedId}`, {
  description: 'Nova descrição',
});
check(
  'PATCH /api/groups/:groupId só com descrição → 200 e mantém título',
  patchDescriptionOnly.status === 200 &&
    patchDescriptionOnly.json?.group?.title === 'Gerenciado editado' &&
    patchDescriptionOnly.json?.group?.description === 'Nova descrição',
  patchDescriptionOnly.json,
);

const patchClearDescription = await call(ownerCookie, 'PATCH', `/api/groups/${managedId}`, {
  description: null,
});
check(
  'PATCH /api/groups/:groupId com description=null → limpa descrição e mantém título',
  patchClearDescription.status === 200 &&
    patchClearDescription.json?.group?.title === 'Gerenciado editado' &&
    patchClearDescription.json?.group?.description === null,
  patchClearDescription.json,
);

// Disponibilidades para verificar que sair remove apenas as do próprio usuário.
await call(ownerCookie, 'PUT', `/api/groups/${managedCode}/availability`, {
  slots: [{ dateStr: '2026-12-25' }],
});
await call(guestCookie, 'PUT', `/api/groups/${managedCode}/availability`, {
  slots: [{ dateStr: '2026-12-25' }, { dateStr: '2026-12-26' }],
});
await call(inviteeCookie, 'PUT', `/api/groups/${managedCode}/availability`, {
  slots: [{ dateStr: '2026-12-25' }, { dateStr: '2026-12-27' }],
});

const leaveAnon = await call(null, 'DELETE', `/api/groups/${managedId}/leave`);
check('DELETE /api/groups/:groupId/leave sem sessão → 401', leaveAnon.status === 401, leaveAnon.json);

const leaveOwner = await call(ownerCookie, 'DELETE', `/api/groups/${managedId}/leave`);
check(
  'DELETE /api/groups/:groupId/leave pelo criador → 400',
  leaveOwner.status === 400,
  leaveOwner.json,
);

const leaveNonMember = await call(linkerCookie, 'DELETE', `/api/groups/${managedId}/leave`);
check(
  'DELETE /api/groups/:groupId/leave por não-membro → 403',
  leaveNonMember.status === 403,
  leaveNonMember.json,
);

const left = await call(inviteeCookie, 'DELETE', `/api/groups/${managedId}/leave`);
check(
  'DELETE /api/groups/:groupId/leave por membro comum → 204',
  left.status === 204,
  left.json,
);

const inviteeMembershipAfterLeave = await prisma.groupMember.findUnique({
  where: { groupId_userId: { groupId: managedId, userId: invitee.id } },
});
const inviteeAvailabilitiesAfterLeave = await prisma.availability.count({
  where: { groupId: managedId, userId: invitee.id },
});
const ownerAvailabilitiesAfterLeave = await prisma.availability.count({
  where: { groupId: managedId, userId: owner.id },
});
const guestAvailabilitiesAfterLeave = await prisma.availability.count({
  where: { groupId: managedId, userId: guest.id },
});
check(
  'Sair do grupo remove membership e disponibilidades do usuário, preservando grupo e demais membros',
  inviteeMembershipAfterLeave === null &&
    inviteeAvailabilitiesAfterLeave === 0 &&
    ownerAvailabilitiesAfterLeave === 1 &&
    guestAvailabilitiesAfterLeave === 2,
  {
    inviteeMembershipAfterLeave,
    inviteeAvailabilitiesAfterLeave,
    ownerAvailabilitiesAfterLeave,
    guestAvailabilitiesAfterLeave,
  },
);

const inviteeAfterLeave = await call(inviteeCookie, 'GET', `/api/groups/${managedCode}`);
check(
  'GET /api/groups/:code após sair → volta a ver a prévia anonimizada',
  inviteeAfterLeave.status === 200 &&
    inviteeAfterLeave.json?.preview === true &&
    inviteeAfterLeave.json?.canJoin === true &&
    previewLeakChecks(inviteeAfterLeave, restrictedForbidden),
  inviteeAfterLeave.json,
);

const ownerAfterLeave = await call(ownerCookie, 'GET', `/api/groups/${managedCode}`);
const memberIdsAfterLeave = (ownerAfterLeave.json?.members ?? []).map((m: any) => m.userId);
const availabilityUserIdsAfterLeave = (ownerAfterLeave.json?.availabilities ?? []).map(
  (a: any) => a.userId,
);
check(
  'GET /api/groups/:code após saída → grupo permanece com 2 membros e sem dados do ex-membro',
  ownerAfterLeave.status === 200 &&
    ownerAfterLeave.json?.preview === undefined &&
    memberIdsAfterLeave.length === 2 &&
    memberIdsAfterLeave.includes(owner.id) &&
    memberIdsAfterLeave.includes(guest.id) &&
    !memberIdsAfterLeave.includes(invitee.id) &&
    ownerAfterLeave.json?.availabilities?.length === 3 &&
    availabilityUserIdsAfterLeave.every((id: string) => id !== invitee.id) &&
    ownerAfterLeave.json?.match?.totalMembers === 2,
  ownerAfterLeave.json,
);

const inviteeMyAfterLeave = await call(inviteeCookie, 'GET', myGroupsPath);
check(
  'GET /api/groups/my após sair → grupo não aparece mais nos ativos',
  (inviteeMyAfterLeave.json?.groups ?? []).every((item: any) => item.id !== managedId),
  inviteeMyAfterLeave.json,
);

const leaveAgain = await call(inviteeCookie, 'DELETE', `/api/groups/${managedId}/leave`);
check(
  'DELETE /api/groups/:groupId/leave novamente → 403 (não é mais membro)',
  leaveAgain.status === 403,
  leaveAgain.json,
);

// Grupo restrito dedicado para exclusão (com membro, disponibilidade e convite pendente).
const deleteCreated = await call(ownerCookie, 'POST', '/api/groups', {
  title: 'Grupo para excluir',
  mode: 'DAY',
  matchRule: 'MAJORITY',
  creatorOnlyInvite: true,
});
const deleteId: string = deleteCreated.json?.group?.id ?? '';
const deleteCode: string = deleteCreated.json?.group?.code ?? '';
const deleteInvitesPath = `/api/groups/${deleteId}/invites`;
const deleteGuestInvite = await call(ownerCookie, 'POST', deleteInvitesPath, {
  email: guest.email,
});
const deleteGuestInviteId: string = deleteGuestInvite.json?.invite?.id ?? '';
await call(guestCookie, 'POST', `/api/invites/${deleteGuestInviteId}/accept`);
const deleteLinkerInvite = await call(ownerCookie, 'POST', deleteInvitesPath, {
  email: linker.email,
});
const deleteLinkerInviteId: string = deleteLinkerInvite.json?.invite?.id ?? '';
check(
  'Preparação do grupo para exclusão → grupo restrito com membro e convite pendente',
  deleteCreated.status === 201 &&
    deleteId.length > 0 &&
    deleteGuestInvite.status === 201 &&
    deleteLinkerInvite.status === 201 &&
    deleteLinkerInviteId.length > 0,
  { deleteCreated: deleteCreated.json, deleteGuestInvite: deleteGuestInvite.json, deleteLinkerInvite: deleteLinkerInvite.json },
);
await call(ownerCookie, 'PUT', `/api/groups/${deleteCode}/availability`, {
  slots: [{ dateStr: '2026-12-25' }],
});
await call(guestCookie, 'PUT', `/api/groups/${deleteCode}/availability`, {
  slots: [{ dateStr: '2026-12-25' }],
});

const deleteAnon = await call(null, 'DELETE', `/api/groups/${deleteId}`);
check('DELETE /api/groups/:groupId sem sessão → 401', deleteAnon.status === 401, deleteAnon.json);

const deleteByMember = await call(guestCookie, 'DELETE', `/api/groups/${deleteId}`);
check(
  'DELETE /api/groups/:groupId por membro comum → 403',
  deleteByMember.status === 403,
  deleteByMember.json,
);

const deleteByNonMember = await call(linkerCookie, 'DELETE', `/api/groups/${deleteId}`);
check(
  'DELETE /api/groups/:groupId por não-membro → 403',
  deleteByNonMember.status === 403,
  deleteByNonMember.json,
);

const deleteMissing = await call(ownerCookie, 'DELETE', '/api/groups/grupo-inexistente');
check(
  'DELETE /api/groups/:groupId inexistente → 404',
  deleteMissing.status === 404,
  deleteMissing.json,
);

const deleteStillThere = await call(ownerCookie, 'GET', `/api/groups/${deleteCode}`);
check(
  'Grupo permanece intacto após tentativas negadas de exclusão',
  deleteStillThere.status === 200 &&
    deleteStillThere.json?.preview === undefined &&
    deleteStillThere.json?.members?.length === 2 &&
    deleteStillThere.json?.availabilities?.length === 2,
  deleteStillThere.json,
);

const deleted = await call(ownerCookie, 'DELETE', `/api/groups/${deleteId}`);
check('DELETE /api/groups/:groupId pelo criador → 204', deleted.status === 204, deleted.json);

const getDeleted = await call(ownerCookie, 'GET', `/api/groups/${deleteCode}`);
check(
  'GET /api/groups/:code após exclusão → 404',
  getDeleted.status === 404,
  getDeleted.json,
);

const deletedGroupRows = await prisma.group.count({ where: { id: deleteId } });
const deletedMemberRows = await prisma.groupMember.count({ where: { groupId: deleteId } });
const deletedAvailabilityRows = await prisma.availability.count({ where: { groupId: deleteId } });
const deletedInviteRows = await prisma.groupInvite.count({ where: { groupId: deleteId } });
check(
  'Exclusão remove grupo, membros, disponibilidades e convites (cascata/transação)',
  deletedGroupRows === 0 &&
    deletedMemberRows === 0 &&
    deletedAvailabilityRows === 0 &&
    deletedInviteRows === 0,
  { deletedGroupRows, deletedMemberRows, deletedAvailabilityRows, deletedInviteRows },
);

const guestMyAfterDelete = await call(guestCookie, 'GET', myGroupsPath);
const linkerMyAfterGroupDelete = await call(linkerCookie, 'GET', myGroupsPath);
check(
  'GET /api/groups/my após exclusão → grupo some dos ativos e o convite pendente some',
  (guestMyAfterDelete.json?.groups ?? []).every((item: any) => item.id !== deleteId) &&
    (linkerMyAfterGroupDelete.json?.pendingInvites ?? []).every(
      (item: any) => item.inviteId !== deleteLinkerInviteId && item.groupId !== deleteId,
    ),
  { guest: guestMyAfterDelete.json, linker: linkerMyAfterGroupDelete.json },
);

const deleteAgain = await call(ownerCookie, 'DELETE', `/api/groups/${deleteId}`);
check(
  'DELETE /api/groups/:groupId novamente → 404',
  deleteAgain.status === 404,
  deleteAgain.json,
);

// Limpeza dos dados de teste (cascade remove membros, disponibilidades e convites).
await prisma.group.deleteMany({
  where: { ownerId: { in: [owner.id, guest.id, invitee.id, linker.id] } },
});
await prisma.user.deleteMany({
  where: { id: { in: [owner.id, guest.id, invitee.id, linker.id] } },
});
await prisma.$disconnect();

console.log(failures === 0 ? '\nTodos os checks passaram' : `\n${failures} check(s) falharam`);
process.exit(failures === 0 ? 0 : 1);
