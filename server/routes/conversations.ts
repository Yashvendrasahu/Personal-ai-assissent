import { Router } from 'express';
import { z } from 'zod';
import { ConversationModel } from '../models/Conversation.ts';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import { escapeRegex, isValidObjectId } from '../middleware/security.ts';

const router = Router();

const createConversationSchema = z.object({
  title: z.string().trim().min(1).max(140).optional().default('New Conversation'),
});

const renameConversationSchema = z.object({
  title: z.string().trim().min(1, 'Conversation title cannot be empty.').max(140),
});

router.use(requireAuth);

router.get('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 25));
    const search = typeof req.query.q === 'string' ? req.query.q.trim() : '';

    const filter: Record<string, unknown> = { userId: req.userId };
    if (search) {
      const rx = new RegExp(escapeRegex(search), 'i');
      filter.$or = [{ title: rx }, { 'messages.content': rx }];
    }

    const [items, total] = await Promise.all([
      ConversationModel.find(filter)
        .select('_id title createdAt updatedAt messages')
        .sort({ updatedAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      ConversationModel.countDocuments(filter),
    ]);

    const conversations = items.map((c) => {
      const lastMsg = c.messages?.[c.messages.length - 1];
      return {
        _id: c._id,
        title: c.title,
        messageCount: c.messages?.length || 0,
        lastMessagePreview: lastMsg ? lastMsg.content.slice(0, 90) : '',
        createdAt: c.createdAt,
        updatedAt: c.updatedAt,
      };
    });

    res.json({
      conversations,
      pagination: {
        page,
        limit,
        total,
        hasMore: page * limit < total,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    const parsed = createConversationSchema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid conversation title.' });
      return;
    }

    const conversation = await ConversationModel.create({
      userId: req.userId,
      title: parsed.data.title,
      messages: [],
    });

    res.status(201).json({
      conversation: {
        _id: conversation._id,
        title: conversation.title,
        messages: [],
        messageCount: 0,
        createdAt: conversation.createdAt,
        updatedAt: conversation.updatedAt,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const id = String(req.params.id);
    if (!isValidObjectId(id)) {
      res.status(400).json({ error: 'Invalid conversation identifier.' });
      return;
    }

    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(10, Number(req.query.limit) || 50));

    const conversation = await ConversationModel.findOne({
      _id: id,
      userId: req.userId,
    }).lean();

    if (!conversation) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }

    const totalMessages = conversation.messages.length;
    const end = Math.max(0, totalMessages - (page - 1) * limit);
    const start = Math.max(0, end - limit);
    const pagedMessages = conversation.messages.slice(start, end);

    res.json({
      conversation: {
        _id: conversation._id,
        title: conversation.title,
        messages: pagedMessages,
        createdAt: conversation.createdAt,
        updatedAt: conversation.updatedAt,
      },
      pagination: {
        page,
        limit,
        totalMessages,
        hasOlder: start > 0,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const id = String(req.params.id);
    if (!isValidObjectId(id)) {
      res.status(400).json({ error: 'Invalid conversation identifier.' });
      return;
    }

    const parsed = renameConversationSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid title.' });
      return;
    }

    const conversation = await ConversationModel.findOneAndUpdate(
      { _id: id, userId: req.userId },
      { $set: { title: parsed.data.title } },
      { new: true }
    )
      .select('_id title createdAt updatedAt')
      .lean();

    if (!conversation) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }

    res.json({ conversation });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const id = String(req.params.id);
    if (!isValidObjectId(id)) {
      res.status(400).json({ error: 'Invalid conversation identifier.' });
      return;
    }

    const deleted = await ConversationModel.findOneAndDelete({
      _id: id,
      userId: req.userId,
    }).lean();

    if (!deleted) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }

    res.json({ deleted: true, id });
  } catch (err) {
    next(err);
  }
});

export default router;
