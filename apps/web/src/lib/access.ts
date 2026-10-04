import type { User } from './types';

/**
 * Participantes do grupo de controle estudam com os métodos habituais durante a pesquisa:
 * a API bloqueia sessões de estudo e geração de perguntas, e a interface esconde essas áreas
 * (e as dicas sobre técnicas de estudo, que seriam uma intervenção).
 */
export function isStudyBlocked(user: Pick<User, 'studyGroup'> | null | undefined): boolean {
  return user?.studyGroup === 'control';
}
