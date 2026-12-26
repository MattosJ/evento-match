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

const [owner, guest] = await Promise.all([smokeUser('owner'), smokeUser('guest')]);
const ownerCookie = cookieFor(owner.id);
const guestCookie = cookieFor(guest.id);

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

// Limpeza dos dados de teste (cascade remove membros e disponibilidades).
await prisma.group.deleteMany({ where: { ownerId: { in: [owner.id, guest.id] } } });
await prisma.user.deleteMany({ where: { id: { in: [owner.id, guest.id] } } });
await prisma.$disconnect();

console.log(failures === 0 ? '\nTodos os checks passaram' : `\n${failures} check(s) falharam`);
process.exit(failures === 0 ? 0 : 1);
