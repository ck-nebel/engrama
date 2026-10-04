/**
 * Dados de demonstração: cria uma conta de estudante com três materiais e
 * cerca de três semanas de histórico de estudo simulado (pelo próprio motor
 * de sessões e pelo SM-2), além de uma conta de pesquisador.
 *
 *   npm run db:seed            (usa o gerador heurístico — sem custo)
 *   SEED_USE_LLM=true npm run db:seed   (usa o provedor de IA configurado)
 *
 * Contas criadas (recriadas a cada execução):
 *   estudante:    demo@engrama.app      / demo1234
 *   pesquisador:  pesquisa@engrama.app  / pesquisa1234
 *
 * Para demonstrar o módulo de pesquisa, também são criados três participantes
 * SIMULADOS (P-SIM01 experimental; P-SIM02 e P-SIM03 controle) e um teste de
 * retenção com pré e pós-teste respondidos. São dados fictícios, só para
 * conhecer o painel, a exportação e o script de análise — nunca resultados.
 *
 * Grupo de estudos de demonstração: "Grupo de estudos – ADS 2026", do estudante
 * demo, com cinco colegas FICTÍCIOS (senha de todos: colega1234), cada um com o
 * seu histórico de estudo simulado — uns cumprem a meta semanal, outros não — e
 * dois materiais compartilhados (um do estudante demo e um da Ana):
 *   ana.souza@engrama.app, bruno.lima@engrama.app, carla.dias@engrama.app,
 *   diego.martins@engrama.app, elisa.nunes@engrama.app
 * Os colegas não têm grupo na pesquisa, por isso ficam fora das análises.
 */
import { and, eq, inArray } from 'drizzle-orm';
import { env } from '../config/env.js';
import { seededRng } from '../lib/random.js';
import { DAY_MS, studyDayStart } from '../lib/time.js';
import { hashPassword } from '../modules/auth/auth.service.js';
import { awaitJob, createGenerationJob } from '../modules/generation/generation.service.js';
import { createGroup, importSharedMaterial, joinGroupByCode, shareMaterial } from '../modules/groups/groups.service.js';
import { overrideLlmClient } from '../modules/llm/index.js';
import { cardRetrievability } from '../modules/srs/retention.js';
import { answerCard, finishSession, rateReview, startSession } from '../modules/study/study.service.js';
import {
  assignTest,
  awaitTestGeneration,
  createRetentionTest,
  getTestDetail,
  setAssignmentPhase,
  startMyTest,
  submitMyTest,
  type TestAnswerInput,
} from '../modules/research/retention-tests.service.js';
import { susScore } from '../modules/research/sus.js';
import type { Quality } from '../modules/srs/sm2.js';
import type { Rng } from '../lib/random.js';
import { closeDb, db } from './client.js';
import { runMigrations } from './migrate.js';
import { SAMPLE_ADS_MATERIALS, SAMPLE_MATERIALS } from './sample-texts.js';
import {
  cards,
  generationJobs,
  materials,
  retentionTestAttempts,
  retentionTestItems,
  retentionTests,
  studyGroupMaterials,
  studyGroupMembers,
  studyGroups,
  susResponses,
  users,
  type User,
} from './schema.js';

const DEMO_EMAIL = 'demo@engrama.app';
const RESEARCHER_EMAIL = 'pesquisa@engrama.app';
const SIMULATED = [
  {
    email: 'simulado1@engrama.app',
    name: 'Participante simulado 1',
    code: 'P-SIM01',
    group: 'experimental',
    modality: 'presencial',
  },
  { email: 'simulado2@engrama.app', name: 'Participante simulado 2', code: 'P-SIM02', group: 'control', modality: 'ead' },
  { email: 'simulado3@engrama.app', name: 'Participante simulado 3', code: 'P-SIM03', group: 'control', modality: 'presencial' },
] as const;
const CLASSMATE_PASSWORD = 'colega1234';
const ADS = SAMPLE_ADS_MATERIALS;
const SAMPLES = SAMPLE_MATERIALS;
/**
 * Colegas fictícios do grupo de estudos; `skip` é a chance de pular um dia de estudo (ritmos variados).
 * Dois materiais e poucas perguntas novas por dia: sempre há o que estudar nas três semanas.
 */
const CLASSMATES = [
  { email: 'ana.souza@engrama.app', name: 'Ana Souza', code: 'P-COL01', skip: 0.05, materials: [ADS[0]!, ADS[1]!] },
  { email: 'bruno.lima@engrama.app', name: 'Bruno Lima', code: 'P-COL02', skip: 0.35, materials: [ADS[1]!, SAMPLES[0]!] },
  { email: 'carla.dias@engrama.app', name: 'Carla Dias', code: 'P-COL03', skip: 0.55, materials: [SAMPLES[1]!, SAMPLES[2]!] },
  { email: 'diego.martins@engrama.app', name: 'Diego Martins', code: 'P-COL04', skip: 0.75, materials: [SAMPLES[2]!, ADS[1]!] },
  { email: 'elisa.nunes@engrama.app', name: 'Elisa Nunes', code: 'P-COL05', skip: 0.15, materials: [SAMPLES[0]!, SAMPLES[1]!] },
];
const GROUP_NAME = 'Grupo de estudos – ADS 2026';
const DAYS = 21;

async function main() {
  if (env.isProduction && process.env.SEED_FORCE !== 'true') {
    throw new Error('Recusando executar o seed em produção (defina SEED_FORCE=true se tiver certeza).');
  }
  await runMigrations();
  if (process.env.SEED_USE_LLM !== 'true') overrideLlmClient(null);

  // Testes de retenção do pesquisador demo (a exclusão do usuário não os apaga: created_by_id vira nulo)
  const oldResearcher = await db.select({ id: users.id }).from(users).where(eq(users.email, RESEARCHER_EMAIL));
  if (oldResearcher[0]) await db.delete(retentionTests).where(eq(retentionTests.createdById, oldResearcher[0].id));
  await db
    .delete(users)
    .where(
      inArray(users.email, [DEMO_EMAIL, RESEARCHER_EMAIL, ...SIMULATED.map((p) => p.email), ...CLASSMATES.map((c) => c.email)]),
    );

  const [researcher] = await db
    .insert(users)
    .values({
      name: 'Pesquisador(a) Demo',
      email: RESEARCHER_EMAIL,
      passwordHash: await hashPassword('pesquisa1234'),
      role: 'researcher',
      participantCode: 'P-PESQ1',
      consentAt: new Date(),
    })
    .returning();

  const [student] = await db
    .insert(users)
    .values({
      name: 'Estudante Demo',
      email: DEMO_EMAIL,
      passwordHash: await hashPassword('demo1234'),
      role: 'student',
      participantCode: 'P-DEMO1',
      studyGroup: 'experimental',
      courseModality: 'ead',
      newCardsPerDay: 8,
      consentAt: new Date(Date.now() - (DAYS + 1) * DAY_MS),
    })
    .returning();
  const user = student!;

  // Materiais e perguntas
  const past = new Date(Date.now() - (DAYS + 1) * DAY_MS);
  for (const [i, m] of SAMPLE_MATERIALS.entries()) {
    const [mat] = await db
      .insert(materials)
      .values({
        userId: user.id,
        title: m.title,
        subject: m.subject,
        content: m.content,
        wordCount: m.content.split(/\s+/).length,
        evaluationPool: false,
        createdAt: new Date(past.getTime() + i * 3 * DAY_MS),
      })
      .returning();
    const job = await createGenerationJob(user.id, mat!.id, { count: 12 });
    await awaitJob(job.id);
    const created = new Date(past.getTime() + i * 3 * DAY_MS);
    await db.update(cards).set({ createdAt: created }).where(eq(cards.materialId, mat!.id));
    await db
      .update(generationJobs)
      .set({ createdAt: created, startedAt: created, finishedAt: created })
      .where(eq(generationJobs.id, job.id));
  }

  // Um material do pesquisador no conjunto de avaliação por especialistas
  const [evalMat] = await db
    .insert(materials)
    .values({
      userId: researcher!.id,
      title: 'Fotossíntese (conjunto de avaliação)',
      subject: 'Biologia',
      content: SAMPLE_MATERIALS[1]!.content,
      wordCount: SAMPLE_MATERIALS[1]!.content.split(/\s+/).length,
      evaluationPool: true,
    })
    .returning();
  const evalJob = await createGenerationJob(researcher!.id, evalMat!.id, { count: 10 });
  await awaitJob(evalJob.id);

  // Histórico simulado: o estudante estuda na maioria dos dias, às ~19h.
  const rng = seededRng(2026);
  const { sessions, answered } = await simulateStudy(user, rng, 0.17);

  const susAnswers = [4, 2, 5, 1, 4, 2, 5, 2, 4, 1];
  await db.insert(susResponses).values({
    userId: user.id,
    answers: susAnswers,
    score: susScore(susAnswers),
    comment: 'Gostei de não precisar criar as perguntas.',
    createdAt: new Date(Date.now() - DAY_MS),
  });

  await seedSimulatedResearch(researcher!, user, rng);
  const group = await seedStudyGroup(user);

  // eslint-disable-next-line no-console
  console.log(
    `Seed concluído: ${sessions} sessões e ${answered} respostas simuladas.\n` +
      `  Estudante:   ${DEMO_EMAIL} / demo1234\n` +
      `  Pesquisador: ${RESEARCHER_EMAIL} / pesquisa1234\n` +
      `  Pesquisa simulada: ${SIMULATED.map((p) => p.code).join(', ')} e um teste de retenção com pré e pós-teste (dados fictícios).\n` +
      `  Grupo de estudos: "${GROUP_NAME}" (código ${group.inviteCode}), com ${CLASSMATES.length} colegas fictícios ` +
      `(${CLASSMATES.map((c) => c.email).join(', ')} / ${CLASSMATE_PASSWORD}).`,
  );
}

/**
 * Grupo de estudos de demonstração, montado pelos mesmos serviços da aplicação:
 * colegas fictícios com ritmos de estudo diferentes, datas de entrada no passado
 * e dois materiais compartilhados — um já importado pela Carla, para que as duas
 * situações ("Importar" e "Já importado") possam ser vistas.
 */
async function seedStudyGroup(demo: User) {
  const rng = seededRng(2027);
  const created = new Date(Date.now() - (DAYS + 1) * DAY_MS);
  const classmates: User[] = [];
  for (const c of CLASSMATES) {
    const [u] = await db
      .insert(users)
      .values({
        name: c.name,
        email: c.email,
        passwordHash: await hashPassword(CLASSMATE_PASSWORD),
        role: 'student',
        participantCode: c.code,
        newCardsPerDay: 2,
        consentAt: created,
      })
      .returning();
    for (const m of c.materials) {
      const [mat] = await db
        .insert(materials)
        .values({
          userId: u!.id,
          title: m.title,
          subject: m.subject,
          content: m.content,
          wordCount: m.content.split(/\s+/).length,
          createdAt: created,
        })
        .returning();
      const job = await createGenerationJob(u!.id, mat!.id, { count: 20 });
      await awaitJob(job.id);
      await db.update(cards).set({ createdAt: created }).where(eq(cards.materialId, mat!.id));
      await db
        .update(generationJobs)
        .set({ createdAt: created, startedAt: created, finishedAt: created })
        .where(eq(generationJobs.id, job.id));
    }
    await simulateStudy(u!, rng, c.skip);
    classmates.push(u!);
  }

  const group = await createGroup(demo, {
    name: GROUP_NAME,
    description:
      'Turma de Análise e Desenvolvimento de Sistemas: revisões ao longo da semana para chegar às provas com o conteúdo em dia.',
    weeklyGoalDays: 4,
  });
  for (const u of classmates) await joinGroupByCode(u, group.inviteCode);
  for (const [i, u] of [demo, ...classmates].entries()) {
    await db
      .update(studyGroupMembers)
      .set({ joinedAt: new Date(Date.now() - (DAYS - 2 * i) * DAY_MS) })
      .where(and(eq(studyGroupMembers.groupId, group.id), eq(studyGroupMembers.userId, u.id)));
  }
  await db
    .update(studyGroups)
    .set({ createdAt: new Date(Date.now() - DAYS * DAY_MS) })
    .where(eq(studyGroups.id, group.id));

  const [memory] = await db
    .select()
    .from(materials)
    .where(and(eq(materials.userId, demo.id), eq(materials.title, SAMPLE_MATERIALS[0]!.title)));
  const [anaMaterial] = await db
    .select()
    .from(materials)
    .where(and(eq(materials.userId, classmates[0]!.id), eq(materials.title, ADS[0]!.title)));
  const demoShare = await shareMaterial(demo, group.id, memory!.id);
  const anaShare = await shareMaterial(classmates[0]!, group.id, anaMaterial!.id);
  for (const [share, daysAgo] of [
    [demoShare, 6],
    [anaShare, 2],
  ] as const) {
    await db
      .update(studyGroupMaterials)
      .set({ sharedAt: new Date(Date.now() - daysAgo * DAY_MS) })
      .where(eq(studyGroupMaterials.id, share.id));
  }
  await importSharedMaterial(classmates[2]!, group.id, demoShare.id);
  return group;
}

/** Simula ~3 semanas de estudo: sessões diárias às ~19h, com alguns dias sem estudo. */
async function simulateStudy(user: User, rng: Rng, skipProbability: number) {
  let sessions = 0;
  let answered = 0;
  for (let d = DAYS; d >= 1; d--) {
    if (rng() < skipProbability) continue; // alguns dias sem estudo (aderência imperfeita)
    const dayStart = studyDayStart(new Date(Date.now() - d * DAY_MS), user);
    const now = dayStart.set({ hour: 19, minute: Math.floor(rng() * 50) }).toJSDate();
    const s = await startSession(user, {}, now);
    if (!s.session) continue;
    sessions++;
    let t = now.getTime();
    for (const c of s.cards) {
      const [card] = await db.select().from(cards).where(eq(cards.id, c.id));
      const r = cardRetrievability(card!, new Date(t)) ?? 0.7;
      const recalled = rng() < Math.min(0.97, r + 0.05);
      const rt = Math.round(3000 + rng() * (recalled ? 12_000 : 20_000));
      t += rt + 4000;
      const at = new Date(t);
      const a = await answerCard(
        user,
        s.session.id,
        recalled
          ? { cardId: c.id, selectedOption: card!.correctOption, userAnswer: card!.answer, responseTimeMs: rt }
          : rng() < 0.3
            ? { cardId: c.id, gaveUp: true, responseTimeMs: rt }
            : {
                cardId: c.id,
                selectedOption: card!.options ? (card!.correctOption! + 1) % card!.options.length : null,
                userAnswer: 'não lembro',
                responseTimeMs: rt,
              },
        at,
      );
      const q = (a.suggestedQuality ?? (recalled ? 4 : 1)) as Quality;
      const res = await rateReview(user, a.reviewId, q, at);
      answered++;
      if (res.needsRedrill) {
        t += 30_000;
        const again = await answerCard(
          user,
          s.session.id,
          { cardId: c.id, selectedOption: card!.correctOption, userAnswer: card!.answer, responseTimeMs: 5000, isRedrill: true },
          new Date(t),
        );
        await rateReview(user, again.reviewId, 4, new Date(t));
      }
    }
    await finishSession(user, s.session.id, new Date(t + 1000));
  }
  return { sessions, answered };
}

/**
 * Pesquisa simulada (dados FICTÍCIOS): participantes extras nos dois grupos e um
 * teste de retenção respondido no pré e no pós-teste pelos mesmos caminhos da
 * aplicação (início, envio e correção das tentativas).
 */
async function seedSimulatedResearch(researcher: User, demo: User, rng: Rng) {
  const participants: User[] = [demo];
  for (const p of SIMULATED) {
    const [u] = await db
      .insert(users)
      .values({
        name: p.name,
        email: p.email,
        passwordHash: await hashPassword(`simulado-${p.code}`),
        role: 'student',
        participantCode: p.code,
        studyGroup: p.group,
        courseModality: p.modality,
        newCardsPerDay: 8,
        consentAt: new Date(Date.now() - (DAYS + 1) * DAY_MS),
      })
      .returning();
    participants.push(u!);
    // Todos estudam o mesmo material; só o grupo experimental gera perguntas e usa as sessões.
    const [mat] = await db
      .insert(materials)
      .values({
        userId: u!.id,
        title: SAMPLE_MATERIALS[1]!.title,
        subject: SAMPLE_MATERIALS[1]!.subject,
        content: SAMPLE_MATERIALS[1]!.content,
        wordCount: SAMPLE_MATERIALS[1]!.content.split(/\s+/).length,
        createdAt: new Date(Date.now() - (DAYS + 1) * DAY_MS),
      })
      .returning();
    if (p.group === 'experimental') {
      const job = await createGenerationJob(u!.id, mat!.id, { count: 12 });
      await awaitJob(job.id);
      await db
        .update(cards)
        .set({ createdAt: new Date(Date.now() - (DAYS + 1) * DAY_MS) })
        .where(eq(cards.materialId, mat!.id));
      await simulateStudy(u!, rng, 0.3);
      const answers = [4, 2, 4, 2, 4, 1, 4, 2, 5, 2];
      await db.insert(susResponses).values({
        userId: u!.id,
        answers,
        score: susScore(answers),
        comment: 'Participante simulado.',
        createdAt: new Date(Date.now() - DAY_MS),
      });
    }
  }

  // Teste de retenção a partir do material “Fotossíntese” do estudante demo
  const [photosynthesis] = await db
    .select()
    .from(materials)
    .where(eq(materials.userId, demo.id))
    .then((rows) => rows.filter((m) => m.title === SAMPLE_MATERIALS[1]!.title));
  const test = await createRetentionTest(researcher, {
    title: 'Fotossíntese — teste de retenção (simulado)',
    description: 'Dados fictícios criados pelo seed para demonstração.',
    materialId: photosynthesis!.id,
    count: 12,
    types: ['multiple_choice', 'short_answer'],
  });
  await awaitTestGeneration(test.id);
  await assignTest(
    test.id,
    participants.map((u) => u.id),
  );
  const items = await db.select().from(retentionTestItems).where(eq(retentionTestItems.testId, test.id));
  const detail = await getTestDetail(test.id);

  const answerAll = (pCorrect: number): TestAnswerInput[] =>
    items.map((item) => {
      const correct = rng() < pCorrect;
      if (item.type === 'short_answer')
        return { itemId: item.id, userAnswer: correct ? item.answer : rng() < 0.5 ? 'não sei' : '' };
      const n = item.options?.length ?? 2;
      return {
        itemId: item.id,
        selectedOption: correct ? item.correctOption : ((item.correctOption ?? 0) + 1 + Math.floor(rng() * (n - 1))) % n,
      };
    });

  for (const [phase, daysAgo] of [
    ['pre', DAYS + 1],
    ['post', 0],
  ] as const) {
    for (const u of participants) {
      const assignment = detail.assignments.find((a) => a.userId === u.id)!;
      await setAssignmentPhase(assignment.id, phase);
      const started = await startMyTest(u, assignment.id);
      const experimental = u.studyGroup === 'experimental';
      const pCorrect = phase === 'pre' ? 0.35 + rng() * 0.15 : experimental ? 0.7 + rng() * 0.2 : 0.45 + rng() * 0.15;
      await submitMyTest(u, started.attempt.id, answerAll(pCorrect));
      const when = new Date(Date.now() - daysAgo * DAY_MS - 2 * 60 * 60 * 1000);
      await db
        .update(retentionTestAttempts)
        .set({ startedAt: new Date(when.getTime() - 15 * 60 * 1000), submittedAt: when })
        .where(eq(retentionTestAttempts.id, started.attempt.id));
      await setAssignmentPhase(assignment.id, 'closed');
    }
  }
}

main()
  .then(() => closeDb())
  .catch(async (err) => {
    // eslint-disable-next-line no-console
    console.error(err);
    await closeDb();
    process.exit(1);
  });
