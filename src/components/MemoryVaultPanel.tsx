import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Check, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { apiRequest } from '../services/api.ts';
import type { MemoryItem } from '../types/assistant.ts';
import { ConfirmDialog } from './ConfirmDialog.tsx';

interface MemoryVaultPanelProps {
  refreshSignal: number;
  onDataMutated: () => void;
}

const MEMORY_TYPES: Array<MemoryItem['memoryType']> = [
  'preference',
  'fact',
  'goal',
  'study',
  'context',
];

export const MemoryVaultPanel: React.FC<MemoryVaultPanelProps> = ({
  refreshSignal,
  onDataMutated,
}) => {
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [newContent, setNewContent] = useState('');
  const [newType, setNewType] = useState<MemoryItem['memoryType']>('preference');
  const [newImportance, setNewImportance] = useState(3);
  const [saving, setSaving] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editContent, setEditContent] = useState('');
  const [editImportance, setEditImportance] = useState(3);
  const [deleteTarget, setDeleteTarget] = useState<MemoryItem | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const loadMemories = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (typeFilter !== 'all') params.set('type', typeFilter);
      if (search.trim()) params.set('q', search.trim());
      const res = await apiRequest<{ memories: MemoryItem[] }>(
        `/api/memories${params.toString() ? `?${params.toString()}` : ''}`
      );
      setMemories(res.memories || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load personal memories.');
    } finally {
      setLoading(false);
    }
  }, [typeFilter, search]);

  useEffect(() => {
    void loadMemories();
  }, [loadMemories, refreshSignal]);

  const handleAddMemory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newContent.trim()) return;
    setSaving(true);
    setError(null);
    try {
      await apiRequest('/api/memories', {
        method: 'POST',
        body: {
          content: newContent.trim(),
          memoryType: newType,
          importance: newImportance,
        },
      });
      setNewContent('');
      await loadMemories();
      onDataMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save memory.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveEdit = async (id: string) => {
    if (!editContent.trim()) return;
    try {
      await apiRequest(`/api/memories/${id}`, {
        method: 'PATCH',
        body: { content: editContent.trim(), importance: editImportance },
      });
      setEditingId(null);
      await loadMemories();
      onDataMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update memory.');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    try {
      await apiRequest(`/api/memories/${deleteTarget._id}`, { method: 'DELETE' });
      setDeleteTarget(null);
      await loadMemories();
      onDataMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete memory.');
    } finally {
      setDeleteBusy(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto px-4 sm:px-6 py-6">
      <div className="max-w-5xl mx-auto space-y-6">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
            Personal Memory
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            User-approved preferences, study focus areas, and context retrieved privately for your conversations.
          </p>
        </div>

        {error && (
          <div className="flex items-center gap-2.5 rounded-xl border border-red-500/30 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-xs text-red-700 dark:text-red-300">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form
          onSubmit={handleAddMemory}
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#101726] p-5 space-y-4"
        >
          <textarea
            rows={2}
            required
            value={newContent}
            onChange={(e) => setNewContent(e.target.value)}
            placeholder="Example: I prefer concise TypeScript code examples and study distributed systems on weekday evenings."
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/60 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <select
                value={newType}
                onChange={(e) => setNewType(e.target.value as MemoryItem['memoryType'])}
                aria-label="Memory category"
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/60 px-3 py-1.5 text-xs text-slate-800 dark:text-slate-200 focus:border-sky-500 focus:outline-none"
              >
                {MEMORY_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t.charAt(0).toUpperCase() + t.slice(1)}
                  </option>
                ))}
              </select>

              <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                <span>Importance</span>
                <select
                  value={newImportance}
                  onChange={(e) => setNewImportance(Number(e.target.value))}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/60 px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200"
                >
                  {[1, 2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>
                      {n} / 5
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <button
              type="submit"
              disabled={saving || !newContent.trim()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 px-4 py-2 text-xs font-medium text-white transition-colors disabled:opacity-50 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Save Memory</span>
            </button>
          </div>
        </form>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-200/60 dark:bg-slate-900">
            {(['all', ...MEMORY_TYPES] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTypeFilter(t)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize transition-colors whitespace-nowrap ${
                  typeFilter === t
                    ? 'bg-white dark:bg-[#1a2438] text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter memories..."
              className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#101726] pl-8 pr-3 py-1.5 text-xs text-slate-800 dark:text-slate-200 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#101726]">
          {loading ? (
            <p className="p-8 text-center text-xs text-slate-400">Loading personal memories...</p>
          ) : memories.length === 0 ? (
            <p className="p-10 text-center text-xs text-slate-400">
              No saved memories yet. Add preferences above or tell JARVIS what you want remembered.
            </p>
          ) : (
            <ul className="divide-y divide-slate-200 dark:divide-slate-800/80">
              {memories.map((mem) => (
                <li key={mem._id} className="px-5 py-4 flex items-start justify-between gap-4">
                  {editingId === mem._id ? (
                    <div className="flex-1 space-y-2.5">
                      <textarea
                        rows={2}
                        value={editContent}
                        onChange={(e) => setEditContent(e.target.value)}
                        className="w-full rounded-lg border border-sky-500 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none"
                      />
                      <div className="flex items-center justify-between gap-3">
                        <select
                          value={editImportance}
                          onChange={(e) => setEditImportance(Number(e.target.value))}
                          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1 text-xs"
                        >
                          {[1, 2, 3, 4, 5].map((n) => (
                            <option key={n} value={n}>
                              Importance {n}/5
                            </option>
                          ))}
                        </select>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1 text-xs text-slate-600 dark:text-slate-300"
                          >
                            <X className="h-3.5 w-3.5" />
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              void handleSaveEdit(mem._id);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-3 py-1 text-xs font-medium text-white"
                          >
                            <Check className="h-3.5 w-3.5" />
                            Save
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="min-w-0">
                        <p className="text-sm text-slate-900 dark:text-slate-100 leading-relaxed">
                          {mem.content}
                        </p>
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          {mem.memoryType} · Importance {mem.importance}/5 · Updated{' '}
                          {new Date(mem.updatedAt).toLocaleDateString()}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(mem._id);
                            setEditContent(mem.content);
                            setEditImportance(mem.importance);
                          }}
                          aria-label="Edit memory"
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(mem)}
                          aria-label="Delete memory"
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-red-500/10 hover:text-red-500"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Personal Memory"
        description="Remove this memory from JARVIS permanently? The assistant will no longer use it in future conversations."
        details={
          deleteTarget
            ? [{ label: 'Memory', value: deleteTarget.content.slice(0, 140) }]
            : undefined
        }
        confirmLabel="Delete Memory"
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
