import React, { useCallback, useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import {
  AlertCircle,
  ArrowUp,
  FileText,
  Loader2,
  Trash2,
  Upload,
} from 'lucide-react';
import { apiRequest } from '../services/api.ts';
import type { DocumentItem } from '../types/assistant.ts';
import { ConfirmDialog } from './ConfirmDialog.tsx';

interface DocumentsPanelProps {
  refreshSignal: number;
  onDataMutated: () => void;
}

export const DocumentsPanel: React.FC<DocumentsPanelProps> = ({
  refreshSignal,
  onDataMutated,
}) => {
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [selectedDoc, setSelectedDoc] = useState<DocumentItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [qaHistory, setQaHistory] = useState<
    Array<{ question: string; answer: string; sourceName: string; responseTimeMs: number }>
  >([]);

  const [deleteTarget, setDeleteTarget] = useState<DocumentItem | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadDocuments = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{ documents: DocumentItem[] }>('/api/documents');
      const list = res.documents || [];
      setDocuments(list);
      setSelectedDoc((prev) => {
        if (!prev) return list[0] || null;
        return list.find((d) => d._id === prev._id) || list[0] || null;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load documents.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDocuments();
  }, [loadDocuments, refreshSignal]);

  const handleUpload = async (file: File) => {
    setUploading(true);
    setError(null);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await apiRequest<{ document: DocumentItem }>('/api/documents/upload', {
        method: 'POST',
        body: formData,
        isFormData: true,
      });
      await loadDocuments();
      setSelectedDoc(res.document);
      onDataMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload and extract file.');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleAskDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDoc || !question.trim() || asking) return;
    setAsking(true);
    setError(null);
    const askedText = question.trim();
    try {
      const res = await apiRequest<{
        answer: string;
        source: { originalName: string };
        responseTimeMs: number;
      }>(`/api/documents/${selectedDoc._id}/ask`, {
        method: 'POST',
        body: { question: askedText },
      });
      setQaHistory((prev) => [
        {
          question: askedText,
          answer: res.answer,
          sourceName: res.source.originalName,
          responseTimeMs: res.responseTimeMs,
        },
        ...prev,
      ]);
      setQuestion('');
      onDataMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to analyze this document right now.');
    } finally {
      setAsking(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    try {
      await apiRequest(`/api/documents/${deleteTarget._id}`, { method: 'DELETE' });
      setDeleteTarget(null);
      await loadDocuments();
      onDataMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete document.');
    } finally {
      setDeleteBusy(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto px-4 sm:px-6 py-6">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
              Document Intelligence
            </h1>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Upload PDF, DOCX, or TXT files (up to 10 MB) for automatic text extraction, summaries, and grounded Q&A.
            </p>
          </div>

          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.docx,.txt"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleUpload(file);
              }}
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-lg bg-sky-600 hover:bg-sky-500 px-4 py-2 text-xs font-medium text-white transition-colors disabled:opacity-50 whitespace-nowrap"
            >
              {uploading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Upload className="h-3.5 w-3.5" />
              )}
              <span>{uploading ? 'Extracting & Summarizing...' : 'Upload Document'}</span>
            </button>
          </div>
        </div>

        {error && (
          <div className="flex items-center gap-2.5 rounded-xl border border-red-500/30 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-xs text-red-700 dark:text-red-300">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="grid lg:grid-cols-12 gap-6 items-start">
          {/* Document List */}
          <section className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#101726]">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                Indexed Files
              </span>
              <span className="text-slate-500 tabular-nums">{documents.length}</span>
            </div>

            {loading ? (
              <p className="p-8 text-center text-xs text-slate-400">Loading documents...</p>
            ) : documents.length === 0 ? (
              <div className="p-8 text-center space-y-2">
                <FileText className="h-6 w-6 text-slate-400 mx-auto" />
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  No documents uploaded yet. Upload a PDF, DOCX, or TXT file to index it for JARVIS.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-slate-200 dark:divide-slate-800/80">
                {documents.map((doc) => {
                  const selected = selectedDoc?._id === doc._id;
                  return (
                    <li
                      key={doc._id}
                      onClick={() => setSelectedDoc(doc)}
                      className={`px-4 py-3.5 flex items-start justify-between gap-3 cursor-pointer transition-colors ${
                        selected
                          ? 'bg-sky-500/10'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                          {doc.originalName}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          {doc.fileType.toUpperCase()} · {(doc.fileSize / 1024).toFixed(1)} KB ·{' '}
                          {doc.wordCount.toLocaleString()} words
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setDeleteTarget(doc);
                        }}
                        aria-label={`Delete ${doc.originalName}`}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-red-500/10 hover:text-red-500 shrink-0"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Selected Document Summary & Q&A */}
          <section className="lg:col-span-7 space-y-5">
            {selectedDoc ? (
              <>
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#101726] p-5 space-y-3">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                      {selectedDoc.originalName}
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      Uploaded {new Date(selectedDoc.uploadedAt).toLocaleString()} ·{' '}
                      {selectedDoc.wordCount.toLocaleString()} extracted words
                    </p>
                  </div>
                  <div className="pt-3 border-t border-slate-200 dark:border-slate-800">
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
                      Executive Summary
                    </p>
                    <div className="jarvis-prose text-sm text-slate-700 dark:text-slate-300">
                      <ReactMarkdown>{selectedDoc.summary}</ReactMarkdown>
                    </div>
                  </div>
                </div>

                <form
                  onSubmit={handleAskDocument}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#101726] p-4 space-y-3"
                >
                  <label
                    htmlFor="doc-question"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Ask a question about {selectedDoc.originalName}
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="doc-question"
                      type="text"
                      value={question}
                      onChange={(e) => setQuestion(e.target.value)}
                      placeholder="What are the key deadlines, figures, or conclusions in this file?"
                      className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/60 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={asking || !question.trim()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 px-3.5 py-2 text-xs font-medium text-white transition-colors disabled:opacity-50 whitespace-nowrap"
                    >
                      {asking ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <ArrowUp className="h-3.5 w-3.5" />
                      )}
                      <span>Ask</span>
                    </button>
                  </div>
                </form>

                {qaHistory.length > 0 && (
                  <div className="space-y-3">
                    {qaHistory.map((item, idx) => (
                      <div
                        key={idx}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#101726] p-5 space-y-2.5"
                      >
                        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {item.question}
                        </p>
                        <div className="jarvis-prose text-sm text-slate-700 dark:text-slate-300">
                          <ReactMarkdown>{item.answer}</ReactMarkdown>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          Source: {item.sourceName} · {(item.responseTimeMs / 1000).toFixed(2)}s
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#101726] p-10 text-center text-xs text-slate-400">
                Select or upload a document to inspect its summary and ask source-grounded questions.
              </div>
            )}
          </section>
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Uploaded Document"
        description="This permanently removes the file and its extracted text from your workspace."
        details={
          deleteTarget
            ? [{ label: 'File', value: deleteTarget.originalName }]
            : undefined
        }
        confirmLabel="Delete File"
        destructive
        busy={deleteBusy}
        onConfirm={() => {
          void handleConfirmDelete();
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
