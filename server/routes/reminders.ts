import { Router } from 'express';
import { z } from 'zod';
import { ReminderModel } from '../models/Reminder.ts';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import { isValidObjectId } from '../middleware/security.ts';
import { logActivity } from '../utils/activityLogger.ts';

const router = Router();

const createReminderSchema = z.object({
  title: z.string().trim().min(1, 'Reminder title is required.').max(200),
  notes: z.string().trim().max(1000).optional().default(''),
  scheduledAt: z.string().datetime('Please provide a valid date and time.'),
  notificationSettings: z
    .object({
      inApp: z.boolean().default(true),
      sound: z.boolean().default(true),
    })
    .optional(),
});

const updateReminderSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  notes: z.string().trim().max(1000).optional(),
  scheduledAt: z.string().datetime().optional(),
  status: z.enum(['pending', 'completed', 'dismissed']).optional(),
  notificationSettings: z
    .object({
      inApp: z.boolean(),
      sound: z.boolean(),
    })
    .optional(),
});

router.use(requireAuth);

router.get('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const filter: Record<string, unknown> = { userId: req.userId };
    if (status && ['pending', 'completed', 'dismissed'].includes(status)) {
      filter.status = status;
    }

    const reminders = await ReminderModel.find(filter)
      .sort({ status: 1, scheduledAt: 1 })
      .limit(100)
      .lean();

    res.json({ reminders });
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    const parsed = createReminderSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid reminder data.' });
      return;
    }

    const reminder = await ReminderModel.create({
      userId: req.userId,
      title: parsed.data.title,
      notes: parsed.data.notes,
      scheduledAt: new Date(parsed.data.scheduledAt),
      notificationSettings: parsed.data.notificationSettings || { inApp: true, sound: true },
    });

    await logActivity({
      userId: req.userId!,
      eventType: 'reminder_update',
      summary: `Scheduled reminder: ${reminder.title}`,
    });

    res.status(201).json({ reminder });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const id = String(req.params.id);
    if (!isValidObjectId(id)) {
      res.status(400).json({ error: 'Invalid reminder identifier.' });
      return;
    }

    const parsed = updateReminderSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid reminder update.' });
      return;
    }

    const updateData: Record<string, unknown> = { ...parsed.data };
    if (parsed.data.scheduledAt) {
      updateData.scheduledAt = new Date(parsed.data.scheduledAt);
    }

    const reminder = await ReminderModel.findOneAndUpdate(
      { _id: id, userId: req.userId },
      { $set: updateData },
      { new: true }
    ).lean();

    if (!reminder) {
      res.status(404).json({ error: 'Reminder not found.' });
      return;
    }

    await logActivity({
      userId: req.userId!,
      eventType: 'reminder_update',
      summary: `Updated reminder "${reminder.title}" (${reminder.status})`,
    });

    res.json({ reminder });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const id = String(req.params.id);
    if (!isValidObjectId(id)) {
      res.status(400).json({ error: 'Invalid reminder identifier.' });
      return;
    }

    const reminder = await ReminderModel.findOneAndDelete({
      _id: id,
      userId: req.userId,
    }).lean();

    if (!reminder) {
      res.status(404).json({ error: 'Reminder not found.' });
      return;
    }

    res.json({ deleted: true, id });
  } catch (err) {
    next(err);
  }
});

export default router;
