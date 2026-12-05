import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import {
  createGmailDraft,
  createGoogleCalendarEvent,
  listGoogleCalendarEvents,
  listGoogleDriveFiles,
  readGoogleDriveFileContent,
  sendGmailMessage,
} from '../services/googleWorkspaceService.ts';
import {
  ASSISTANT_MODEL,
  getGeminiClient,
  isGeminiConfigured,
} from '../services/geminiService.ts';
import { logActivity } from '../utils/activityLogger.ts';

const router = Router();

const calendarEventSchema = z.object({
  summary: z.string().trim().min(1, 'Event title is required.').max(200),
  description: z.string().trim().max(2000).optional(),
  location: z.string().trim().max(300).optional(),
  startIso: z.string().datetime('Valid start date/time is required.'),
  endIso: z.string().datetime('Valid end date/time is required.'),
});

const emailSchema = z.object({
  to: z.string().trim().email('Valid recipient email is required.'),
  subject: z.string().trim().min(1, 'Subject is required.').max(240),
  body: z.string().trim().min(1, 'Message body is required.').max(12000),
});

const driveSummarizeSchema = z.object({
  fileId: z.string().trim().min(8).max(120),
});

router.use(requireAuth);

function extractGoogleToken(req: AuthenticatedRequest): string | null {
  const token = req.headers['x-google-access-token'];
  if (typeof token === 'string' && token.trim().length > 10) {
    return token.trim();
  }
  return null;
}

router.get('/calendar/events', async (req: AuthenticatedRequest, res) => {
  const token = extractGoogleToken(req);
  if (!token) {
    res.status(401).json({
      code: 'GOOGLE_NOT_CONNECTED',
      error: 'Connect your Google account to view Google Calendar events.',
    });
    return;
  }

  try {
    const events = await listGoogleCalendarEvents(token, 12);
    res.json({ events });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Unable to load Google Calendar events.',
    });
  }
});

router.post('/calendar/events', async (req: AuthenticatedRequest, res) => {
  const token = extractGoogleToken(req);
  if (!token) {
    res.status(401).json({
      code: 'GOOGLE_NOT_CONNECTED',
      error: 'Connect your Google account to create calendar events.',
    });
    return;
  }

  const parsed = calendarEventSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid event details.' });
    return;
  }

  try {
    const event = await createGoogleCalendarEvent(token, parsed.data);
    await logActivity({
      userId: req.userId!,
      eventType: 'workspace_action',
      toolName: 'create_calendar_event',
      summary: `Created Google Calendar event: ${event.summary}`,
    });
    res.status(201).json({ event });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Unable to create Google Calendar event.',
    });
  }
});

router.post('/gmail/draft', async (req: AuthenticatedRequest, res) => {
  const token = extractGoogleToken(req);
  if (!token) {
    res.status(401).json({
      code: 'GOOGLE_NOT_CONNECTED',
      error: 'Connect your Google account to save Gmail drafts.',
    });
    return;
  }

  const parsed = emailSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid email draft.' });
    return;
  }

  try {
    const draft = await createGmailDraft(token, parsed.data);
    await logActivity({
      userId: req.userId!,
      eventType: 'workspace_action',
      toolName: 'create_gmail_draft',
      summary: `Saved Gmail draft for ${draft.to}`,
    });
    res.status(201).json({ draft });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Unable to save Gmail draft.',
    });
  }
});

router.post('/gmail/send', async (req: AuthenticatedRequest, res) => {
  const token = extractGoogleToken(req);
  if (!token) {
    res.status(401).json({
      code: 'GOOGLE_NOT_CONNECTED',
      error: 'Connect your Google account to send emails via Gmail.',
    });
    return;
  }

  const parsed = emailSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid email details.' });
    return;
  }

  try {
    const sent = await sendGmailMessage(token, parsed.data);
    await logActivity({
      userId: req.userId!,
      eventType: 'workspace_action',
      toolName: 'send_email',
      summary: `Sent Gmail message to ${sent.to}`,
    });
    res.status(201).json({ sent });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Unable to send email via Gmail.',
    });
  }
});

router.get('/drive/files', async (req: AuthenticatedRequest, res) => {
  const token = extractGoogleToken(req);
  if (!token) {
    res.status(401).json({
      code: 'GOOGLE_NOT_CONNECTED',
      error: 'Connect your Google account to browse authorized Google Drive files.',
    });
    return;
  }

  try {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const files = await listGoogleDriveFiles(token, q, 20);
    res.json({ files });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Unable to load Google Drive files.',
    });
  }
});

router.post('/drive/summarize', async (req: AuthenticatedRequest, res) => {
  const token = extractGoogleToken(req);
  if (!token) {
    res.status(401).json({
      code: 'GOOGLE_NOT_CONNECTED',
      error: 'Connect your Google account to summarize Google Drive files.',
    });
    return;
  }

  const parsed = driveSummarizeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid Drive file identifier.' });
    return;
  }

  try {
    const file = await readGoogleDriveFileContent(token, parsed.data.fileId);

    let summary = file.content.slice(0, 600);
    if (isGeminiConfigured() && file.content.trim()) {
      const ai = getGeminiClient();
      const response = await ai.models.generateContent({
        model: ASSISTANT_MODEL,
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: `Summarize the following Google Drive file ("${file.name}") into key takeaways and action items:\n\n${file.content}`,
              },
            ],
          },
        ],
      });
      if (response.text) {
        summary = response.text.trim();
      }
    }

    await logActivity({
      userId: req.userId!,
      eventType: 'workspace_action',
      toolName: 'read_google_drive_file',
      summary: `Summarized Google Drive file: ${file.name}`,
    });

    res.json({
      file: {
        id: file.id,
        name: file.name,
        mimeType: file.mimeType,
        webViewLink: file.webViewLink,
      },
      summary,
    });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Unable to summarize Google Drive file.',
    });
  }
});

export default router;
