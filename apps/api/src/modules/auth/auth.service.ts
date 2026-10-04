import bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';
import { env } from '../../config/env.js';
import { db } from '../../db/client.js';
import { users, type User } from '../../db/schema.js';
import { badRequest, conflict, forbidden, unauthorized } from '../../lib/errors.js';
import { randomCode } from '../../lib/random.js';
import { isValidTimezone } from '../../lib/time.js';

const BCRYPT_ROUNDS = env.isTest ? 4 : 11;

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

async function uniqueParticipantCode(): Promise<string> {
  for (let i = 0; i < 20; i++) {
    const code = `P-${randomCode(5)}`;
    const [exists] = await db.select({ id: users.id }).from(users).where(eq(users.participantCode, code)).limit(1);
    if (!exists) return code;
  }
  throw new Error('Não foi possível gerar um código de participante único.');
}

export interface RegisterInput {
  name: string;
  email: string;
  password: string;
  consent: boolean;
  inviteCode?: string;
  timezone?: string;
  courseModality?: User['courseModality'];
}

export async function registerUser(input: RegisterInput): Promise<User> {
  if (!env.registrationOpen) throw forbidden('O cadastro de novos usuários está fechado no momento.');
  if (env.inviteCode && input.inviteCode?.trim() !== env.inviteCode) {
    throw forbidden('Código de convite inválido.');
  }
  if (!input.consent) throw badRequest('É necessário aceitar o termo de consentimento e a política de privacidade.');

  const email = input.email.trim().toLowerCase();
  const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
  if (existing) throw conflict('Já existe uma conta com este e-mail.');

  const role = env.researcherEmails.includes(email) ? 'researcher' : 'student';
  const [user] = await db
    .insert(users)
    .values({
      name: input.name.trim(),
      email,
      passwordHash: await hashPassword(input.password),
      role,
      participantCode: await uniqueParticipantCode(),
      timezone: input.timezone && isValidTimezone(input.timezone) ? input.timezone : 'America/Sao_Paulo',
      courseModality: input.courseModality ?? null,
      consentAt: new Date(),
      lastActiveAt: new Date(),
    })
    .returning();
  return user!;
}

let dummyHash: string | undefined;

export async function authenticateUser(emailRaw: string, password: string): Promise<User> {
  const email = emailRaw.trim().toLowerCase();
  const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  // Compara mesmo quando o usuário não existe, para não revelar e-mails cadastrados pelo tempo de resposta.
  dummyHash ??= await hashPassword('senha-ficticia-para-comparacao');
  const ok = await verifyPassword(password, user?.passwordHash ?? dummyHash);
  if (!user || !ok) throw unauthorized('E-mail ou senha incorretos.');
  const [updated] = await db.update(users).set({ lastActiveAt: new Date() }).where(eq(users.id, user.id)).returning();
  return updated ?? user;
}
