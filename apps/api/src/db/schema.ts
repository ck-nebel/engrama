/**
 * Modelo de dados (PostgreSQL) definido com Drizzle ORM.
 *
 * Entidades principais:
 *  - users ............... estudantes, avaliadores (especialistas) e pesquisadores
 *  - materials ........... textos de estudo enviados pelo próprio estudante
 *  - generation_jobs ..... execuções do módulo de geração de perguntas (LLM)
 *  - cards ............... perguntas geradas + estado do algoritmo SM-2
 *  - study_sessions ...... sessões de revisão (fila intercalada)
 *  - reviews ............. log de cada resposta (base para as métricas da pesquisa)
 *  - sus_responses ....... questionário de usabilidade SUS
 *  - question_evaluations  avaliação da qualidade das perguntas por especialistas
 *  - retention_tests* .... testes de retenção pré/pós (validação experimental)
 *  - study_groups* ....... grupos de estudo: membros, meta semanal e materiais compartilhados
 *
 * Este arquivo não importa outros módulos locais para que o drizzle-kit
 * consiga lê-lo isoladamente ao gerar as migrações.
 */
import { relations } from 'drizzle-orm';
import {
  type AnyPgColumn,
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

// ---------------------------------------------------------------------------
// Enums
// ---------------------------------------------------------------------------

export const roleEnum = pgEnum('role', ['student', 'evaluator', 'researcher']);
export const studyGroupEnum = pgEnum('study_group', ['experimental', 'control']);
/** Modalidade do curso de graduação do estudante (moderadora na avaliação da plataforma). */
export const courseModalityEnum = pgEnum('course_modality', ['presencial', 'ead']);
export const sourceTypeEnum = pgEnum('source_type', ['text', 'pdf', 'docx', 'txt']);
export const questionTypeEnum = pgEnum('question_type', ['multiple_choice', 'true_false', 'short_answer']);
/** Taxonomia de Bloom revisada (Anderson & Krathwohl, 2001). */
export const bloomLevelEnum = pgEnum('bloom_level', ['remember', 'understand', 'apply', 'analyze', 'evaluate', 'create']);
export const cardStatusEnum = pgEnum('card_status', ['active', 'suspended']);
export const cardOriginEnum = pgEnum('card_origin', ['llm', 'demo', 'user']);
export const jobStatusEnum = pgEnum('job_status', ['queued', 'running', 'succeeded', 'failed']);
export const gradingMethodEnum = pgEnum('grading_method', ['exact', 'llm', 'heuristic', 'self']);
export const sessionModeEnum = pgEnum('session_mode', ['scheduled', 'practice']);
export const testPhaseEnum = pgEnum('test_phase', ['pre', 'post']);
export const assignmentPhaseEnum = pgEnum('assignment_phase', ['closed', 'pre', 'post']);

export type Role = (typeof roleEnum.enumValues)[number];
export type StudyGroup = (typeof studyGroupEnum.enumValues)[number];
export type SourceType = (typeof sourceTypeEnum.enumValues)[number];
export type QuestionType = (typeof questionTypeEnum.enumValues)[number];
export type BloomLevel = (typeof bloomLevelEnum.enumValues)[number];
export type CardStatus = (typeof cardStatusEnum.enumValues)[number];
export type CardOrigin = (typeof cardOriginEnum.enumValues)[number];
export type JobStatus = (typeof jobStatusEnum.enumValues)[number];
export type GradingMethod = (typeof gradingMethodEnum.enumValues)[number];
export type SessionMode = (typeof sessionModeEnum.enumValues)[number];
export type TestPhase = (typeof testPhaseEnum.enumValues)[number];
export type AssignmentPhase = (typeof assignmentPhaseEnum.enumValues)[number];

/** Parâmetros usados em uma geração de perguntas (guardados para rastreabilidade). */
export interface GenerationParams {
  count: number;
  bloomLevels: BloomLevel[];
  types: QuestionType[];
  difficulty: 'auto' | 'easier' | 'standard' | 'harder';
  resolvedDifficulty?: 'easier' | 'standard' | 'harder';
  focus?: string | null;
}

const tz = { withTimezone: true } as const;

const timestamps = {
  createdAt: timestamp('created_at', tz).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', tz)
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

// ---------------------------------------------------------------------------
// Usuários
// ---------------------------------------------------------------------------

export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: varchar('name', { length: 120 }).notNull(),
    /** Sempre armazenado em minúsculas. */
    email: varchar('email', { length: 254 }).notNull(),
    passwordHash: text('password_hash').notNull(),
    role: roleEnum('role').notNull().default('student'),
    /** Código pseudonimizado usado nas exportações da pesquisa (LGPD). */
    participantCode: varchar('participant_code', { length: 16 }).notNull(),
    studyGroup: studyGroupEnum('study_group'),
    /** Informada pelo próprio estudante no cadastro ou nas configurações (opcional). */
    courseModality: courseModalityEnum('course_modality'),
    timezone: varchar('timezone', { length: 64 }).notNull().default('America/Sao_Paulo'),
    /** Hora local em que um novo "dia de estudo" começa (como no Anki). */
    dayStartHour: smallint('day_start_hour').notNull().default(4),
    newCardsPerDay: smallint('new_cards_per_day').notNull().default(20),
    maxReviewsPerDay: smallint('max_reviews_per_day').notNull().default(200),
    /** Esconde as alternativas até o estudante tentar lembrar (mais esforço de recuperação). */
    hideOptionsFirst: boolean('hide_options_first').notNull().default(false),
    consentAt: timestamp('consent_at', tz),
    lastActiveAt: timestamp('last_active_at', tz),
    ...timestamps,
  },
  (t) => [uniqueIndex('users_email_unique').on(t.email), uniqueIndex('users_participant_code_unique').on(t.participantCode)],
);

// ---------------------------------------------------------------------------
// Materiais e geração
// ---------------------------------------------------------------------------

export const materials = pgTable(
  'materials',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: varchar('title', { length: 200 }).notNull(),
    subject: varchar('subject', { length: 80 }),
    content: text('content').notNull(),
    sourceType: sourceTypeEnum('source_type').notNull().default('text'),
    sourceFilename: varchar('source_filename', { length: 255 }),
    wordCount: integer('word_count').notNull().default(0),
    /** Material disponibilizado pelo pesquisador para avaliação das perguntas por especialistas. */
    evaluationPool: boolean('evaluation_pool').notNull().default(false),
    /** Material original de onde esta cópia foi importada (compartilhado em um grupo de estudo). */
    copiedFromId: uuid('copied_from_id').references((): AnyPgColumn => materials.id, { onDelete: 'set null' }),
    ...timestamps,
  },
  (t) => [index('materials_user_idx').on(t.userId), index('materials_copied_from_idx').on(t.copiedFromId)],
);

export const generationJobs = pgTable(
  'generation_jobs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    materialId: uuid('material_id')
      .notNull()
      .references(() => materials.id, { onDelete: 'cascade' }),
    status: jobStatusEnum('status').notNull().default('queued'),
    provider: varchar('provider', { length: 40 }).notNull(),
    model: varchar('model', { length: 120 }).notNull(),
    promptVersion: varchar('prompt_version', { length: 20 }).notNull(),
    params: jsonb('params').$type<GenerationParams>().notNull(),
    chunksTotal: integer('chunks_total').notNull().default(0),
    chunksDone: integer('chunks_done').notNull().default(0),
    questionsCreated: integer('questions_created').notNull().default(0),
    questionsRejected: integer('questions_rejected').notNull().default(0),
    rejectionReasons: jsonb('rejection_reasons').$type<Record<string, number>>().notNull().default({}),
    keyConcepts: jsonb('key_concepts').$type<string[]>().notNull().default([]),
    inputTokens: integer('input_tokens').notNull().default(0),
    outputTokens: integer('output_tokens').notNull().default(0),
    latencyMs: integer('latency_ms').notNull().default(0),
    error: text('error'),
    createdAt: timestamp('created_at', tz).notNull().defaultNow(),
    startedAt: timestamp('started_at', tz),
    finishedAt: timestamp('finished_at', tz),
  },
  (t) => [index('generation_jobs_material_idx').on(t.materialId)],
);

// ---------------------------------------------------------------------------
// Cartões (perguntas) + estado do SM-2
// ---------------------------------------------------------------------------

export const cards = pgTable(
  'cards',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    materialId: uuid('material_id')
      .notNull()
      .references(() => materials.id, { onDelete: 'cascade' }),
    generationJobId: uuid('generation_job_id').references(() => generationJobs.id, { onDelete: 'set null' }),
    origin: cardOriginEnum('origin').notNull().default('llm'),
    type: questionTypeEnum('type').notNull(),
    bloomLevel: bloomLevelEnum('bloom_level').notNull(),
    /** 1 (fácil) a 5 (muito difícil), estimada pelo LLM. */
    difficulty: smallint('difficulty').notNull().default(3),
    /** Rótulo do conceito/seção — usado para intercalar a revisão. */
    topic: varchar('topic', { length: 120 }).notNull().default('Geral'),
    question: text('question').notNull(),
    options: jsonb('options').$type<string[]>(),
    correctOption: smallint('correct_option'),
    /** Resposta modelo. Em V/F: "true" ou "false". */
    answer: text('answer').notNull(),
    keyPoints: jsonb('key_points').$type<string[]>().notNull().default([]),
    explanation: text('explanation').notNull().default(''),
    /** Trecho literal do material que sustenta a resposta. */
    sourceExcerpt: text('source_excerpt').notNull().default(''),
    /** 0–1: quanto o trecho citado foi localizado no material (verificação automática de fidelidade). */
    fidelityScore: doublePrecision('fidelity_score'),
    status: cardStatusEnum('status').notNull().default('active'),
    flagged: boolean('flagged').notNull().default(false),
    flagReason: text('flag_reason'),
    // Estado do SM-2 (Woźniak, 1990)
    repetitions: integer('repetitions').notNull().default(0),
    easeFactor: doublePrecision('ease_factor').notNull().default(2.5),
    intervalDays: integer('interval_days').notNull().default(0),
    /** Início do dia de estudo em que o cartão vence. Nulo = cartão novo. */
    dueAt: timestamp('due_at', tz),
    lastReviewedAt: timestamp('last_reviewed_at', tz),
    reviewCount: integer('review_count').notNull().default(0),
    lapses: integer('lapses').notNull().default(0),
    ...timestamps,
  },
  (t) => [index('cards_user_due_idx').on(t.userId, t.dueAt), index('cards_material_idx').on(t.materialId)],
);

// ---------------------------------------------------------------------------
// Sessões e log de revisões
// ---------------------------------------------------------------------------

export const studySessions = pgTable(
  'study_sessions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    mode: sessionModeEnum('mode').notNull().default('scheduled'),
    materialIds: jsonb('material_ids').$type<string[] | null>(),
    /** Fila planejada, na ordem intercalada apresentada ao estudante. */
    cardIds: jsonb('card_ids').$type<string[]>().notNull(),
    cardsPlanned: integer('cards_planned').notNull(),
    startedAt: timestamp('started_at', tz).notNull().defaultNow(),
    endedAt: timestamp('ended_at', tz),
  },
  (t) => [index('study_sessions_user_idx').on(t.userId, t.startedAt)],
);

export const reviews = pgTable(
  'reviews',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    cardId: uuid('card_id')
      .notNull()
      .references(() => cards.id, { onDelete: 'cascade' }),
    sessionId: uuid('session_id').references(() => studySessions.id, { onDelete: 'set null' }),
    answeredAt: timestamp('answered_at', tz).notNull().defaultNow(),
    /** Momento em que a nota 0–5 foi confirmada. Nulo = resposta sem nota (sessão abandonada). */
    ratedAt: timestamp('rated_at', tz),
    /** Repetição no mesmo dia (passo 7 do SM-2 original): registrada, mas não altera o agendamento. */
    isRedrill: boolean('is_redrill').notNull().default(false),
    /** Prática livre (fora do calendário): registrada, mas não altera o agendamento. */
    isPractice: boolean('is_practice').notNull().default(false),
    wasNew: boolean('was_new').notNull().default(false),
    // Resposta
    selectedOption: smallint('selected_option'),
    userAnswer: text('user_answer'),
    gaveUp: boolean('gave_up').notNull().default(false),
    isCorrect: boolean('is_correct'),
    gradingMethod: gradingMethodEnum('grading_method').notNull(),
    gradingScore: doublePrecision('grading_score'),
    gradingFeedback: text('grading_feedback'),
    responseTimeMs: integer('response_time_ms'),
    suggestedQuality: smallint('suggested_quality'),
    quality: smallint('quality'),
    // Agendamento antes/depois
    prevRepetitions: integer('prev_repetitions'),
    prevEaseFactor: doublePrecision('prev_ease_factor'),
    prevIntervalDays: integer('prev_interval_days'),
    newRepetitions: integer('new_repetitions'),
    newEaseFactor: doublePrecision('new_ease_factor'),
    newIntervalDays: integer('new_interval_days'),
    dueAtBefore: timestamp('due_at_before', tz),
    nextDueAt: timestamp('next_due_at', tz),
    /** Dias de atraso em relação à data agendada (aderência ao calendário). */
    daysLate: integer('days_late'),
    /** Probabilidade de recordação estimada no momento da revisão (para calibração). */
    predictedRecall: doublePrecision('predicted_recall'),
    // Fotografia do cartão no momento da revisão (para análise)
    questionType: questionTypeEnum('question_type').notNull(),
    bloomLevel: bloomLevelEnum('bloom_level').notNull(),
    difficulty: smallint('difficulty').notNull(),
    materialId: uuid('material_id').references(() => materials.id, { onDelete: 'set null' }),
  },
  (t) => [
    index('reviews_user_time_idx').on(t.userId, t.answeredAt),
    index('reviews_card_idx').on(t.cardId),
    index('reviews_session_idx').on(t.sessionId),
  ],
);

// ---------------------------------------------------------------------------
// Pesquisa: SUS, avaliação por especialistas e testes de retenção
// ---------------------------------------------------------------------------

export const susResponses = pgTable('sus_responses', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  answers: jsonb('answers').$type<number[]>().notNull(),
  score: doublePrecision('score').notNull(),
  comment: text('comment'),
  createdAt: timestamp('created_at', tz).notNull().defaultNow(),
});

export const questionEvaluations = pgTable(
  'question_evaluations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    cardId: uuid('card_id')
      .notNull()
      .references(() => cards.id, { onDelete: 'cascade' }),
    evaluatorId: uuid('evaluator_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    relevance: smallint('relevance').notNull(),
    fidelity: smallint('fidelity').notNull(),
    clarity: smallint('clarity').notNull(),
    difficultyAdequacy: smallint('difficulty_adequacy').notNull(),
    bloomAgrees: boolean('bloom_agrees').notNull(),
    suggestedBloom: bloomLevelEnum('suggested_bloom'),
    comment: text('comment'),
    createdAt: timestamp('created_at', tz).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('question_evaluations_unique').on(t.cardId, t.evaluatorId)],
);

export const retentionTests = pgTable('retention_tests', {
  id: uuid('id').primaryKey().defaultRandom(),
  title: varchar('title', { length: 200 }).notNull(),
  description: text('description'),
  sourceText: text('source_text').notNull(),
  createdById: uuid('created_by_id').references(() => users.id, { onDelete: 'set null' }),
  generationStatus: jobStatusEnum('generation_status').notNull().default('queued'),
  generationError: text('generation_error'),
  ...timestamps,
});

export const retentionTestItems = pgTable(
  'retention_test_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    testId: uuid('test_id')
      .notNull()
      .references(() => retentionTests.id, { onDelete: 'cascade' }),
    position: integer('position').notNull(),
    type: questionTypeEnum('type').notNull(),
    bloomLevel: bloomLevelEnum('bloom_level').notNull(),
    difficulty: smallint('difficulty').notNull().default(3),
    topic: varchar('topic', { length: 120 }).notNull().default('Geral'),
    question: text('question').notNull(),
    options: jsonb('options').$type<string[]>(),
    correctOption: smallint('correct_option'),
    answer: text('answer').notNull(),
    keyPoints: jsonb('key_points').$type<string[]>().notNull().default([]),
    explanation: text('explanation').notNull().default(''),
    sourceExcerpt: text('source_excerpt').notNull().default(''),
  },
  (t) => [index('retention_test_items_test_idx').on(t.testId)],
);

export const retentionTestAssignments = pgTable(
  'retention_test_assignments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    testId: uuid('test_id')
      .notNull()
      .references(() => retentionTests.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    openPhase: assignmentPhaseEnum('open_phase').notNull().default('closed'),
    createdAt: timestamp('created_at', tz).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('retention_test_assignments_unique').on(t.testId, t.userId)],
);

export const retentionTestAttempts = pgTable(
  'retention_test_attempts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    assignmentId: uuid('assignment_id')
      .notNull()
      .references(() => retentionTestAssignments.id, { onDelete: 'cascade' }),
    testId: uuid('test_id')
      .notNull()
      .references(() => retentionTests.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    phase: testPhaseEnum('phase').notNull(),
    startedAt: timestamp('started_at', tz).notNull().defaultNow(),
    submittedAt: timestamp('submitted_at', tz),
    /** Proporção de acertos (0–1), com crédito parcial nas respostas abertas. */
    score: doublePrecision('score'),
    total: integer('total').notNull().default(0),
  },
  (t) => [uniqueIndex('retention_test_attempts_unique').on(t.assignmentId, t.phase)],
);

export const retentionTestAnswers = pgTable(
  'retention_test_answers',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    attemptId: uuid('attempt_id')
      .notNull()
      .references(() => retentionTestAttempts.id, { onDelete: 'cascade' }),
    itemId: uuid('item_id')
      .notNull()
      .references(() => retentionTestItems.id, { onDelete: 'cascade' }),
    selectedOption: smallint('selected_option'),
    userAnswer: text('user_answer'),
    isCorrect: boolean('is_correct'),
    score: doublePrecision('score').notNull().default(0),
    gradingMethod: gradingMethodEnum('grading_method').notNull(),
    feedback: text('feedback'),
    /** Pesquisador que corrigiu manualmente a nota automática (se houver). */
    overriddenById: uuid('overridden_by_id').references(() => users.id, { onDelete: 'set null' }),
  },
  (t) => [uniqueIndex('retention_test_answers_unique').on(t.attemptId, t.itemId)],
);

// ---------------------------------------------------------------------------
// Grupos de estudo (comunidade e constância)
// ---------------------------------------------------------------------------

export const studyGroups = pgTable(
  'study_groups',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: varchar('name', { length: 80 }).notNull(),
    description: text('description'),
    /** Código para entrar no grupo (8 caracteres sem ambiguidade); gerar outro invalida o anterior. */
    inviteCode: varchar('invite_code', { length: 12 }).notNull(),
    /** Responsável pelo grupo (também é membro). */
    ownerId: uuid('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** Meta compartilhada: dias com estudo por semana esperados de cada membro (1–7). */
    weeklyGoalDays: smallint('weekly_goal_days').notNull().default(4),
    ...timestamps,
  },
  (t) => [uniqueIndex('study_groups_invite_code_unique').on(t.inviteCode)],
);

export const studyGroupMembers = pgTable(
  'study_group_members',
  {
    groupId: uuid('group_id')
      .notNull()
      .references(() => studyGroups.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    joinedAt: timestamp('joined_at', tz).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('study_group_members_unique').on(t.groupId, t.userId), index('study_group_members_user_idx').on(t.userId)],
);

/** Materiais compartilhados com um grupo: os membros podem importar uma cópia (texto + perguntas). */
export const studyGroupMaterials = pgTable(
  'study_group_materials',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    groupId: uuid('group_id')
      .notNull()
      .references(() => studyGroups.id, { onDelete: 'cascade' }),
    materialId: uuid('material_id')
      .notNull()
      .references(() => materials.id, { onDelete: 'cascade' }),
    sharedById: uuid('shared_by_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    sharedAt: timestamp('shared_at', tz).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('study_group_materials_unique').on(t.groupId, t.materialId)],
);

// ---------------------------------------------------------------------------
// Relações (para consultas relacionais do Drizzle)
// ---------------------------------------------------------------------------

export const usersRelations = relations(users, ({ many }) => ({
  materials: many(materials),
  cards: many(cards),
  reviews: many(reviews),
}));

export const materialsRelations = relations(materials, ({ one, many }) => ({
  user: one(users, { fields: [materials.userId], references: [users.id] }),
  cards: many(cards),
  generationJobs: many(generationJobs),
}));

export const generationJobsRelations = relations(generationJobs, ({ one }) => ({
  material: one(materials, { fields: [generationJobs.materialId], references: [materials.id] }),
}));

export const cardsRelations = relations(cards, ({ one, many }) => ({
  material: one(materials, { fields: [cards.materialId], references: [materials.id] }),
  user: one(users, { fields: [cards.userId], references: [users.id] }),
  reviews: many(reviews),
}));

export const reviewsRelations = relations(reviews, ({ one }) => ({
  card: one(cards, { fields: [reviews.cardId], references: [cards.id] }),
  session: one(studySessions, { fields: [reviews.sessionId], references: [studySessions.id] }),
}));

export const retentionTestsRelations = relations(retentionTests, ({ many }) => ({
  items: many(retentionTestItems),
  assignments: many(retentionTestAssignments),
}));

export const retentionTestItemsRelations = relations(retentionTestItems, ({ one }) => ({
  test: one(retentionTests, { fields: [retentionTestItems.testId], references: [retentionTests.id] }),
}));

export const retentionTestAssignmentsRelations = relations(retentionTestAssignments, ({ one, many }) => ({
  test: one(retentionTests, { fields: [retentionTestAssignments.testId], references: [retentionTests.id] }),
  user: one(users, { fields: [retentionTestAssignments.userId], references: [users.id] }),
  attempts: many(retentionTestAttempts),
}));

export const retentionTestAttemptsRelations = relations(retentionTestAttempts, ({ one, many }) => ({
  assignment: one(retentionTestAssignments, {
    fields: [retentionTestAttempts.assignmentId],
    references: [retentionTestAssignments.id],
  }),
  answers: many(retentionTestAnswers),
}));

export const retentionTestAnswersRelations = relations(retentionTestAnswers, ({ one }) => ({
  attempt: one(retentionTestAttempts, {
    fields: [retentionTestAnswers.attemptId],
    references: [retentionTestAttempts.id],
  }),
  item: one(retentionTestItems, { fields: [retentionTestAnswers.itemId], references: [retentionTestItems.id] }),
}));

export const studyGroupsRelations = relations(studyGroups, ({ one, many }) => ({
  owner: one(users, { fields: [studyGroups.ownerId], references: [users.id] }),
  members: many(studyGroupMembers),
  materials: many(studyGroupMaterials),
}));

export const studyGroupMembersRelations = relations(studyGroupMembers, ({ one }) => ({
  group: one(studyGroups, { fields: [studyGroupMembers.groupId], references: [studyGroups.id] }),
  user: one(users, { fields: [studyGroupMembers.userId], references: [users.id] }),
}));

export const studyGroupMaterialsRelations = relations(studyGroupMaterials, ({ one }) => ({
  group: one(studyGroups, { fields: [studyGroupMaterials.groupId], references: [studyGroups.id] }),
  material: one(materials, { fields: [studyGroupMaterials.materialId], references: [materials.id] }),
  sharedBy: one(users, { fields: [studyGroupMaterials.sharedById], references: [users.id] }),
}));

export type User = typeof users.$inferSelect;
export type Material = typeof materials.$inferSelect;
export type GenerationJob = typeof generationJobs.$inferSelect;
export type Card = typeof cards.$inferSelect;
export type NewCard = typeof cards.$inferInsert;
export type Review = typeof reviews.$inferSelect;
export type StudySession = typeof studySessions.$inferSelect;
export type RetentionTest = typeof retentionTests.$inferSelect;
export type RetentionTestItem = typeof retentionTestItems.$inferSelect;
export type StudyGroupRow = typeof studyGroups.$inferSelect;
