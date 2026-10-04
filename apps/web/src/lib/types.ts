/** Tipos das respostas da API (espelham os DTOs do back-end). */

export type Role = 'student' | 'evaluator' | 'researcher';
export type StudyGroup = 'experimental' | 'control';
/** Modalidade do curso de graduação, informada pelo estudante (opcional). */
export type CourseModality = 'presencial' | 'ead';
export type QuestionType = 'multiple_choice' | 'true_false' | 'short_answer';
export type BloomLevel = 'remember' | 'understand' | 'apply' | 'analyze' | 'evaluate' | 'create';
export type Maturity = 'new' | 'learning' | 'young' | 'mature';
export type JobStatus = 'queued' | 'running' | 'succeeded' | 'failed';
export type Verdict = 'correct' | 'partial' | 'incorrect';
export type GradingMethod = 'exact' | 'llm' | 'heuristic' | 'self';

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  participantCode: string;
  studyGroup: StudyGroup | null;
  courseModality: CourseModality | null;
  timezone: string;
  dayStartHour: number;
  newCardsPerDay: number;
  maxReviewsPerDay: number;
  hideOptionsFirst: boolean;
  consentAt: string | null;
  createdAt: string;
}

export interface CardStats {
  total: number;
  active: number;
  suspended: number;
  flagged: number;
  new: number;
  learning: number;
  young: number;
  mature: number;
  dueNow: number;
  estimatedRetention: number | null;
  reviews?: number;
  accuracy?: number | null;
}

export interface MaterialListItem {
  id: string;
  title: string;
  subject: string | null;
  sourceType: 'text' | 'pdf' | 'docx' | 'txt';
  sourceFilename: string | null;
  wordCount: number;
  evaluationPool: boolean;
  createdAt: string;
  updatedAt: string;
  preview: string;
  stats: CardStats;
}

export interface Material {
  id: string;
  title: string;
  subject: string | null;
  content: string;
  sourceType: 'text' | 'pdf' | 'docx' | 'txt';
  sourceFilename: string | null;
  wordCount: number;
  evaluationPool: boolean;
  /** Material original, quando este foi importado de um grupo de estudo. */
  copiedFromId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface GenerationParams {
  count: number;
  bloomLevels: BloomLevel[];
  types: QuestionType[];
  difficulty: 'auto' | 'easier' | 'standard' | 'harder';
  resolvedDifficulty?: 'easier' | 'standard' | 'harder';
  focus?: string | null;
}

export interface GenerationJob {
  id: string;
  materialId: string;
  status: JobStatus;
  provider: string;
  model: string;
  promptVersion: string;
  params: GenerationParams;
  chunksTotal: number;
  chunksDone: number;
  questionsCreated: number;
  questionsRejected: number;
  rejectionReasons: Record<string, number>;
  keyConcepts: string[];
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
  error: string | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
}

export interface MaterialDetail {
  material: Material;
  stats: CardStats;
  jobs: GenerationJob[];
  keyConcepts: string[];
  suggestedQuestionCount: number;
}

export interface Card {
  id: string;
  materialId: string;
  origin: 'llm' | 'demo' | 'user';
  type: QuestionType;
  bloomLevel: BloomLevel;
  difficulty: number;
  topic: string;
  question: string;
  options: string[] | null;
  correctOption: number | null;
  answer: string;
  keyPoints: string[];
  explanation: string;
  sourceExcerpt: string;
  fidelityScore: number | null;
  status: 'active' | 'suspended';
  flagged: boolean;
  flagReason: string | null;
  srs: {
    repetitions: number;
    easeFactor: number;
    intervalDays: number;
    dueAt: string | null;
    lastReviewedAt: string | null;
    reviewCount: number;
    lapses: number;
    maturity: Maturity;
    retrievability: number | null;
  };
  createdAt: string;
  updatedAt: string;
}

export interface StudyCard {
  id: string;
  materialId: string;
  materialTitle: string;
  type: QuestionType;
  bloomLevel: BloomLevel;
  difficulty: number;
  topic: string;
  question: string;
  options: string[] | null;
  isNew: boolean;
}

export interface StudySummary {
  totalActiveCards: number;
  dueCount: number;
  dueTotal: number;
  newAvailable: number;
  newToday: number;
  newLimitLeft: number;
  reviewLimitLeft: number;
  today: { answered: number; newIntroduced: number; passed: number; studyTimeMs: number };
  nextDueAt: string | null;
  dayStartedAt: string;
  dayEndsAt: string;
}

export interface StudySessionInfo {
  id: string;
  mode: 'scheduled' | 'practice';
  startedAt: string;
  endedAt: string | null;
  cardsPlanned: number;
}

export interface StartSessionResult {
  session: StudySessionInfo | null;
  cards: StudyCard[];
}

export interface SessionQueue {
  session: StudySessionInfo;
  answered: number;
  passed: number;
  cards: StudyCard[];
}

export interface AnswerResult {
  reviewId: string;
  isCorrect: boolean | null;
  verdict: Verdict | null;
  gradingScore: number | null;
  gradingMethod: GradingMethod;
  feedback: string | null;
  missingPoints: string[];
  suggestedQuality: number | null;
  isRedrill: boolean;
  isPractice: boolean;
  correctOption: number | null;
  answer: string;
  keyPoints: string[];
  explanation: string;
  sourceExcerpt: string;
}

export interface RateResult {
  rescheduled: boolean;
  needsRedrill: boolean;
  passed?: boolean;
  repetitions: number;
  easeFactor: number;
  intervalDays: number;
  nextDueAt: string | null;
}

export interface SessionSummary {
  session: StudySessionInfo;
  answered: number;
  passed: number;
  accuracy: number | null;
  autoGraded: number;
  autoCorrect: number;
  redrills: number;
  newCards: number;
  qualityHistogram: number[];
  durationMs: number;
  avgResponseMs: number | null;
  byMaterial: { materialId: string; title: string; answered: number; passed: number }[];
}

export interface RecentSession extends StudySessionInfo {
  answered: number;
  passed: number;
  lastActivityAt: string | null;
}

export interface Overview {
  cards: CardStats;
  materials: number;
  streak: { current: number; longest: number };
  reviews: { total: number; last7d: number; last30d: number };
  accuracy: { allTime: number | null; last7d: number | null; last30d: number | null };
  observedRetention30d: number | null;
  retention: { now: number | null; in7d: number | null; in30d: number | null };
  studyTimeMs: { last7d: number; total: number };
  adherence: { scheduledReviews30d: number; onTimeRate: number | null; avgDaysLate: number | null };
}

export interface HistoryDay {
  date: string;
  reviews: number;
  passed: number;
  newCards: number;
  redrills: number;
  practice: number;
  timeMs: number;
}

export interface ForecastDay {
  date: string;
  due: number;
  overdue: number;
}

export interface BreakdownRow {
  key: string;
  reviews: number;
  passed: number;
  autoGraded: number;
  autoCorrect: number;
  avgQuality: number;
  avgResponseMs: number | null;
  accuracy: number | null;
}

export interface Breakdown {
  byBloom: BreakdownRow[];
  byDifficulty: BreakdownRow[];
  byType: BreakdownRow[];
  qualityHistogram: number[];
  cardsByBloom: Record<string, number>;
}

export interface Intervals {
  weekly: { week: string; reviews: number; avgInterval: number; medianInterval: number; avgEase: number }[];
  distribution: { bucket: string; count: number }[];
  avgEase: number | null;
}

export interface CalibrationBin {
  range: [number, number];
  n: number;
  predicted: number;
  observed: number;
}

export interface CalendarDay {
  date: string;
  isToday: boolean;
  isPast: boolean;
  reviews: number;
  passed: number;
  newCards: number;
  due: number;
}

export interface DayDetail {
  date: string;
  done: {
    cardId: string;
    question: string;
    materialTitle: string;
    quality: number | null;
    isRedrill: boolean;
    answeredAt: string;
  }[];
  scheduled: { cardId: string; question: string; materialTitle: string; dueAt: string | null; topic: string }[];
}

export interface GenerationOptions {
  llm: { provider: string; model: string; demo: boolean; configured: boolean; grading: string };
  promptVersion: string;
  bloomLevels: { id: BloomLevel; label: string; description: string; verbs: string; default: boolean }[];
  types: { id: QuestionType; label: string }[];
}

export interface ExtractResult {
  text: string;
  sourceType: 'pdf' | 'docx' | 'txt';
  wordCount: number;
  suggestedTitle: string;
  filename: string;
  suggestedQuestionCount: number;
}

// Pesquisa -------------------------------------------------------------------

export interface Participant {
  id: string;
  participantCode: string;
  name: string;
  email: string;
  role: Role;
  studyGroup: StudyGroup | null;
  courseModality: CourseModality | null;
  createdAt: string;
  lastActiveAt: string | null;
  consentAt: string | null;
  materials: number;
  cards: number;
  reviews: number;
  accuracy: number | null;
  onTimeRate: number | null;
  studyDays: number;
  susScore: number | null;
  preTestScore: number | null;
  postTestScore: number | null;
  /** Grupos de estudo de que participa (não confundir com studyGroup, o grupo da pesquisa). */
  groupMemberships: number;
}

export interface ResearchOverview {
  totals: { participants: number; evaluators: number; researchers: number };
  byGroup: {
    group: StudyGroup | 'sem_grupo';
    participants: number;
    reviews: number;
    meanAccuracy: number | null;
    meanOnTimeRate: number | null;
    meanStudyDays: number | null;
    meanSus: number | null;
    susResponses: number;
    meanPreTest: number | null;
    meanPostTest: number | null;
  }[];
}

export interface EvaluationCard {
  id: string;
  type: QuestionType;
  bloomLevel: BloomLevel;
  difficulty: number;
  topic: string;
  question: string;
  options: string[] | null;
  correctOption: number | null;
  answer: string;
  keyPoints: string[];
  explanation: string;
  sourceExcerpt: string;
  materialTitle: string;
  materialContent: string;
}

export interface EvaluationSummaryGroup {
  key?: string;
  n: number;
  relevance: number | null;
  fidelity: number | null;
  clarity: number | null;
  difficultyAdequacy: number | null;
  bloomAgreement: number | null;
}

export interface EvaluationSummary {
  overall: EvaluationSummaryGroup;
  evaluators: number;
  cardsEvaluated: number;
  byBloom: EvaluationSummaryGroup[];
  byType: EvaluationSummaryGroup[];
  interRater: {
    cardsWithMultipleRatings: number;
    pairs: number;
    bloomJudgementAgreement: number | null;
    meanAbsoluteDifference: number | null;
  };
  automaticFidelity: { meanScore: number | null };
}

export interface RetentionTestListItem {
  id: string;
  title: string;
  description: string | null;
  generationStatus: JobStatus;
  generationError: string | null;
  createdAt: string;
  wordCount: number;
  items: number;
  assignments: number;
}

export interface RetentionTestItem {
  id: string;
  position: number;
  type: QuestionType;
  bloomLevel: BloomLevel;
  difficulty: number;
  topic: string;
  question: string;
  options: string[] | null;
  correctOption: number | null;
  answer: string;
  keyPoints: string[];
  explanation: string;
  sourceExcerpt: string;
}

export interface RetentionTestDetail {
  test: {
    id: string;
    title: string;
    description: string | null;
    sourceText: string;
    generationStatus: JobStatus;
    generationError: string | null;
    createdAt: string;
  };
  items: RetentionTestItem[];
  assignments: {
    id: string;
    userId: string;
    openPhase: 'closed' | 'pre' | 'post';
    createdAt: string;
    participantCode: string;
    name: string;
    studyGroup: StudyGroup | null;
    attempts: { id: string; phase: 'pre' | 'post'; startedAt: string; submittedAt: string | null; score: number | null }[];
  }[];
}

export interface AttemptDetail {
  attempt: { id: string; phase: 'pre' | 'post'; score: number | null; total: number; submittedAt: string | null };
  answers: {
    id: string;
    itemId: string;
    selectedOption: number | null;
    userAnswer: string | null;
    isCorrect: boolean | null;
    score: number;
    gradingMethod: GradingMethod;
    feedback: string | null;
    overridden: string | null;
    question: string;
    type: QuestionType;
    options: string[] | null;
    correctOption: number | null;
    expectedAnswer: string;
    position: number;
  }[];
}

export interface MyTest {
  assignmentId: string;
  openPhase: 'closed' | 'pre' | 'post';
  testId: string;
  title: string;
  description: string | null;
  completed: { pre: boolean; post: boolean };
  available: boolean;
  phase: 'pre' | 'post' | null;
}

export interface TestToTake {
  attempt: { id: string; phase: 'pre' | 'post'; startedAt: string };
  title: string;
  items: { id: string; type: QuestionType; question: string; options: string[] | null }[];
}

// Grupos de estudo --------------------------------------------------------------

export interface GroupInfo {
  id: string;
  name: string;
  description: string | null;
  inviteCode: string;
  weeklyGoalDays: number;
  ownerId: string;
  createdAt: string;
  updatedAt: string;
}

export interface GroupListItem {
  id: string;
  name: string;
  description: string | null;
  inviteCode: string;
  weeklyGoalDays: number;
  memberCount: number;
  isOwner: boolean;
  joinedAt: string;
  /** Seus dias com estudo nos últimos 7 dias. */
  daysThisWeek: number;
  /** Revisões do grupo todo nos últimos 7 dias. */
  reviews7d: number;
  membersMeetingGoal: number;
  goalProgress: number;
}

export interface GroupSummary {
  memberCount: number;
  membersMeetingGoal: number;
  reviews7d: number;
  /** Dias, entre os últimos 7, em que alguém do grupo estudou. */
  activeDays7d: number;
  /** Progresso coletivo rumo à meta (0–1). */
  goalProgress: number;
}

export interface GroupMember {
  userId: string;
  name: string;
  isOwner: boolean;
  isMe: boolean;
  joinedAt: string;
  daysThisWeek: number;
  reviews7d: number;
  accuracy7d: number | null;
  currentStreak: number;
  lastStudiedAt: string | null;
  goalMet: boolean;
}

export interface GroupSharedMaterial {
  shareId: string;
  materialId: string;
  title: string;
  subject: string | null;
  wordCount: number;
  activeCardCount: number;
  sharedBy: { id: string; name: string };
  sharedAt: string;
  isMine: boolean;
  /** Sua cópia, se você já importou este material. */
  importedMaterialId: string | null;
}

export interface GroupDetail {
  group: GroupInfo & { owner: { id: string; name: string } | null; isOwner: boolean };
  summary: GroupSummary;
  members: GroupMember[];
  sharedMaterials: GroupSharedMaterial[];
}

export type ImportSharedResult =
  { materialId: string; alreadyImported: true } | { materialId: string; cardsImported: number; alreadyImported: false };
