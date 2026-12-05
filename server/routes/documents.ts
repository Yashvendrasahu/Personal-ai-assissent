import { Router } from 'express';
import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import multer from 'multer';
import mammoth from 'mammoth';
import { extractText, getDocumentProxy } from 'unpdf';
import { z } from 'zod';
import { DocumentModel } from '../models/Document.ts';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import { isValidObjectId } from '../middleware/security.ts';
import {
  ASSISTANT_MODEL,
  getGeminiClient,
  isGeminiConfigured,
  mapGeminiError,
} from '../services/geminiService.ts';
import { logActivity } from '../utils/activityLogger.ts';

const router = Router();
const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

const askSchema = z.object({
  question: z.string().trim().min(2, 'Please enter a question.').max(2000),
});

async function ensureUploadsDir() {
  await fs.mkdir(UPLOADS_DIR, { recursive: true });
}

function detectFileType(originalName: string): 'pdf' | 'txt' | 'docx' | null {
  const ext = path.extname(originalName).toLowerCase();
  if (ext === '.pdf') return 'pdf';
  if (ext === '.txt') return 'txt';
  if (ext === '.docx') return 'docx';
  return null;
}

async function extractDocumentText(buffer: Buffer, fileType: 'pdf' | 'txt' | 'docx'): Promise<string> {
  if (fileType === 'txt') {
    return buffer.toString('utf-8').trim();
  }
  if (fileType === 'docx') {
    const result = await mammoth.extractRawText({ buffer });
    return (result.value || '').trim();
  }
  const pdf = await getDocumentProxy(new Uint8Array(buffer));
  const { text } = await extractText(pdf, { mergePages: true });
  return (Array.isArray(text) ? text.join('\n') : String(text || '')).trim();
}

router.use(requireAuth);

router.get('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    const documents = await DocumentModel.find({ userId: req.userId })
      .select('_id originalName fileType fileSize summary wordCount uploadedAt')
      .sort({ uploadedAt: -1 })
      .limit(50)
      .lean();

    res.json({ documents });
  } catch (err) {
    next(err);
  }
});

router.post('/upload', upload.single('file'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: 'Please select a PDF, DOCX, or TXT file to upload.' });
      return;
    }

    const fileType = detectFileType(file.originalname);
    if (!fileType) {
      res.status(400).json({
        error: 'Unsupported file format. Only PDF, DOCX, and TXT documents are supported.',
      });
      return;
    }

    await ensureUploadsDir();
    const storageKey = `${crypto.randomUUID()}.${fileType}`;
    const resolvedTarget = path.resolve(UPLOADS_DIR, storageKey);
    if (!resolvedTarget.startsWith(UPLOADS_DIR + path.sep)) {
      res.status(400).json({ error: 'Invalid upload storage path.' });
      return;
    }

    await fs.writeFile(resolvedTarget, file.buffer);

    let extractedText = '';
    try {
      extractedText = await extractDocumentText(file.buffer, fileType);
    } catch {
      extractedText = '';
    }

    const clippedText = extractedText.slice(0, 240000);
    const wordCount = clippedText ? clippedText.split(/\s+/).filter(Boolean).length : 0;

    let summary = 'Text extracted and indexed for search.';
    if (clippedText && isGeminiConfigured()) {
      try {
        const ai = getGeminiClient();
        const summaryRes = await ai.models.generateContent({
          model: ASSISTANT_MODEL,
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: `Provide a crisp, structured 3-5 bullet executive summary of the following uploaded document ("${file.originalname}"):\n\n${clippedText.slice(0, 24000)}`,
                },
              ],
            },
          ],
        });
        if (summaryRes.text) {
          summary = summaryRes.text.trim().slice(0, 7500);
        }
      } catch {
        summary = clippedText.slice(0, 320) + (clippedText.length > 320 ? '...' : '');
      }
    } else if (clippedText) {
      summary = clippedText.slice(0, 320) + (clippedText.length > 320 ? '...' : '');
    } else {
      summary = 'No readable text layer was detected in this file.';
    }

    const doc = await DocumentModel.create({
      userId: req.userId,
      originalName: path.basename(file.originalname).slice(0, 255),
      fileType,
      fileSize: file.size,
      storageReference: storageKey,
      extractedText: clippedText,
      summary,
      wordCount,
    });

    await logActivity({
      userId: req.userId!,
      eventType: 'document_upload',
      summary: `Uploaded and indexed ${doc.originalName} (${wordCount} words)`,
    });

    res.status(201).json({
      document: {
        _id: doc._id,
        originalName: doc.originalName,
        fileType: doc.fileType,
        fileSize: doc.fileSize,
        summary: doc.summary,
        wordCount: doc.wordCount,
        uploadedAt: doc.uploadedAt,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/ask', async (req: AuthenticatedRequest, res) => {
  try {
    const id = String(req.params.id);
    if (!isValidObjectId(id)) {
      res.status(400).json({ error: 'Invalid document identifier.' });
      return;
    }

    const parsed = askSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Question is required.' });
      return;
    }

    if (!isGeminiConfigured()) {
      res.status(503).json({
        error: 'AI service is pending configuration. Set GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    const doc = await DocumentModel.findOne({ _id: id, userId: req.userId }).lean();
    if (!doc) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }

    if (!doc.extractedText) {
      res.status(400).json({ error: 'This document has no extracted text to analyze.' });
      return;
    }

    const startedAt = Date.now();
    const ai = getGeminiClient();
    const response = await ai.models.generateContent({
      model: ASSISTANT_MODEL,
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: `You are answering a question strictly grounded in the uploaded document "${doc.originalName}". Cite exact phrases or sections from the document where helpful, and state clearly if the document does not contain the answer.\n\nDocument Content:\n${doc.extractedText.slice(0, 32000)}\n\nQuestion: ${parsed.data.question}`,
            },
          ],
        },
      ],
    });

    const responseTimeMs = Date.now() - startedAt;
    await logActivity({
      userId: req.userId!,
      eventType: 'tool_execution',
      toolName: 'document_qa',
      summary: `Asked question on "${doc.originalName}"`,
      responseTimeMs,
    });

    res.json({
      answer: response.text || 'Unable to generate an answer for this document.',
      source: {
        id: String(doc._id),
        originalName: doc.originalName,
        fileType: doc.fileType,
      },
      responseTimeMs,
    });
  } catch (err) {
    const mapped = mapGeminiError(err);
    res.status(mapped.status).json({ error: mapped.message });
  }
});

router.delete('/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const id = String(req.params.id);
    if (!isValidObjectId(id)) {
      res.status(400).json({ error: 'Invalid document identifier.' });
      return;
    }

    const doc = await DocumentModel.findOneAndDelete({ _id: id, userId: req.userId }).lean();
    if (!doc) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }

    if (doc.storageReference) {
      const safePath = path.resolve(UPLOADS_DIR, path.basename(doc.storageReference));
      if (safePath.startsWith(UPLOADS_DIR + path.sep)) {
        await fs.unlink(safePath).catch(() => {});
      }
    }

    await logActivity({
      userId: req.userId!,
      eventType: 'document_upload',
      summary: `Deleted document: ${doc.originalName}`,
    });

    res.json({ deleted: true, id });
  } catch (err) {
    next(err);
  }
});

export default router;
