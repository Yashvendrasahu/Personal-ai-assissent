import { Router } from 'express';
import { z } from 'zod';
import { MemoryModel } from '../models/Memory.ts';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import { escapeRegex, isValidObjectId } from '../middleware/security.ts';
import { logActivity } from '../utils/activityLogger.ts';

const router = Router();

const createMemorySchema = z.object({
  memoryType: z.enum(['preference', 'fact', 'goal', 'study', 'context']).default('preference'),
  content: z.string().trim().min(2, 'Memory content is too short.').max(600),
  importance: z.number().int().min(1).max(5).default(3),
});

const updateMemorySchema = z.object({
  memoryType: z.enum(['preference', 'fact', 'goal', 'study', 'context']).optional(),
  content: z.string().trim().min(2).max(600).optional(),
  importance: z.number().int().min(1).max(5).optional(),
});

router.use(requireAuth);

router.get('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    const type = typeof req.query.type === 'string' ? req.query.type : undefined;
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';

    const filter: Record<string, unknown> = { userId: req.userId };
    if (type && ['preference', 'fact', 'goal', 'study', 'context'].includes(type)) {
      filter.memoryType = type;
    }
    if (q) {
      filter.content = { $regex: escapeRegex(q), $options: 'i' };
    }

    const memories = await MemoryModel.find(filter)
      .sort({ importance: -1, updatedAt: -1 })
      .limit(100)
      .lean();

    res.json({ memories });
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    const parsed = createMemorySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid memory input.' });
      return;
    }

    const memory = await MemoryModel.create({
      userId: req.userId,
      memoryType: parsed.data.memoryType,
      content: parsed.data.content,
      importance: parsed.data.importance,
    });

    await logActivity({
      userId: req.userId!,
      eventType: 'memory_update',
      summary: `Saved ${memory.memoryType} memory`,
    });

    res.status(201).json({ memory });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const id = String(req.params.id);
    if (!isValidObjectId(id)) {
      res.status(400).json({ error: 'Invalid memory identifier.' });
      return;
    }

    const parsed = updateMemorySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid memory update.' });
      return;
    }

    const memory = await MemoryModel.findOneAndUpdate(
      { _id: id, userId: req.userId },
      { $set: parsed.data },
      { new: true }
    ).lean();

    if (!memory) {
      res.status(404).json({ error: 'Memory not found.' });
      return;
    }

    await logActivity({
      userId: req.userId!,
      eventType: 'memory_update',
      summary: `Updated ${memory.memoryType} memory`,
    });

    res.json({ memory });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const id = String(req.params.id);
    if (!isValidObjectId(id)) {
      res.status(400).json({ error: 'Invalid memory identifier.' });
      return;
    }

    const memory = await MemoryModel.findOneAndDelete({ _id: id, userId: req.userId }).lean();
    if (!memory) {
      res.status(404).json({ error: 'Memory not found.' });
      return;
    }

    await logActivity({
      userId: req.userId!,
      eventType: 'memory_update',
      summary: 'Deleted a saved memory',
    });

    res.json({ deleted: true, id });
  } catch (err) {
    next(err);
  }
});

export default router;
