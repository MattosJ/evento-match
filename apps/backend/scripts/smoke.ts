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
