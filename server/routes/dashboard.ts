import { Router } from 'express';
import mongoose from 'mongoose';
import { TaskModel } from '../models/Task.ts';
import { ReminderModel } from '../models/Reminder.ts';
import { ConversationModel } from '../models/Conversation.ts';
import { MemoryModel } from '../models/Memory.ts';
import { DocumentModel } from '../models/Document.ts';
import { ActivityLogModel } from '../models/ActivityLog.ts';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';

const router = Router();

router.use(requireAuth);

router.get('/overview', async (req: AuthenticatedRequest, res, next) => {
  try {
    const userId = req.userId!;
    const endOfToday = new Date();
    endOfToday.setHours(23, 59, 59, 999);

    const [
      todaysTasks,
      openTaskCount,
      completedTaskCount,
      upcomingReminders,
      recentConversations,
      totalConversations,
      memoriesCount,
      recentMemories,
      documentsCount,
      recentDocuments,
      activityHistory,
      activityStats,
    ] = await Promise.all([
      TaskModel.find({
        userId,
        status: { $ne: 'completed' },
        $or: [{ dueDate: { $lte: endOfToday } }, { dueDate: null }],
      })
        .sort({ priority: 1, dueDate: 1, updatedAt: -1 })
        .limit(8)
        .lean(),
      TaskModel.countDocuments({ userId, status: { $ne: 'completed' } }),
      TaskModel.countDocuments({ userId, status: 'completed' }),
      ReminderModel.find({ userId, status: 'pending' })
        .sort({ scheduledAt: 1 })
        .limit(8)
        .lean(),
      ConversationModel.find({ userId })
        .select('_id title updatedAt messages')
        .sort({ updatedAt: -1 })
        .limit(6)
        .lean(),
      ConversationModel.countDocuments({ userId }),
      MemoryModel.countDocuments({ userId }),
      MemoryModel.find({ userId }).sort({ importance: -1, updatedAt: -1 }).limit(6).lean(),
      DocumentModel.countDocuments({ userId }),
      DocumentModel.find({ userId })
        .select('_id originalName fileType wordCount uploadedAt')
        .sort({ uploadedAt: -1 })
        .limit(6)
        .lean(),
      ActivityLogModel.find({ userId }).sort({ createdAt: -1 }).limit(20).lean(),
      ActivityLogModel.aggregate([
        { $match: { userId: { $eq: new mongoose.Types.ObjectId(userId) } } },
        {
          $group: {
            _id: null,
            totalEvents: { $sum: 1 },
            chatMessages: {
              $sum: { $cond: [{ $eq: ['$eventType', 'chat_message'] }, 1, 0] },
            },
            toolRuns: {
              $sum: {
                $cond: [
                  { $in: ['$eventType', ['tool_execution', 'workspace_action']] },
                  1,
                  0,
                ],
              },
            },
            avgResponseTimeMs: { $avg: '$responseTimeMs' },
          },
        },
      ]),
    ]);

    const agg = activityStats[0] || {
      totalEvents: 0,
      chatMessages: 0,
      toolRuns: 0,
      avgResponseTimeMs: 0,
    };

    res.json({
      todaysTasks,
      upcomingReminders,
      recentConversations: recentConversations.map((c) => ({
        _id: c._id,
        title: c.title,
        messageCount: c.messages?.length || 0,
        updatedAt: c.updatedAt,
      })),
      recentMemories,
      recentDocuments,
      activityHistory,
      usageStatistics: {
        totalConversations,
        totalMessagesSent: agg.chatMessages,
        toolsExecuted: agg.toolRuns,
        avgResponseTimeMs: Math.round(agg.avgResponseTimeMs || 0),
        openTasks: openTaskCount,
        completedTasks: completedTaskCount,
        savedMemories: memoriesCount,
        uploadedDocuments: documentsCount,
        totalRecordedEvents: agg.totalEvents,
      },
    });
  } catch (err) {
    next(err);
  }
});

export default router;
