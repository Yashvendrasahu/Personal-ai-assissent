import { Router } from 'express';
import { z } from 'zod';
import { TaskModel } from '../models/Task.ts';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import { isValidObjectId } from '../middleware/security.ts';
import { logActivity } from '../utils/activityLogger.ts';

const router = Router();

const createTaskSchema = z.object({
  title: z.string().trim().min(1, 'Task title is required.').max(200),
  description: z.string().trim().max(2000).optional().default(''),
  category: z.enum(['personal', 'study', 'work']).optional().default('personal'),
  status: z.enum(['todo', 'in_progress', 'completed']).optional().default('todo'),
  priority: z.enum(['low', 'medium', 'high']).optional().default('medium'),
  dueDate: z.string().datetime().nullable().optional(),
});

const updateTaskSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().trim().max(2000).optional(),
  category: z.enum(['personal', 'study', 'work']).optional(),
  status: z.enum(['todo', 'in_progress', 'completed']).optional(),
  priority: z.enum(['low', 'medium', 'high']).optional(),
  dueDate: z.string().datetime().nullable().optional(),
});

router.use(requireAuth);

router.get('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const category = typeof req.query.category === 'string' ? req.query.category : undefined;
    const priority = typeof req.query.priority === 'string' ? req.query.priority : undefined;

    const filter: Record<string, unknown> = { userId: req.userId };
    if (status && ['todo', 'in_progress', 'completed'].includes(status)) filter.status = status;
    if (category && ['personal', 'study', 'work'].includes(category)) filter.category = category;
    if (priority && ['low', 'medium', 'high'].includes(priority)) filter.priority = priority;

    const tasks = await TaskModel.find(filter)
      .sort({ status: 1, dueDate: 1, updatedAt: -1 })
      .limit(100)
      .lean();

    res.json({ tasks });
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    const parsed = createTaskSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid task input.' });
      return;
    }

    const task = await TaskModel.create({
      userId: req.userId,
      title: parsed.data.title,
      description: parsed.data.description,
      category: parsed.data.category,
      status: parsed.data.status,
      priority: parsed.data.priority,
      dueDate: parsed.data.dueDate ? new Date(parsed.data.dueDate) : null,
    });

    await logActivity({
      userId: req.userId!,
      eventType: 'task_update',
      summary: `Created ${task.category} task: ${task.title}`,
    });

    res.status(201).json({ task });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const id = String(req.params.id);
    if (!isValidObjectId(id)) {
      res.status(400).json({ error: 'Invalid task identifier.' });
      return;
    }

    const parsed = updateTaskSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid task update.' });
      return;
    }

    const updateData: Record<string, unknown> = { ...parsed.data };
    if (parsed.data.dueDate !== undefined) {
      updateData.dueDate = parsed.data.dueDate ? new Date(parsed.data.dueDate) : null;
    }

    const task = await TaskModel.findOneAndUpdate(
      { _id: id, userId: req.userId },
      { $set: updateData },
      { new: true }
    ).lean();

    if (!task) {
      res.status(404).json({ error: 'Task not found.' });
      return;
    }

    await logActivity({
      userId: req.userId!,
      eventType: 'task_update',
      summary: `Updated task "${task.title}" (${task.status.replace('_', ' ')})`,
    });

    res.json({ task });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const id = String(req.params.id);
    if (!isValidObjectId(id)) {
      res.status(400).json({ error: 'Invalid task identifier.' });
      return;
    }

    const task = await TaskModel.findOneAndDelete({ _id: id, userId: req.userId }).lean();
    if (!task) {
      res.status(404).json({ error: 'Task not found.' });
      return;
    }

    await logActivity({
      userId: req.userId!,
      eventType: 'task_update',
      summary: `Deleted task: ${task.title}`,
    });

    res.json({ deleted: true, id });
  } catch (err) {
    next(err);
  }
});

export default router;
