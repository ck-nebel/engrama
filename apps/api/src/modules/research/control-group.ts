/**
 * Grupo de controle da pesquisa: durante o estudo, esses participantes estudam
 * com os métodos habituais e usam a plataforma só para os testes e questionários.
 * Por isso a API bloqueia, para eles, as sessões de estudo e a geração de perguntas —
 * a restrição não depende só de um aviso na interface.
 *
 * Ao fim do estudo, basta o pesquisador retirar o participante do grupo para
 * liberar o uso completo (controle em "lista de espera").
 */
import type { User } from '../../db/schema.js';
import { HttpError } from '../../lib/errors.js';

export const CONTROL_GROUP_MESSAGE =
  'Durante a pesquisa, o grupo de controle estuda com os métodos habituais: as sessões de estudo e a geração de perguntas ficam desativadas.';

export function isStudyBlocked(user: Pick<User, 'studyGroup'>): boolean {
  return user.studyGroup === 'control';
}

export function assertCanStudy(user: Pick<User, 'studyGroup'>, message = CONTROL_GROUP_MESSAGE): void {
  if (isStudyBlocked(user)) throw new HttpError(403, message, 'control_group');
}
