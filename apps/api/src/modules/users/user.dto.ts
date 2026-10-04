import type { User } from '../../db/schema.js';

/** Representação pública do usuário (sem hash de senha). */
export function toPublicUser(u: User) {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    participantCode: u.participantCode,
    studyGroup: u.studyGroup,
    courseModality: u.courseModality,
    timezone: u.timezone,
    dayStartHour: u.dayStartHour,
    newCardsPerDay: u.newCardsPerDay,
    maxReviewsPerDay: u.maxReviewsPerDay,
    hideOptionsFirst: u.hideOptionsFirst,
    consentAt: u.consentAt,
    createdAt: u.createdAt,
  };
}

export type PublicUser = ReturnType<typeof toPublicUser>;

export function dayConfig(u: Pick<User, 'timezone' | 'dayStartHour'>) {
  return { timezone: u.timezone, dayStartHour: u.dayStartHour };
}
