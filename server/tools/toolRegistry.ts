import { Type, type FunctionDeclaration } from '@google/genai';
import { evaluate as mathEvaluate } from 'mathjs';
import { TaskModel } from '../models/Task.ts';
import { ReminderModel } from '../models/Reminder.ts';
import { MemoryModel } from '../models/Memory.ts';
import { DocumentModel } from '../models/Document.ts';
import { PendingActionModel } from '../models/PendingAction.ts';
import {
  listGoogleCalendarEvents,
  listGoogleDriveFiles,
  readGoogleDriveFileContent,
} from '../services/googleWorkspaceService.ts';
import { escapeRegex, isValidObjectId } from '../middleware/security.ts';
import { logActivity } from '../utils/activityLogger.ts';

export interface ToolExecutionContext {
  userId: string;
  conversationId: string;
  googleAccessToken?: string;
}

export interface ToolExecutionOutcome {
  ok: boolean;
  label: string;
  summary: string;
  requiresConfirmation?: boolean;
  pendingAction?: {
    id: string;
    actionType: string;
    title: string;
    description: string;
    payload: Record<string, unknown>;
  };
  data?: Record<string, unknown>;
  error?: string;
}

export const TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: 'calculate_expression',
    description:
      'Safely evaluate mathematical expressions, unit conversions, percentages, algebra, or scientific calculations.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        expression: {
          type: Type.STRING,
          description: 'Math expression to evaluate, e.g., "(1450 * 0.18) + 1450" or "5 km to miles".',
        },
      },
      required: ['expression'],
    },
  },
  {
    name: 'create_reminder',
    description: 'Create and save a scheduled reminder for the user in the database.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: 'Short reminder title.' },
        scheduledAtIso: {
          type: Type.STRING,
          description: 'ISO 8601 date-time string for when the reminder should trigger.',
        },
        notes: { type: Type.STRING, description: 'Optional extra notes.' },
      },
      required: ['title', 'scheduledAtIso'],
    },
  },
  {
    name: 'list_reminders',
    description: 'List the user’s reminders (pending or all).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        status: {
          type: Type.STRING,
          description: 'Optional filter: "pending", "completed", or "all". Defaults to "pending".',
        },
      },
    },
  },
  {
    name: 'complete_reminder',
    description: 'Mark an existing reminder as completed by its ID or matching title.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        reminderId: { type: Type.STRING, description: 'Reminder ID if known.' },
        titleQuery: { type: Type.STRING, description: 'Reminder title snippet if ID is unknown.' },
      },
    },
  },
  {
    name: 'create_task',
    description: 'Create a personal, study, or work task in the user’s task list.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: 'Task title.' },
        description: { type: Type.STRING, description: 'Detailed notes or study topics.' },
        category: {
          type: Type.STRING,
          description: 'Category: "personal", "study", or "work". Defaults to "study" for study tasks.',
        },
        priority: {
          type: Type.STRING,
          description: 'Priority: "low", "medium", or "high". Defaults to "medium".',
        },
        dueDateIso: {
          type: Type.STRING,
          description: 'Optional ISO 8601 due date string.',
        },
      },
      required: ['title'],
    },
  },
  {
    name: 'list_tasks',
    description: 'Retrieve the user’s personal, study, or work tasks.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        status: { type: Type.STRING, description: 'Optional: "todo", "in_progress", "completed", or "all".' },
        category: { type: Type.STRING, description: 'Optional: "personal", "study", "work", or "all".' },
      },
    },
  },
  {
    name: 'update_task_status',
    description: 'Update the status of an existing task (todo, in_progress, completed).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        taskId: { type: Type.STRING, description: 'Task ID if known.' },
        titleQuery: { type: Type.STRING, description: 'Task title snippet if ID is unknown.' },
        status: { type: Type.STRING, description: 'New status: "todo", "in_progress", or "completed".' },
      },
      required: ['status'],
    },
  },
  {
    name: 'retrieve_memories',
    description: 'Search and retrieve the user’s saved personal preferences, goals, and facts.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING, description: 'Optional search keyword.' },
        memoryType: {
          type: Type.STRING,
          description: 'Optional type: "preference", "fact", "goal", "study", or "context".',
        },
      },
    },
  },
  {
    name: 'propose_save_memory',
    description:
      'Propose saving a helpful user preference, goal, or fact into personal memory. Always requires user confirmation before storing.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        content: { type: Type.STRING, description: 'Concise memory statement to store.' },
        memoryType: {
          type: Type.STRING,
          description: 'Type: "preference", "fact", "goal", "study", or "context".',
        },
        importance: {
          type: Type.INTEGER,
          description: 'Importance rating from 1 (low) to 5 (critical).',
        },
      },
      required: ['content', 'memoryType'],
    },
  },
  {
    name: 'search_uploaded_documents',
    description:
      'Search and retrieve text excerpts from the user’s uploaded PDF, DOCX, and TXT documents to summarize or answer questions with source references.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: 'Keywords, filename, or topic to search across uploaded documents.',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'list_calendar_events',
    description:
      'Read upcoming events from the user’s connected Google Calendar. Only works when the user has connected Google Workspace.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        maxResults: { type: Type.INTEGER, description: 'Number of upcoming events to fetch (1-20).' },
      },
    },
  },
  {
    name: 'create_calendar_event',
    description:
      'Prepare a new Google Calendar event for the user to review and confirm before creating it in Google Calendar.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        summary: { type: Type.STRING, description: 'Event title.' },
        startIso: { type: Type.STRING, description: 'ISO 8601 start date-time with timezone.' },
        endIso: { type: Type.STRING, description: 'ISO 8601 end date-time with timezone.' },
        description: { type: Type.STRING, description: 'Optional event notes.' },
        location: { type: Type.STRING, description: 'Optional meeting location or link.' },
      },
      required: ['summary', 'startIso', 'endIso'],
    },
  },
  {
    name: 'draft_or_send_email',
    description:
      'Prepare a professional email draft in Gmail or prepare an email for sending. Always requires explicit user confirmation before executing.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        mode: {
          type: Type.STRING,
          description: 'Either "draft" (save to Gmail Drafts) or "send" (send email immediately after user confirmation).',
        },
        to: { type: Type.STRING, description: 'Recipient email address.' },
        subject: { type: Type.STRING, description: 'Email subject line.' },
        body: { type: Type.STRING, description: 'Full professional email body text.' },
      },
      required: ['mode', 'to', 'subject', 'body'],
    },
  },
  {
    name: 'search_google_drive_files',
    description:
      'List or search files in the user’s authorized Google Drive. Only works if Google Workspace is connected.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING, description: 'Optional filename search query.' },
        limit: { type: Type.INTEGER, description: 'Maximum files to return (1-20).' },
      },
    },
  },
  {
    name: 'read_google_drive_file',
    description:
      'Read text content of a specific authorized Google Drive file (Google Docs, Sheets, or text files) by its fileId to summarize or answer questions.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        fileId: { type: Type.STRING, description: 'Google Drive file ID.' },
      },
      required: ['fileId'],
    },
  },
];

export async function executeRegisteredTool(
  toolName: string,
  args: Record<string, unknown>,
  ctx: ToolExecutionContext
): Promise<ToolExecutionOutcome> {
  try {
    switch (toolName) {
      case 'calculate_expression': {
        const expr = String(args.expression || '').trim();
        if (!expr || expr.length > 240) {
          return {
            ok: false,
            label: 'Calculator',
            summary: 'Invalid calculation expression.',
            error: 'Expression must be between 1 and 240 characters.',
          };
        }
        const result = mathEvaluate(expr);
        const formatted = typeof result === 'object' ? String(result) : String(result);
        await logActivity({
          userId: ctx.userId,
          eventType: 'tool_execution',
          toolName,
          summary: `Calculated ${expr} = ${formatted}`,
        });
        return {
          ok: true,
          label: 'Calculator',
          summary: `${expr} = ${formatted}`,
          data: { expression: expr, result: formatted },
        };
      }

      case 'create_reminder': {
        const title = String(args.title || '').trim();
        const scheduledAtIso = String(args.scheduledAtIso || '').trim();
        const notes = String(args.notes || '').trim();
        const parsedDate = new Date(scheduledAtIso);

        if (!title || Number.isNaN(parsedDate.getTime())) {
          return {
            ok: false,
            label: 'Reminder',
            summary: 'Invalid reminder title or date.',
            error: 'Provide a valid title and ISO date-time.',
          };
        }

        const reminder = await ReminderModel.create({
          userId: ctx.userId,
          title: title.slice(0, 200),
          notes: notes.slice(0, 1000),
          scheduledAt: parsedDate,
        });

        await logActivity({
          userId: ctx.userId,
          eventType: 'reminder_update',
          toolName,
          summary: `Created reminder: ${reminder.title}`,
        });

        return {
          ok: true,
          label: 'Reminder Created',
          summary: `Scheduled "${reminder.title}" for ${parsedDate.toLocaleString()}`,
          data: {
            id: String(reminder._id),
            title: reminder.title,
            scheduledAt: reminder.scheduledAt.toISOString(),
          },
        };
      }

      case 'list_reminders': {
        const status = String(args.status || 'pending');
        const filter: Record<string, unknown> = { userId: ctx.userId };
        if (status !== 'all' && ['pending', 'completed', 'dismissed'].includes(status)) {
          filter.status = status;
        }
        const reminders = await ReminderModel.find(filter)
          .sort({ scheduledAt: 1 })
          .limit(20)
          .lean();

        return {
          ok: true,
          label: 'Reminders',
          summary: `Found ${reminders.length} reminder(s).`,
          data: {
            reminders: reminders.map((r) => ({
              id: String(r._id),
              title: r.title,
              scheduledAt: r.scheduledAt,
              status: r.status,
              notes: r.notes,
            })),
          },
        };
      }

      case 'complete_reminder': {
        const reminderId = typeof args.reminderId === 'string' ? args.reminderId.trim() : '';
        const titleQuery = typeof args.titleQuery === 'string' ? args.titleQuery.trim() : '';

        let filter: Record<string, unknown> | null = null;
        if (reminderId && isValidObjectId(reminderId)) {
          filter = { _id: reminderId, userId: ctx.userId };
        } else if (titleQuery) {
          filter = {
            userId: ctx.userId,
            status: 'pending',
            title: { $regex: escapeRegex(titleQuery), $options: 'i' },
          };
        }

        if (!filter) {
          return {
            ok: false,
            label: 'Complete Reminder',
            summary: 'Reminder identifier missing.',
            error: 'Provide either reminderId or titleQuery.',
          };
        }

        const updated = await ReminderModel.findOneAndUpdate(
          filter,
          { $set: { status: 'completed' } },
          { new: true }
        ).lean();

        if (!updated) {
          return {
            ok: false,
            label: 'Complete Reminder',
            summary: 'Matching pending reminder was not found.',
            error: 'No matching reminder found.',
          };
        }

        await logActivity({
          userId: ctx.userId,
          eventType: 'reminder_update',
          toolName,
          summary: `Completed reminder: ${updated.title}`,
        });

        return {
          ok: true,
          label: 'Reminder Completed',
          summary: `Marked "${updated.title}" as completed.`,
          data: { id: String(updated._id), title: updated.title, status: updated.status },
        };
      }

      case 'create_task': {
        const title = String(args.title || '').trim();
        if (!title) {
          return {
            ok: false,
            label: 'Create Task',
            summary: 'Task title is required.',
            error: 'Task title cannot be empty.',
          };
        }

        const rawCategory = String(args.category || 'personal');
        const category = ['personal', 'study', 'work'].includes(rawCategory)
          ? (rawCategory as 'personal' | 'study' | 'work')
          : 'personal';

        const rawPriority = String(args.priority || 'medium');
        const priority = ['low', 'medium', 'high'].includes(rawPriority)
          ? (rawPriority as 'low' | 'medium' | 'high')
          : 'medium';

        let dueDate: Date | null = null;
        if (typeof args.dueDateIso === 'string' && args.dueDateIso.trim()) {
          const d = new Date(args.dueDateIso);
          if (!Number.isNaN(d.getTime())) dueDate = d;
        }

        const task = await TaskModel.create({
          userId: ctx.userId,
          title: title.slice(0, 200),
          description: String(args.description || '').slice(0, 2000),
          category,
          priority,
          dueDate,
        });

        await logActivity({
          userId: ctx.userId,
          eventType: 'task_update',
          toolName,
          summary: `Created ${category} task: ${task.title}`,
        });

        return {
          ok: true,
          label: 'Task Created',
          summary: `Added ${category} task "${task.title}" (${priority} priority).`,
          data: {
            id: String(task._id),
            title: task.title,
            category: task.category,
            priority: task.priority,
            dueDate: task.dueDate,
          },
        };
      }

      case 'list_tasks': {
        const filter: Record<string, unknown> = { userId: ctx.userId };
        const status = String(args.status || 'all');
        const category = String(args.category || 'all');

        if (status !== 'all' && ['todo', 'in_progress', 'completed'].includes(status)) {
          filter.status = status;
        }
        if (category !== 'all' && ['personal', 'study', 'work'].includes(category)) {
          filter.category = category;
        }

        const tasks = await TaskModel.find(filter)
          .sort({ status: 1, dueDate: 1, updatedAt: -1 })
          .limit(25)
          .lean();

        return {
          ok: true,
          label: 'Tasks Retrieved',
          summary: `Found ${tasks.length} task(s).`,
          data: {
            tasks: tasks.map((t) => ({
              id: String(t._id),
              title: t.title,
              category: t.category,
              status: t.status,
              priority: t.priority,
              dueDate: t.dueDate,
            })),
          },
        };
      }

      case 'update_task_status': {
        const status = String(args.status || '');
        if (!['todo', 'in_progress', 'completed'].includes(status)) {
          return {
            ok: false,
            label: 'Update Task',
            summary: 'Invalid task status.',
            error: 'Status must be todo, in_progress, or completed.',
          };
        }

        const taskId = typeof args.taskId === 'string' ? args.taskId.trim() : '';
        const titleQuery = typeof args.titleQuery === 'string' ? args.titleQuery.trim() : '';
        let filter: Record<string, unknown> | null = null;

        if (taskId && isValidObjectId(taskId)) {
          filter = { _id: taskId, userId: ctx.userId };
        } else if (titleQuery) {
          filter = {
            userId: ctx.userId,
            title: { $regex: escapeRegex(titleQuery), $options: 'i' },
          };
        }

        if (!filter) {
          return {
            ok: false,
            label: 'Update Task',
            summary: 'Task identifier missing.',
            error: 'Provide taskId or titleQuery.',
          };
        }

        const updated = await TaskModel.findOneAndUpdate(
          filter,
          { $set: { status } },
          { new: true }
        ).lean();

        if (!updated) {
          return {
            ok: false,
            label: 'Update Task',
            summary: 'No matching task found.',
            error: 'Task not found.',
          };
        }

        await logActivity({
          userId: ctx.userId,
          eventType: 'task_update',
          toolName,
          summary: `Updated task "${updated.title}" to ${status}`,
        });

        return {
          ok: true,
          label: 'Task Updated',
          summary: `Updated "${updated.title}" to ${status.replace('_', ' ')}.`,
          data: { id: String(updated._id), title: updated.title, status: updated.status },
        };
      }

      case 'retrieve_memories': {
        const filter: Record<string, unknown> = { userId: ctx.userId };
        const q = typeof args.query === 'string' ? args.query.trim() : '';
        const memoryType = typeof args.memoryType === 'string' ? args.memoryType.trim() : '';

        if (memoryType && ['preference', 'fact', 'goal', 'study', 'context'].includes(memoryType)) {
          filter.memoryType = memoryType;
        }
        if (q) {
          filter.content = { $regex: escapeRegex(q), $options: 'i' };
        }

        const memories = await MemoryModel.find(filter)
          .sort({ importance: -1, updatedAt: -1 })
          .limit(20)
          .lean();

        return {
          ok: true,
          label: 'Personal Memory',
          summary: `Retrieved ${memories.length} saved memory item(s).`,
          data: {
            memories: memories.map((m) => ({
              id: String(m._id),
              memoryType: m.memoryType,
              content: m.content,
              importance: m.importance,
            })),
          },
        };
      }

      case 'propose_save_memory': {
        const content = String(args.content || '').trim();
        const rawType = String(args.memoryType || 'preference');
        const memoryType = ['preference', 'fact', 'goal', 'study', 'context'].includes(rawType)
          ? rawType
          : 'preference';
        const importance = Math.min(5, Math.max(1, Number(args.importance) || 3));

        if (!content) {
          return {
            ok: false,
            label: 'Save Memory',
            summary: 'Memory content was empty.',
            error: 'Content is required.',
          };
        }

        const pending = await PendingActionModel.create({
          userId: ctx.userId,
          conversationId: ctx.conversationId,
          actionType: 'save_memory',
          title: 'Save to Personal Memory',
          description: `Store this ${memoryType} memory: "${content.slice(0, 200)}"`,
          payload: { content: content.slice(0, 600), memoryType, importance },
        });

        await logActivity({
          userId: ctx.userId,
          eventType: 'memory_update',
          toolName,
          status: 'pending_confirmation',
          summary: 'Requested confirmation to save a new personal memory',
        });

        return {
          ok: true,
          requiresConfirmation: true,
          label: 'Memory Approval Required',
          summary: 'Awaiting your confirmation before saving this information to personal memory.',
          pendingAction: {
            id: String(pending._id),
            actionType: pending.actionType,
            title: pending.title,
            description: pending.description,
            payload: pending.payload,
          },
          data: {
            status: 'pending_user_confirmation',
            message:
              'Do NOT claim the memory is already saved. Inform the user to click Approve on the confirmation card to save it.',
          },
        };
      }

      case 'search_uploaded_documents': {
        const query = String(args.query || '').trim();
        const docs = await DocumentModel.find({ userId: ctx.userId })
          .sort({ uploadedAt: -1 })
          .limit(20)
          .lean();

        if (docs.length === 0) {
          return {
            ok: true,
            label: 'Document Intelligence',
            summary: 'No uploaded documents found yet.',
            data: { documents: [], message: 'The user has not uploaded any PDF, DOCX, or TXT files yet.' },
          };
        }

        const keywords = query
          .toLowerCase()
          .split(/\s+/)
          .filter((w) => w.length > 2);

        const matches = docs
          .map((doc) => {
            const haystack = `${doc.originalName}\n${doc.summary}\n${doc.extractedText}`.toLowerCase();
            let score = 0;
            for (const kw of keywords) {
              if (haystack.includes(kw)) score += 2;
              if (doc.originalName.toLowerCase().includes(kw)) score += 3;
            }
            // Extract relevant snippet
            let excerpt = doc.extractedText.slice(0, 3500);
            if (keywords.length > 0) {
              const firstHit = keywords
                .map((kw) => doc.extractedText.toLowerCase().indexOf(kw))
                .find((idx) => idx >= 0);
              if (firstHit !== undefined && firstHit > 250) {
                excerpt = '...' + doc.extractedText.slice(Math.max(0, firstHit - 250), firstHit + 3250);
              }
            }
            return {
              id: String(doc._id),
              originalName: doc.originalName,
              fileType: doc.fileType,
              wordCount: doc.wordCount,
              summary: doc.summary,
              excerpt,
              score,
            };
          })
          .sort((a, b) => b.score - a.score)
          .slice(0, 4);

        await logActivity({
          userId: ctx.userId,
          eventType: 'tool_execution',
          toolName,
          summary: `Searched ${docs.length} uploaded document(s) for "${query.slice(0, 60)}"`,
        });

        return {
          ok: true,
          label: 'Document Search',
          summary: `Scanned ${docs.length} document(s); returning ${matches.length} relevant source(s).`,
          data: { documents: matches },
        };
      }

      case 'list_calendar_events': {
        if (!ctx.googleAccessToken) {
          return {
            ok: false,
            label: 'Google Calendar',
            summary: 'Google Workspace is not connected.',
            error:
              'Google Calendar is not connected yet. Ask the user to click "Connect Google Workspace" in Integrations or Settings first.',
          };
        }
        const maxResults = Math.min(20, Math.max(1, Number(args.maxResults) || 8));
        const events = await listGoogleCalendarEvents(ctx.googleAccessToken, maxResults);

        await logActivity({
          userId: ctx.userId,
          eventType: 'workspace_action',
          toolName,
          summary: `Fetched ${events.length} upcoming Google Calendar event(s)`,
        });

        return {
          ok: true,
          label: 'Google Calendar',
          summary: `Loaded ${events.length} upcoming calendar event(s).`,
          data: { events },
        };
      }

      case 'create_calendar_event': {
        if (!ctx.googleAccessToken) {
          return {
            ok: false,
            label: 'Google Calendar',
            summary: 'Google Workspace is not connected.',
            error:
              'Google Calendar is not connected yet. Ask the user to connect Google Workspace first before creating calendar events.',
          };
        }

        const summary = String(args.summary || '').trim();
        const startIso = String(args.startIso || '').trim();
        const endIso = String(args.endIso || '').trim();
        if (!summary || Number.isNaN(Date.parse(startIso)) || Number.isNaN(Date.parse(endIso))) {
          return {
            ok: false,
            label: 'Google Calendar',
            summary: 'Invalid event title or time range.',
            error: 'Provide valid summary, startIso, and endIso timestamps.',
          };
        }

        const pending = await PendingActionModel.create({
          userId: ctx.userId,
          conversationId: ctx.conversationId,
          actionType: 'create_calendar_event',
          title: `Create Calendar Event: ${summary.slice(0, 100)}`,
          description: `Schedule "${summary}" from ${new Date(startIso).toLocaleString()} to ${new Date(endIso).toLocaleString()} in your primary Google Calendar.`,
          payload: {
            summary,
            startIso,
            endIso,
            description: String(args.description || ''),
            location: String(args.location || ''),
          },
        });

        await logActivity({
          userId: ctx.userId,
          eventType: 'workspace_action',
          toolName,
          status: 'pending_confirmation',
          summary: `Prepared calendar event "${summary}" for confirmation`,
        });

        return {
          ok: true,
          requiresConfirmation: true,
          label: 'Calendar Confirmation Required',
          summary: `Prepared event "${summary}". Waiting for your confirmation before adding it to Google Calendar.`,
          pendingAction: {
            id: String(pending._id),
            actionType: pending.actionType,
            title: pending.title,
            description: pending.description,
            payload: pending.payload,
          },
          data: {
            status: 'pending_user_confirmation',
            message:
              'Do NOT tell the user the calendar event is already created. Explain the event details and ask them to click Approve on the confirmation card.',
          },
        };
      }

      case 'draft_or_send_email': {
        if (!ctx.googleAccessToken) {
          return {
            ok: false,
            label: 'Gmail',
            summary: 'Google Workspace is not connected.',
            error:
              'Gmail is not connected yet. Provide the drafted email text in your response, and let the user know they can connect Google Workspace to save it directly as a Gmail draft or send it.',
          };
        }

        const mode = args.mode === 'send' ? 'send' : 'draft';
        const to = String(args.to || '').trim();
        const subject = String(args.subject || '').trim();
        const body = String(args.body || '').trim();

        if (!to || !subject || !body) {
          return {
            ok: false,
            label: 'Gmail',
            summary: 'Missing email recipient, subject, or body.',
            error: 'Recipient email, subject, and body are required.',
          };
        }

        const actionType = mode === 'send' ? 'send_email' : 'create_gmail_draft';
        const pending = await PendingActionModel.create({
          userId: ctx.userId,
          conversationId: ctx.conversationId,
          actionType,
          title: mode === 'send' ? `Send Email to ${to}` : `Save Gmail Draft for ${to}`,
          description: `Subject: ${subject}`,
          payload: { to, subject, body, mode },
        });

        await logActivity({
          userId: ctx.userId,
          eventType: 'workspace_action',
          toolName,
          status: 'pending_confirmation',
          summary:
            mode === 'send'
              ? `Prepared email to ${to} for confirmation`
              : `Prepared Gmail draft for ${to} for confirmation`,
        });

        return {
          ok: true,
          requiresConfirmation: true,
          label: mode === 'send' ? 'Email Send Confirmation' : 'Gmail Draft Confirmation',
          summary:
            mode === 'send'
              ? `Email to ${to} is ready for your approval before sending.`
              : `Draft to ${to} is ready for your approval before saving to Gmail.`,
          pendingAction: {
            id: String(pending._id),
            actionType: pending.actionType,
            title: pending.title,
            description: pending.description,
            payload: pending.payload,
          },
          data: {
            status: 'pending_user_confirmation',
            message:
              'Do NOT claim the email was sent or saved yet. Show the proposed email content and ask the user to confirm via the action card.',
          },
        };
      }

      case 'search_google_drive_files': {
        if (!ctx.googleAccessToken) {
          return {
            ok: false,
            label: 'Google Drive',
            summary: 'Google Workspace is not connected.',
            error:
              'Google Drive is not connected yet. Ask the user to click "Connect Google Workspace" to authorize Drive access.',
          };
        }

        const query = typeof args.query === 'string' ? args.query : '';
        const limit = Math.min(20, Math.max(1, Number(args.limit) || 10));
        const files = await listGoogleDriveFiles(ctx.googleAccessToken, query, limit);

        await logActivity({
          userId: ctx.userId,
          eventType: 'workspace_action',
          toolName,
          summary: `Listed ${files.length} file(s) from Google Drive`,
        });

        return {
          ok: true,
          label: 'Google Drive',
          summary: `Found ${files.length} file(s) in Google Drive.`,
          data: { files },
        };
      }

      case 'read_google_drive_file': {
        if (!ctx.googleAccessToken) {
          return {
            ok: false,
            label: 'Google Drive',
            summary: 'Google Workspace is not connected.',
            error: 'Google Drive is not connected yet.',
          };
        }

        const fileId = String(args.fileId || '').trim();
        const fileData = await readGoogleDriveFileContent(ctx.googleAccessToken, fileId);

        await logActivity({
          userId: ctx.userId,
          eventType: 'workspace_action',
          toolName,
          summary: `Read Google Drive file: ${fileData.name}`,
        });

        return {
          ok: true,
          label: 'Google Drive File',
          summary: `Read "${fileData.name}" from Google Drive.`,
          data: fileData,
        };
      }

      default:
        return {
          ok: false,
          label: 'Tool Registry',
          summary: `Unknown tool requested.`,
          error: `Tool "${toolName}" is not registered.`,
        };
    }
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'Tool execution failed.';
    await logActivity({
      userId: ctx.userId,
      eventType: 'tool_execution',
      toolName,
      status: 'error',
      summary: `Tool error: ${errMsg.slice(0, 200)}`,
    });
    return {
      ok: false,
      label: toolName.replace(/_/g, ' '),
      summary: errMsg,
      error: errMsg,
    };
  }
}
