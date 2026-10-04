/** Hooks de dados (TanStack Query) para todas as rotas da API. */
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { api, ApiError, qs } from './api';
import type {
  AttemptDetail,
  Breakdown,
  CalendarDay,
  CalibrationBin,
  Card,
  CourseModality,
  DayDetail,
  EvaluationCard,
  EvaluationSummary,
  ExtractResult,
  ForecastDay,
  GenerationJob,
  GenerationOptions,
  GenerationParams,
  GroupDetail,
  GroupInfo,
  GroupListItem,
  HistoryDay,
  ImportSharedResult,
  Intervals,
  Material,
  MaterialDetail,
  MaterialListItem,
  MyTest,
  Overview,
  Participant,
  RecentSession,
  ResearchOverview,
  RetentionTestDetail,
  RetentionTestListItem,
  SessionQueue,
  StartSessionResult,
  StudySummary,
  TestToTake,
  User,
} from './types';

// ---------------------------------------------------------------------------
// Autenticação e conta
// ---------------------------------------------------------------------------

export function useMe() {
  return useQuery({
    queryKey: ['me'],
    queryFn: async () => {
      try {
        return (await api.get<{ user: User }>('/auth/me')).user;
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) return null;
        throw e;
      }
    },
    staleTime: 5 * 60_000,
  });
}

export function useAuthConfig() {
  return useQuery({
    queryKey: ['auth-config'],
    queryFn: () => api.get<{ registrationOpen: boolean; inviteRequired: boolean }>('/auth/config'),
    staleTime: Infinity,
  });
}

export function useLogin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { email: string; password: string }) => api.post<{ user: User }>('/auth/login', body),
    onSuccess: (data) => {
      qc.clear();
      qc.setQueryData(['me'], data.user);
    },
  });
}

export function useRegister() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: {
      name: string;
      email: string;
      password: string;
      consent: boolean;
      inviteCode?: string;
      timezone?: string;
      courseModality?: CourseModality;
    }) => api.post<{ user: User }>('/auth/register', body),
    onSuccess: (data) => {
      qc.clear();
      qc.setQueryData(['me'], data.user);
    },
  });
}

export function useLogout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<void>('/auth/logout'),
    onSettled: () => {
      qc.clear();
      qc.setQueryData(['me'], null);
    },
  });
}

export function useUpdateMe() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (
      body: Partial<
        Pick<
          User,
          'name' | 'timezone' | 'dayStartHour' | 'newCardsPerDay' | 'maxReviewsPerDay' | 'hideOptionsFirst' | 'courseModality'
        >
      >,
    ) => api.patch<{ user: User }>('/me', body),
    onSuccess: (data) => {
      qc.setQueryData(['me'], data.user);
      void qc.invalidateQueries({ queryKey: ['study-summary'] });
    },
  });
}

export function useChangePassword() {
  return useMutation({
    mutationFn: (body: { currentPassword: string; newPassword: string }) => api.post<void>('/me/password', body),
  });
}

export function useDeleteAccount() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (password: string) => api.delete('/me', { password }),
    onSuccess: () => {
      qc.clear();
      qc.setQueryData(['me'], null);
    },
  });
}

// ---------------------------------------------------------------------------
// Materiais e geração
// ---------------------------------------------------------------------------

export function useMaterials() {
  return useQuery({
    queryKey: ['materials'],
    queryFn: async () => (await api.get<{ items: MaterialListItem[] }>('/materials')).items,
  });
}

export function useMaterial(id: string | undefined, poll = false) {
  return useQuery({
    queryKey: ['material', id],
    queryFn: () => api.get<MaterialDetail>(`/materials/${id}`),
    enabled: Boolean(id),
    refetchInterval: poll ? 1500 : false,
  });
}

export function useCreateMaterial() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: {
      title: string;
      subject?: string | null;
      content: string;
      sourceType?: string;
      sourceFilename?: string | null;
    }) => api.post<{ material: Material; suggestedQuestionCount: number }>('/materials', body),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['materials'] }),
  });
}

export function useUpdateMaterial(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { title?: string; subject?: string | null; content?: string }) =>
      api.patch<{ material: Material }>(`/materials/${id}`, body),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['material', id] });
      void qc.invalidateQueries({ queryKey: ['materials'] });
    },
  });
}

export function useDeleteMaterial() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/materials/${id}`),
    onSuccess: () => invalidateStudyData(qc),
  });
}

export function useExtractFile() {
  return useMutation({
    mutationFn: (file: File) => {
      const form = new FormData();
      form.append('file', file);
      return api.upload<ExtractResult>('/materials/extract', form);
    },
  });
}

export function useGenerationOptions() {
  return useQuery({
    queryKey: ['generation-options'],
    queryFn: () => api.get<GenerationOptions>('/generation/options'),
    staleTime: 10 * 60_000,
  });
}

export function useGenerate(materialId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Partial<GenerationParams>) => api.post<{ job: GenerationJob }>(`/materials/${materialId}/generate`, body),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['material', materialId] }),
  });
}

export function useJob(jobId: string | null | undefined) {
  return useQuery({
    queryKey: ['job', jobId],
    queryFn: async () => (await api.get<{ job: GenerationJob }>(`/generation-jobs/${jobId}`)).job,
    enabled: Boolean(jobId),
    refetchInterval: (q) => (q.state.data && ['succeeded', 'failed'].includes(q.state.data.status) ? false : 1200),
  });
}

// ---------------------------------------------------------------------------
// Cartões
// ---------------------------------------------------------------------------

export interface CardFilters {
  materialId?: string;
  status?: 'active' | 'suspended';
  type?: string;
  bloomLevel?: string;
  flagged?: boolean;
  state?: 'new' | 'review' | 'due';
  q?: string;
  sort?: 'created' | 'due' | 'difficulty' | 'topic';
  limit?: number;
  offset?: number;
}

export function useCards(filters: CardFilters, enabled = true) {
  return useQuery({
    queryKey: ['cards', filters],
    queryFn: () => api.get<{ items: Card[]; total: number }>(`/cards${qs({ ...filters })}`),
    enabled,
    placeholderData: (prev) => prev,
  });
}

function invalidateCards(qc: QueryClient) {
  void qc.invalidateQueries({ queryKey: ['cards'] });
  void qc.invalidateQueries({ queryKey: ['material'] });
  void qc.invalidateQueries({ queryKey: ['materials'] });
  void qc.invalidateQueries({ queryKey: ['study-summary'] });
}

export function useCreateCard() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Record<string, unknown>) => api.post<{ card: Card }>('/cards', body),
    onSuccess: () => invalidateCards(qc),
  });
}

export function useUpdateCard() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string } & Record<string, unknown>) => api.patch<{ card: Card }>(`/cards/${id}`, body),
    onSuccess: () => invalidateCards(qc),
  });
}

export function useCardAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, action, body }: { id: string; action: 'flag' | 'unflag' | 'reset'; body?: unknown }) =>
      api.post<{ card: Card }>(`/cards/${id}/${action}`, body),
    onSuccess: () => invalidateCards(qc),
  });
}

export function useDeleteCard() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/cards/${id}`),
    onSuccess: () => invalidateCards(qc),
  });
}

export function useBulkCards() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { ids: string[]; action: 'suspend' | 'activate' | 'delete' }) =>
      api.post<{ affected: number }>('/cards/bulk', body),
    onSuccess: () => invalidateCards(qc),
  });
}

// ---------------------------------------------------------------------------
// Estudo
// ---------------------------------------------------------------------------

export function invalidateStudyData(qc: QueryClient) {
  for (const key of [
    'study-summary',
    'recent-sessions',
    'overview',
    'history',
    'forecast',
    'breakdown',
    'intervals',
    'calibration',
    'calendar',
    'day',
    'materials',
    'material',
    'cards',
    'groups',
    'group',
  ]) {
    void qc.invalidateQueries({ queryKey: [key] });
  }
}

export function useStudySummary() {
  return useQuery({
    queryKey: ['study-summary'],
    queryFn: () => api.get<StudySummary>('/study/summary'),
    refetchOnWindowFocus: true,
  });
}

export function useRecentSessions() {
  return useQuery({
    queryKey: ['recent-sessions'],
    queryFn: async () => (await api.get<{ items: RecentSession[] }>('/study/sessions')).items,
  });
}

export function useStartSession() {
  return useMutation({
    mutationFn: (body: { mode?: 'scheduled' | 'practice'; materialIds?: string[]; limit?: number }) =>
      api.post<StartSessionResult>('/study/sessions', body),
  });
}

export function useSessionQueue(sessionId: string | undefined) {
  return useQuery({
    queryKey: ['session-queue', sessionId],
    queryFn: () => api.get<SessionQueue>(`/study/sessions/${sessionId}/queue`),
    enabled: Boolean(sessionId),
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
}

// ---------------------------------------------------------------------------
// Estatísticas
// ---------------------------------------------------------------------------

export const useOverview = () => useQuery({ queryKey: ['overview'], queryFn: () => api.get<Overview>('/stats/overview') });

export const useHistory = (days: number) =>
  useQuery({
    queryKey: ['history', days],
    queryFn: async () => (await api.get<{ items: HistoryDay[] }>(`/stats/history?days=${days}`)).items,
  });

export const useForecast = (days: number) =>
  useQuery({
    queryKey: ['forecast', days],
    queryFn: async () => (await api.get<{ items: ForecastDay[] }>(`/stats/forecast?days=${days}`)).items,
  });

export const useBreakdown = () => useQuery({ queryKey: ['breakdown'], queryFn: () => api.get<Breakdown>('/stats/breakdown') });

export const useIntervals = (weeks: number) =>
  useQuery({ queryKey: ['intervals', weeks], queryFn: () => api.get<Intervals>(`/stats/intervals?weeks=${weeks}`) });

export const useCalibration = () =>
  useQuery({
    queryKey: ['calibration'],
    queryFn: async () => (await api.get<{ items: CalibrationBin[] }>('/stats/calibration')).items,
  });

export const useCalendar = (month: string) =>
  useQuery({
    queryKey: ['calendar', month],
    queryFn: async () => (await api.get<{ items: CalendarDay[] }>(`/stats/calendar?month=${month}`)).items,
    placeholderData: (prev) => prev,
  });

export const useDayDetail = (date: string | null) =>
  useQuery({
    queryKey: ['day', date],
    queryFn: () => api.get<DayDetail>(`/stats/day?date=${date}`),
    enabled: Boolean(date),
  });

// ---------------------------------------------------------------------------
// Grupos de estudo
// ---------------------------------------------------------------------------

export function useGroups(enabled = true) {
  return useQuery({
    queryKey: ['groups'],
    queryFn: async () => (await api.get<{ items: GroupListItem[] }>('/groups')).items,
    enabled,
  });
}

export function useGroup(id: string | undefined, enabled = true) {
  return useQuery({
    queryKey: ['group', id],
    queryFn: () => api.get<GroupDetail>(`/groups/${id}`),
    enabled: Boolean(id) && enabled,
  });
}

function invalidateGroup(qc: QueryClient, id: string) {
  void qc.invalidateQueries({ queryKey: ['group', id] });
  void qc.invalidateQueries({ queryKey: ['groups'] });
}

/**
 * Depois de sair do grupo ou de excluí-lo: tira-o da lista. O detalhe não é buscado de novo
 * (a API responderia 404) — a tela navega para a lista, e o cache antigo expira sozinho.
 */
function forgetGroup(qc: QueryClient, id: string) {
  qc.setQueryData<GroupListItem[]>(['groups'], (list) => list?.filter((g) => g.id !== id));
  void qc.invalidateQueries({ queryKey: ['groups'] });
}

export interface GroupFormBody {
  name: string;
  description: string | null;
  weeklyGoalDays: number;
}

export function useCreateGroup() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: GroupFormBody) => api.post<{ group: GroupInfo }>('/groups', body),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['groups'] }),
  });
}

export function useJoinGroup() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (code: string) => api.post<{ group: GroupInfo }>('/groups/join', { code }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['groups'] }),
  });
}

export function useUpdateGroup(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Partial<GroupFormBody>) => api.patch<{ group: GroupInfo }>(`/groups/${id}`, body),
    onSuccess: () => invalidateGroup(qc, id),
  });
}

export function useRegenerateInviteCode(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<{ group: GroupInfo }>(`/groups/${id}/invite-code`),
    onSuccess: () => invalidateGroup(qc, id),
  });
}

export function useDeleteGroup(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.delete(`/groups/${id}`),
    onSuccess: () => forgetGroup(qc, id),
  });
}

export function useLeaveGroup(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<void>(`/groups/${id}/leave`),
    onSuccess: () => forgetGroup(qc, id),
  });
}

export function useRemoveGroupMember(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) => api.delete(`/groups/${id}/members/${userId}`),
    onSuccess: () => invalidateGroup(qc, id),
  });
}

export function useShareMaterial(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (materialId: string) => api.post<{ share: { id: string } }>(`/groups/${id}/materials`, { materialId }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['group', id] }),
  });
}

export function useUnshareMaterial(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (shareId: string) => api.delete(`/groups/${id}/materials/${shareId}`),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['group', id] }),
  });
}

export function useImportSharedMaterial(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (shareId: string) => api.post<ImportSharedResult>(`/groups/${id}/materials/${shareId}/import`),
    // As perguntas importadas entram como novas: atualiza materiais, sessão do dia etc.
    onSuccess: () => invalidateStudyData(qc),
  });
}

// ---------------------------------------------------------------------------
// SUS e testes do participante
// ---------------------------------------------------------------------------

export const useSus = () =>
  useQuery({
    queryKey: ['sus'],
    queryFn: () => api.get<{ items: string[]; latest: { score: number; grade: string; createdAt: string } | null }>('/sus'),
  });

export function useSubmitSus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { answers: number[]; comment?: string }) => api.post<{ score: number; grade: string }>('/sus', body),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['sus'] }),
  });
}

export const useMyTests = () =>
  useQuery({ queryKey: ['my-tests'], queryFn: async () => (await api.get<{ items: MyTest[] }>('/tests')).items });

export function useStartTest() {
  return useMutation({ mutationFn: (assignmentId: string) => api.post<TestToTake>(`/tests/${assignmentId}/start`) });
}

export function useSubmitTest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      attemptId,
      answers,
    }: {
      attemptId: string;
      answers: { itemId: string; selectedOption?: number | null; userAnswer?: string | null }[];
    }) => api.post<{ submitted: boolean; answered: number; total: number }>(`/tests/attempts/${attemptId}/submit`, { answers }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['my-tests'] }),
  });
}

// ---------------------------------------------------------------------------
// Pesquisa
// ---------------------------------------------------------------------------

export const useResearchOverview = () =>
  useQuery({ queryKey: ['research', 'overview'], queryFn: () => api.get<ResearchOverview>('/research/overview') });

export const useParticipants = () =>
  useQuery({
    queryKey: ['research', 'participants'],
    queryFn: async () => (await api.get<{ items: Participant[] }>('/research/participants')).items,
  });

export function useUpdateParticipant() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string; studyGroup?: string | null; role?: string }) =>
      api.patch(`/research/participants/${id}`, body),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['research'] }),
  });
}

export const useResearchMaterials = () =>
  useQuery({
    queryKey: ['research', 'materials'],
    queryFn: () =>
      api.get<{
        mine: { id: string; title: string; evaluationPool: boolean; wordCount: number }[];
        all: { id: string; title: string; wordCount: number; participantCode: string; studyGroup: string | null }[];
      }>('/research/materials'),
  });

export function useSetEvaluationPool() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, enabled }: { id: string; enabled: boolean }) =>
      api.patch(`/research/materials/${id}/evaluation-pool`, { enabled }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['research'] }),
  });
}

export const useEvaluationSummary = (enabled = true) =>
  useQuery({
    queryKey: ['research', 'evaluation-summary'],
    queryFn: () => api.get<EvaluationSummary>('/research/evaluation/summary'),
    enabled,
  });

export const useNextEvaluation = () =>
  useQuery({
    queryKey: ['evaluation-next'],
    queryFn: () =>
      api.get<{ card: EvaluationCard | null; progress: { pool: number; evaluated: number } }>('/research/evaluation/next'),
    refetchOnWindowFocus: false,
  });

export function useSubmitEvaluation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Record<string, unknown>) => api.post('/research/evaluation', body),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['evaluation-next'] });
      void qc.invalidateQueries({ queryKey: ['research', 'evaluation-summary'] });
    },
  });
}

export const useRetentionTests = () =>
  useQuery({
    queryKey: ['research', 'tests'],
    queryFn: async () => (await api.get<{ items: RetentionTestListItem[] }>('/research/tests')).items,
    refetchInterval: (q) => (q.state.data?.some((t) => ['queued', 'running'].includes(t.generationStatus)) ? 1500 : false),
  });

export const useRetentionTest = (id: string | undefined) =>
  useQuery({
    queryKey: ['research', 'test', id],
    queryFn: () => api.get<RetentionTestDetail>(`/research/tests/${id}`),
    enabled: Boolean(id),
    refetchInterval: (q) => (q.state.data && ['queued', 'running'].includes(q.state.data.test.generationStatus) ? 1500 : false),
  });

export function useCreateRetentionTest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Record<string, unknown>) => api.post<{ test: { id: string } }>('/research/tests', body),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['research', 'tests'] }),
  });
}

export function useResearchMutation<TBody = unknown>(fn: (body: TBody) => Promise<unknown>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['research'] }),
  });
}

export const useAttempt = (id: string | null) =>
  useQuery({
    queryKey: ['research', 'attempt', id],
    queryFn: () => api.get<AttemptDetail>(`/research/attempts/${id}`),
    enabled: Boolean(id),
  });
