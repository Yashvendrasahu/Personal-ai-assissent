import { Router } from 'express';
import { z } from 'zod';
import { ConversationModel } from '../models/Conversation.ts';
import { MemoryModel } from '../models/Memory.ts';
import { DocumentModel } from '../models/Document.ts';
import { UserModel } from '../models/User.ts';
import { PendingActionModel } from '../models/PendingAction.ts';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import { chatLimiter, isValidObjectId } from '../middleware/security.ts';
import { runJarvisAgent } from '../agents/jarvisAgent.ts';
import { isGeminiConfigured, mapGeminiError } from '../services/geminiService.ts';
import {
  createGmailDraft,
  createGoogleCalendarEvent,
  sendGmailMessage,
} from '../services/googleWorkspaceService.ts';
import { logActivity } from '../utils/activityLogger.ts';

const router = Router();

const chatRequestSchema = z.object({
  conversationId: z.string().optional(),
  message: z.string().trim().min(1, 'Message cannot be empty.').max(8000),
});

router.use(requireAuth);

router.post('/stream', chatLimiter, async (req: AuthenticatedRequest, res) => {
  const parsed = chatRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid chat request.' });
    return;
  }

  if (!isGeminiConfigured()) {
    res.status(503).json({
      code: 'AI_NOT_CONFIGURED',
      error: 'AI service is pending configuration. Set GEMINI_API_KEY in Settings > Secrets.',
    });
    return;
  }

  const userId = req.userId!;
  const googleAccessToken =
    typeof req.headers['x-google-access-token'] === 'string'
      ? req.headers['x-google-access-token'].trim()
      : undefined;

  // Set up SSE headers
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const sendEvent = (event: string, data: unknown) => {
    if (res.writableEnded) return;
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  try {
    let conversation = null;
    if (parsed.data.conversationId && isValidObjectId(parsed.data.conversationId)) {
      conversation = await ConversationModel.findOne({
        _id: parsed.data.conversationId,
        userId,
      });
    }

    if (!conversation) {
      const autoTitle =
        parsed.data.message.length > 56
          ? `${parsed.data.message.slice(0, 56).trim()}...`
          : parsed.data.message;
      conversation = await ConversationModel.create({
        userId,
        title: autoTitle,
        messages: [],
      });
    } else if (conversation.messages.length === 0 && conversation.title === 'New Conversation') {
      conversation.title =
        parsed.data.message.length > 56
          ? `${parsed.data.message.slice(0, 56).trim()}...`
          : parsed.data.message;
    }

    sendEvent('conversation', {
      conversationId: String(conversation._id),
      title: conversation.title,
    });

    const [user, memories, documents] = await Promise.all([
      UserModel.findById(userId).lean(),
      MemoryModel.find({ userId }).sort({ importance: -1, updatedAt: -1 }).limit(25).lean(),
      DocumentModel.find({ userId }).select('originalName').sort({ uploadedAt: -1 }).limit(15).lean(),
    ]);

    const historySnapshot = conversation.messages.map(
      (m: { role: 'user' | 'assistant'; content: string; createdAt: Date }) => ({
        role: m.role,
        content: m.content,
        createdAt: m.createdAt,
      })
    );

    const agentResult = await runJarvisAgent({
      userName: user?.name || req.userName || 'User',
      userMessage: parsed.data.message,
      history: historySnapshot,
      preferences: {
        theme: user?.preferences?.theme || 'dark',
        language: user?.preferences?.language || 'en',
        voiceEnabled: user?.preferences?.voiceEnabled ?? true,
        autoSpeak: user?.preferences?.autoSpeak ?? false,
        voiceRate: user?.preferences?.voiceRate ?? 1.0,
        assistantPersona: user?.preferences?.assistantPersona || 'balanced',
      },
      memories: memories.map((m) => ({
        memoryType: m.memoryType,
        content: m.content,
        importance: m.importance,
      })),
      documentNames: documents.map((d) => d.originalName),
      ctx: {
        userId,
        conversationId: String(conversation._id),
        googleAccessToken,
      },
      callbacks: {
        onStatus: (status) => sendEvent('status', { status }),
        onToolResult: (action) => sendEvent('tool_result', action),
        onConfirmationRequired: (pendingAction) =>
          sendEvent('confirmation_required', pendingAction),
        onToken: (text) => sendEvent('token', { text }),
      },
    });

    conversation.messages.push(
      {
        role: 'user',
        content: parsed.data.message,
        createdAt: new Date(),
      },
      {
        role: 'assistant',
        content: agentResult.replyText,
        toolActions: agentResult.toolActions,
        groundingSources: agentResult.groundingSources,
        responseTimeMs: agentResult.responseTimeMs,
        createdAt: new Date(),
      }
    );

    await conversation.save();

    await logActivity({
      userId,
      eventType: 'chat_message',
      summary: `Conversation: ${conversation.title}`,
      responseTimeMs: agentResult.responseTimeMs,
    });

    sendEvent('done', {
      conversationId: String(conversation._id),
      title: conversation.title,
      responseTimeMs: agentResult.responseTimeMs,
      toolActions: agentResult.toolActions,
      groundingSources: agentResult.groundingSources,
      pendingActions: agentResult.pendingActions,
    });
    res.end();
  } catch (err) {
    const mapped = mapGeminiError(err);
    sendEvent('error', { error: mapped.message });
    res.end();
  }
});

router.get('/pending-actions', async (req: AuthenticatedRequest, res, next) => {
  try {
    const actions = await PendingActionModel.find({
      userId: req.userId,
      status: 'pending',
    })
      .sort({ createdAt: -1 })
      .limit(20)
      .lean();

    res.json({
      actions: actions.map((a) => ({
        id: String(a._id),
        actionType: a.actionType,
        title: a.title,
        description: a.description,
        payload: a.payload,
        createdAt: a.createdAt,
      })),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/actions/:id/confirm', async (req: AuthenticatedRequest, res, next) => {
  try {
    const id = String(req.params.id);
    if (!isValidObjectId(id)) {
      res.status(400).json({ error: 'Invalid action identifier.' });
      return;
    }

    const action = await PendingActionModel.findOne({
      _id: id,
      userId: req.userId,
      status: 'pending',
    });

    if (!action) {
      res.status(404).json({ error: 'Pending action was not found or has already expired.' });
      return;
    }

    const googleAccessToken =
      typeof req.headers['x-google-access-token'] === 'string'
        ? req.headers['x-google-access-token'].trim()
        : '';

    let resultSummary = '';
    let resultData: Record<string, unknown> = {};

    try {
      if (action.actionType === 'save_memory') {
        const memory = await MemoryModel.create({
          userId: req.userId,
          content: String(action.payload.content || ''),
          memoryType: (action.payload.memoryType as 'preference' | 'fact' | 'goal' | 'study' | 'context') || 'preference',
          importance: Number(action.payload.importance) || 3,
        });
        resultSummary = `Saved to personal memory (${memory.memoryType}).`;
        resultData = { memoryId: String(memory._id) };
      } else if (action.actionType === 'create_calendar_event') {
        if (!googleAccessToken) {
          res.status(401).json({
            code: 'GOOGLE_NOT_CONNECTED',
            error: 'Please connect your Google Workspace account first to create this calendar event.',
          });
          return;
        }
        const created = await createGoogleCalendarEvent(googleAccessToken, {
          summary: String(action.payload.summary || ''),
          startIso: String(action.payload.startIso || ''),
          endIso: String(action.payload.endIso || ''),
          description: String(action.payload.description || ''),
          location: String(action.payload.location || ''),
        });
        resultSummary = `Calendar event "${created.summary}" created in Google Calendar.`;
        resultData = created;
      } else if (action.actionType === 'create_gmail_draft') {
        if (!googleAccessToken) {
          res.status(401).json({
            code: 'GOOGLE_NOT_CONNECTED',
            error: 'Please connect your Google Workspace account first to save this Gmail draft.',
          });
          return;
        }
        const draft = await createGmailDraft(googleAccessToken, {
          to: String(action.payload.to || ''),
          subject: String(action.payload.subject || ''),
          body: String(action.payload.body || ''),
        });
        resultSummary = `Draft saved to Gmail for ${draft.to}.`;
        resultData = draft;
      } else if (action.actionType === 'send_email') {
        if (!googleAccessToken) {
          res.status(401).json({
            code: 'GOOGLE_NOT_CONNECTED',
            error: 'Please connect your Google Workspace account first to send this email.',
          });
          return;
        }
        const sent = await sendGmailMessage(googleAccessToken, {
          to: String(action.payload.to || ''),
          subject: String(action.payload.subject || ''),
          body: String(action.payload.body || ''),
        });
        resultSummary = `Email sent via Gmail to ${sent.to}.`;
        resultData = sent;
      } else {
        res.status(400).json({ error: 'Unsupported action type.' });
        return;
      }

      action.status = 'executed';
      action.resultSummary = resultSummary;
      await action.save();

      await logActivity({
        userId: req.userId!,
        eventType: action.actionType === 'save_memory' ? 'memory_update' : 'workspace_action',
        toolName: action.actionType,
        summary: resultSummary,
      });

      res.json({
        ok: true,
        status: 'executed',
        summary: resultSummary,
        data: resultData,
      });
    } catch (execErr) {
      action.status = 'failed';
      action.resultSummary =
        execErr instanceof Error ? execErr.message : 'Action execution failed.';
      await action.save();
      res.status(502).json({ error: action.resultSummary });
    }
  } catch (err) {
    next(err);
  }
});

router.post('/actions/:id/cancel', async (req: AuthenticatedRequest, res, next) => {
  try {
    const id = String(req.params.id);
    if (!isValidObjectId(id)) {
      res.status(400).json({ error: 'Invalid action identifier.' });
      return;
    }

    const action = await PendingActionModel.findOneAndUpdate(
      { _id: id, userId: req.userId, status: 'pending' },
      { $set: { status: 'rejected', resultSummary: 'Cancelled by user.' } },
      { new: true }
    );

    if (!action) {
      res.status(404).json({ error: 'Pending action not found.' });
      return;
    }

    res.json({ ok: true, status: 'rejected' });
  } catch (err) {
    next(err);
  }
});

export default router;
