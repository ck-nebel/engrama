import { Router } from 'express';
import { z } from 'zod';
import { currentUser } from '../../middleware/auth.js';
import { parseQuery } from '../../middleware/validate.js';
import {
  getBreakdown,
  getCalendarMonth,
  getCalibration,
  getDayDetail,
  getForecast,
  getHistory,
  getIntervals,
  getOverview,
} from './stats.service.js';

const daysSchema = z.object({ days: z.coerce.number().int().min(1).max(366).default(30) });
const weeksSchema = z.object({ weeks: z.coerce.number().int().min(1).max(104).default(12) });
const monthSchema = z.object({ month: z.string().regex(/^\d{4}-\d{2}$/, 'Use o formato AAAA-MM.') });
const dateSchema = z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use o formato AAAA-MM-DD.') });

export const statsRouter = Router();

statsRouter.get('/overview', async (req, res) => {
  res.json(await getOverview(currentUser(req)));
});

statsRouter.get('/history', async (req, res) => {
  const { days } = parseQuery(daysSchema, req);
  res.json({ items: await getHistory(currentUser(req), days) });
});

statsRouter.get('/forecast', async (req, res) => {
  const { days } = parseQuery(daysSchema, req);
  res.json({ items: await getForecast(currentUser(req), days) });
});

statsRouter.get('/breakdown', async (req, res) => {
  res.json(await getBreakdown(currentUser(req)));
});

statsRouter.get('/intervals', async (req, res) => {
  const { weeks } = parseQuery(weeksSchema, req);
  res.json(await getIntervals(currentUser(req), weeks));
});

statsRouter.get('/calibration', async (req, res) => {
  res.json({ items: await getCalibration(currentUser(req)) });
});

statsRouter.get('/calendar', async (req, res) => {
  const { month } = parseQuery(monthSchema, req);
  res.json({ items: await getCalendarMonth(currentUser(req), month) });
});

statsRouter.get('/day', async (req, res) => {
  const { date } = parseQuery(dateSchema, req);
  res.json(await getDayDetail(currentUser(req), date));
});
