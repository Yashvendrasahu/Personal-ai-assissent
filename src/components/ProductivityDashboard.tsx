import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  RefreshCw,
} from 'lucide-react';
import { apiRequest } from '../services/api.ts';
import type { AppView, DashboardOverview } from '../types/assistant.ts';

interface ProductivityDashboardProps {
  refreshSignal: number;
  onOpenConversation: (id: string) => void;
  onNavigate: (view: AppView) => void;
}

export const ProductivityDashboard: React.FC<ProductivityDashboardProps> = ({
  refreshSignal,
  onOpenConversation,
  onNavigate,
}) => {
  const [data, setData] = useState<DashboardOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const overview = await apiRequest<DashboardOverview>('/api/dashboard/overview');
      setData(overview);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard, refreshSignal]);

  const markTaskComplete = async (taskId: string) => {
    try {
      await apiRequest(`/api/tasks/${taskId}`, {
        method: 'PATCH',
        body: { status: 'completed' },
      });
      void loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update task.');
    }
  };

  const markReminderComplete = async (reminderId: string) => {
    try {
      await apiRequest(`/api/reminders/${reminderId}`, {
        method: 'PATCH',
        body: { status: 'completed' },
      });
      void loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update reminder.');
    }
  };

  if (loading && !data) {
    return (
      <div className="p-6 max-w-6xl mx-auto space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((k) => (
            <div key={k} className="h-24 rounded-xl bg-slate-200/60 dark:bg-slate-800/40 animate-pulse" />
          ))}
        </div>
        <div className="grid lg:grid-cols-2 gap-6">
          <div className="h-64 rounded-xl bg-slate-200/60 dark:bg-slate-800/40 animate-pulse" />
          <div className="h-64 rounded-xl bg-slate-200/60 dark:bg-slate-800/40 animate-pulse" />
        </div>
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto px-4 sm:px-6 py-6">
      <div className="max-w-6xl mx-auto space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
              Productivity Overview
            </h1>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Live metrics calculated directly from your recorded conversations, tasks, reminders, and documents.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              void loadDashboard();
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-800 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        {error && (
          <div className="flex items-center gap-2.5 rounded-xl border border-red-500/30 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-xs text-red-700 dark:text-red-300">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {data && (
          <>
            {/* Usage Statistics Grid (Genuine Recorded Metrics) */}
            <section aria-label="Usage statistics" className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#101726] p-4">
                <p className="text-xs text-slate-500 dark:text-slate-400">Open Tasks</p>
                <p className="mt-2 text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  {data.usageStatistics.openTasks}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {data.usageStatistics.completedTasks} completed
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#101726] p-4">
                <p className="text-xs text-slate-500 dark:text-slate-400">Assistant Replies</p>
                <p className="mt-2 text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  {data.usageStatistics.totalMessagesSent}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {data.usageStatistics.totalConversations} conversations
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#101726] p-4">
                <p className="text-xs text-slate-500 dark:text-slate-400">Tool Executions</p>
                <p className="mt-2 text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  {data.usageStatistics.toolsExecuted}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {data.usageStatistics.avgResponseTimeMs > 0
                    ? `Avg ${(data.usageStatistics.avgResponseTimeMs / 1000).toFixed(2)}s latency`
                    : 'No timed replies yet'}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#101726] p-4">
                <p className="text-xs text-slate-500 dark:text-slate-400">Knowledge Base</p>
                <p className="mt-2 text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  {data.usageStatistics.savedMemories + data.usageStatistics.uploadedDocuments}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {data.usageStatistics.savedMemories} memories · {data.usageStatistics.uploadedDocuments} docs
                </p>
              </div>
            </section>

            {/* Primary Two-Column Action Lists */}
            <div className="grid lg:grid-cols-2 gap-6">
              {/* Today's Tasks */}
              <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#101726] p-5">
                <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Today’s Tasks
                  </h2>
                  <button
                    type="button"
                    onClick={() => onNavigate('tasks')}
                    className="text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline whitespace-nowrap"
                  >
                    Manage all
                  </button>
                </div>

                {data.todaysTasks.length === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-400">
                    No open tasks for today. Ask JARVIS or add one in Tasks & Reminders.
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-200 dark:divide-slate-800/80">
                    {data.todaysTasks.map((task) => (
                      <li key={task._id} className="py-3 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                            {task.title}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            {task.category} · {task.priority} priority
                            {task.dueDate ? ` · Due ${new Date(task.dueDate).toLocaleDateString()}` : ''}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            void markTaskComplete(task._id);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-emerald-500/10 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors whitespace-nowrap shrink-0"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>Done</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {/* Upcoming Reminders */}
              <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#101726] p-5">
                <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Upcoming Reminders
                  </h2>
                  <button
                    type="button"
                    onClick={() => onNavigate('tasks')}
                    className="text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline whitespace-nowrap"
                  >
                    View schedule
                  </button>
                </div>

                {data.upcomingReminders.length === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-400">
                    No pending reminders scheduled.
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-200 dark:divide-slate-800/80">
                    {data.upcomingReminders.map((rem) => (
                      <li key={rem._id} className="py-3 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                            {rem.title}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                            {new Date(rem.scheduledAt).toLocaleString()}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            void markReminderComplete(rem._id);
                          }}
                          className="rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                        >
                          Complete
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>

            {/* Secondary Grid: Recent Conversations, Memories, Documents */}
            <div className="grid lg:grid-cols-3 gap-6">
              <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#101726] p-5">
                <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Recent Conversations
                  </h2>
                  <button
                    type="button"
                    onClick={() => onNavigate('assistant')}
                    className="text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline"
                  >
                    Open chat
                  </button>
                </div>
                {data.recentConversations.length === 0 ? (
                  <p className="py-6 text-xs text-slate-400">No conversations yet.</p>
                ) : (
                  <ul className="divide-y divide-slate-200 dark:divide-slate-800/80">
                    {data.recentConversations.map((c) => (
                      <li key={c._id} className="py-2.5">
                        <button
                          type="button"
                          onClick={() => onOpenConversation(c._id)}
                          className="w-full text-left hover:text-sky-600 dark:hover:text-sky-400 transition-colors"
                        >
                          <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                            {c.title}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                            {c.messageCount} messages · {new Date(c.updatedAt).toLocaleDateString()}
                          </p>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#101726] p-5">
                <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Saved Memories
                  </h2>
                  <button
                    type="button"
                    onClick={() => onNavigate('memory')}
                    className="text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline"
                  >
                    Manage
                  </button>
                </div>
                {data.recentMemories.length === 0 ? (
                  <p className="py-6 text-xs text-slate-400">No memories stored yet.</p>
                ) : (
                  <ul className="divide-y divide-slate-200 dark:divide-slate-800/80">
                    {data.recentMemories.map((m) => (
                      <li key={m._id} className="py-2.5">
                        <p className="text-xs text-slate-800 dark:text-slate-200 line-clamp-2">
                          {m.content}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                          {m.memoryType} · Priority {m.importance}/5
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#101726] p-5">
                <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Uploaded Documents
                  </h2>
                  <button
                    type="button"
                    onClick={() => onNavigate('documents')}
                    className="text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline"
                  >
                    Upload
                  </button>
                </div>
                {data.recentDocuments.length === 0 ? (
                  <p className="py-6 text-xs text-slate-400">No PDF, DOCX, or TXT files uploaded.</p>
                ) : (
                  <ul className="divide-y divide-slate-200 dark:divide-slate-800/80">
                    {data.recentDocuments.map((doc) => (
                      <li key={doc._id} className="py-2.5">
                        <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                          {doc.originalName}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                          {doc.fileType.toUpperCase()} · {doc.wordCount.toLocaleString()} words
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>

            {/* Activity History */}
            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#101726] p-5">
              <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Activity History
                </h2>
                <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {data.usageStatistics.totalRecordedEvents} recorded events
                </span>
              </div>

              {data.activityHistory.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-400">
                  Your actions, assistant replies, and tool runs will appear here automatically.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                      <tr>
                        <th className="py-2.5 pr-4 font-medium">Action</th>
                        <th className="py-2.5 px-4 font-medium">Status</th>
                        <th className="py-2.5 pl-4 font-medium text-right">Time</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800/70">
                      {data.activityHistory.map((item) => (
                        <tr key={item._id}>
                          <td className="py-2.5 pr-4 text-slate-800 dark:text-slate-200">
                            {item.summary}
                          </td>
                          <td className="py-2.5 px-4 whitespace-nowrap">
                            <span
                              className={
                                item.status === 'success'
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : item.status === 'pending_confirmation'
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-red-600 dark:text-red-400'
                              }
                            >
                              {item.status === 'success'
                                ? 'Completed'
                                : item.status === 'pending_confirmation'
                                ? 'Awaiting Approval'
                                : 'Error'}
                            </span>
                          </td>
                          <td className="py-2.5 pl-4 text-right text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
                            <span className="inline-flex items-center gap-1">
                              <Clock className="h-3 w-3" />
                              {new Date(item.createdAt).toLocaleString()}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
};
