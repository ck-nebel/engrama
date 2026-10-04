import pino from 'pino';
import { env } from '../config/env.js';

export const logger = pino({
  level: env.logLevel,
  base: { app: 'engrama-api' },
  redact: ['req.headers.authorization', 'req.headers.cookie', '*.password', '*.passwordHash', '*.apiKey'],
});
