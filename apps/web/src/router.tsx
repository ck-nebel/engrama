import { lazy, type ComponentType } from 'react';
import { createBrowserRouter } from 'react-router';
import { AppLayout, FocusLayout, PublicLayout, RequireRole } from '@/components/layout/AppLayout';
import { LoginPage } from '@/pages/auth/LoginPage';
import { RegisterPage } from '@/pages/auth/RegisterPage';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { RouteErrorPage } from '@/pages/RouteErrorPage';

/** Carrega a página sob demanda (divide o JavaScript por rota). */
function page<K extends string>(loader: () => Promise<Record<K, ComponentType>>, name: K) {
  return lazy(async () => ({ default: (await loader())[name] }));
}

const DashboardPage = page(() => import('@/pages/DashboardPage'), 'DashboardPage');
const StudyHomePage = page(() => import('@/pages/study/StudyHomePage'), 'StudyHomePage');
const StudySessionPage = page(() => import('@/pages/study/StudySessionPage'), 'StudySessionPage');
const MaterialsPage = page(() => import('@/pages/materials/MaterialsPage'), 'MaterialsPage');
const NewMaterialPage = page(() => import('@/pages/materials/NewMaterialPage'), 'NewMaterialPage');
const MaterialDetailPage = page(() => import('@/pages/materials/MaterialDetailPage'), 'MaterialDetailPage');
const CalendarPage = page(() => import('@/pages/CalendarPage'), 'CalendarPage');
const ProgressPage = page(() => import('@/pages/ProgressPage'), 'ProgressPage');
const GroupsPage = page(() => import('@/pages/groups/GroupsPage'), 'GroupsPage');
const GroupDetailPage = page(() => import('@/pages/groups/GroupDetailPage'), 'GroupDetailPage');
const SettingsPage = page(() => import('@/pages/SettingsPage'), 'SettingsPage');
const SusPage = page(() => import('@/pages/SusPage'), 'SusPage');
const MyTestsPage = page(() => import('@/pages/tests/MyTestsPage'), 'MyTestsPage');
const TakeTestPage = page(() => import('@/pages/tests/TakeTestPage'), 'TakeTestPage');
const AboutPage = page(() => import('@/pages/AboutPage'), 'AboutPage');
const TermsPage = page(() => import('@/pages/TermsPage'), 'TermsPage');
const EvaluatePage = page(() => import('@/pages/research/EvaluatePage'), 'EvaluatePage');
const ResearchPage = page(() => import('@/pages/research/ResearchPage'), 'ResearchPage');
const ResearchTestPage = page(() => import('@/pages/research/ResearchTestPage'), 'ResearchTestPage');

// Cada layout tem uma tela de erro própria e as páginas têm outra, exibida dentro do layout
// (o menu continua acessível quando só a página falha).
export const router = createBrowserRouter([
  { path: '/entrar', element: <LoginPage />, errorElement: <RouteErrorPage /> },
  { path: '/cadastro', element: <RegisterPage />, errorElement: <RouteErrorPage /> },
  {
    element: <PublicLayout />,
    errorElement: <RouteErrorPage />,
    children: [{ errorElement: <RouteErrorPage />, children: [{ path: '/termos', element: <TermsPage /> }] }],
  },
  {
    element: <FocusLayout />,
    errorElement: <RouteErrorPage />,
    children: [{ errorElement: <RouteErrorPage />, children: [{ path: '/estudar/sessao/:id', element: <StudySessionPage /> }] }],
  },
  {
    element: <AppLayout />,
    errorElement: <RouteErrorPage />,
    children: [
      {
        errorElement: <RouteErrorPage />,
        children: [
          { path: '/', element: <DashboardPage /> },
          { path: '/estudar', element: <StudyHomePage /> },
          { path: '/materiais', element: <MaterialsPage /> },
          { path: '/materiais/novo', element: <NewMaterialPage /> },
          { path: '/materiais/:id', element: <MaterialDetailPage /> },
          { path: '/calendario', element: <CalendarPage /> },
          { path: '/progresso', element: <ProgressPage /> },
          { path: '/grupos', element: <GroupsPage /> },
          { path: '/grupos/:id', element: <GroupDetailPage /> },
          { path: '/configuracoes', element: <SettingsPage /> },
          { path: '/questionario', element: <SusPage /> },
          { path: '/testes', element: <MyTestsPage /> },
          { path: '/testes/:assignmentId', element: <TakeTestPage /> },
          { path: '/sobre', element: <AboutPage /> },
          {
            path: '/avaliacao',
            element: (
              <RequireRole roles={['evaluator', 'researcher']}>
                <EvaluatePage />
              </RequireRole>
            ),
          },
          {
            path: '/pesquisa',
            element: (
              <RequireRole roles={['researcher']}>
                <ResearchPage />
              </RequireRole>
            ),
          },
          {
            path: '/pesquisa/testes/:id',
            element: (
              <RequireRole roles={['researcher']}>
                <ResearchTestPage />
              </RequireRole>
            ),
          },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
]);
