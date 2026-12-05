import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Circle, Plus, Trash2 } from 'lucide-react';
import { apiRequest } from '../services/api.ts';
import type { ReminderItem, TaskItem } from '../types/assistant.ts';

interface TasksRemindersPanelProps {
  refreshSignal: number;
  onDataMutated: () => void;
}

export const TasksRemindersPanel: React.FC<TasksRemindersPanelProps> = ({
  refreshSignal,
  onDataMutated,
}) => {
  const [tab, setTab] = useState<'tasks' | 'reminders'>('tasks');
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [reminders, setReminders] = useState<ReminderItem[]>([]);
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'personal' | 'study' | 'work'>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Task form state
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDescription, setTaskDescription] = useState('');
  const [taskCategory, setTaskCategory] = useState<'personal' | 'study' | 'work'>('study');
  const [taskPriority, setTaskPriority] = useState<'low' | 'medium' | 'high'>('medium');
  const [taskDueDate, setTaskDueDate] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Reminder form state
  const [remTitle, setRemTitle] = useState('');
  const [remWhen, setRemWhen] = useState('');
  const [remNotes, setRemNotes] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [taskRes, remRes] = await Promise.all([
        apiRequest<{ tasks: TaskItem[] }>('/api/tasks'),
        apiRequest<{ reminders: ReminderItem[] }>('/api/reminders'),
      ]);
      setTasks(taskRes.tasks || []);
      setReminders(remRes.reminders || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load tasks and reminders.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll, refreshSignal]);

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      await apiRequest('/api/tasks', {
        method: 'POST',
        body: {
          title: taskTitle.trim(),
          description: taskDescription.trim(),
          category: taskCategory,
          priority: taskPriority,
          dueDate: taskDueDate ? new Date(taskDueDate).toISOString() : null,
        },
      });
      setTaskTitle('');
      setTaskDescription('');
      setTaskDueDate('');
      await loadAll();
      onDataMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create task.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCycleTaskStatus = async (task: TaskItem) => {
    const nextStatus =
      task.status === 'todo'
        ? 'in_progress'
        : task.status === 'in_progress'
        ? 'completed'
        : 'todo';
    try {
      await apiRequest(`/api/tasks/${task._id}`, {
        method: 'PATCH',
        body: { status: nextStatus },
      });
      await loadAll();
      onDataMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update task.');
    }
  };

  const handleDeleteTask = async (id: string) => {
    try {
      await apiRequest(`/api/tasks/${id}`, { method: 'DELETE' });
      await loadAll();
      onDataMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete task.');
    }
  };

  const handleCreateReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!remTitle.trim() || !remWhen) return;
    setSubmitting(true);
    setError(null);
    try {
      await apiRequest('/api/reminders', {
        method: 'POST',
        body: {
          title: remTitle.trim(),
          notes: remNotes.trim(),
          scheduledAt: new Date(remWhen).toISOString(),
        },
      });
      setRemTitle('');
      setRemWhen('');
      setRemNotes('');
      await loadAll();
      onDataMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create reminder.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleReminder = async (rem: ReminderItem) => {
    const nextStatus = rem.status === 'completed' ? 'pending' : 'completed';
    try {
      await apiRequest(`/api/reminders/${rem._id}`, {
        method: 'PATCH',
        body: { status: nextStatus },
      });
      await loadAll();
      onDataMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update reminder.');
    }
  };

  const handleDeleteReminder = async (id: string) => {
    try {
      await apiRequest(`/api/reminders/${id}`, { method: 'DELETE' });
      await loadAll();
      onDataMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete reminder.');
    }
  };

  const filteredTasks = tasks.filter((t) =>
    categoryFilter === 'all' ? true : t.category === categoryFilter
  );

  return (
    <div className="h-full overflow-y-auto px-4 sm:px-6 py-6">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
              Tasks & Reminders
            </h1>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Synced directly with JARVIS — ask the assistant to add or complete items anytime.
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setTab('tasks')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                tab === 'tasks'
                  ? 'bg-white dark:bg-[#1a2438] text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Tasks ({tasks.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('reminders')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                tab === 'reminders'
                  ? 'bg-white dark:bg-[#1a2438] text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Reminders ({reminders.length})
            </button>
          </div>
        </div>

        {error && (
          <div className="flex items-center gap-2.5 rounded-xl border border-red-500/30 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-xs text-red-700 dark:text-red-300">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {tab === 'tasks' ? (
          <div className="space-y-6">
            <form
              onSubmit={handleCreateTask}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#101726] p-5 space-y-4"
            >
              <div className="grid sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  value={taskTitle}
                  onChange={(e) => setTaskTitle(e.target.value)}
                  placeholder="New task or study goal..."
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/60 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none"
                />
                <input
                  type="text"
                  value={taskDescription}
                  onChange={(e) => setTaskDescription(e.target.value)}
                  placeholder="Optional details or syllabus notes..."
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/60 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <select
                    value={taskCategory}
                    onChange={(e) =>
                      setTaskCategory(e.target.value as 'personal' | 'study' | 'work')
                    }
                    aria-label="Task category"
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/60 px-3 py-1.5 text-xs text-slate-800 dark:text-slate-200 focus:border-sky-500 focus:outline-none"
                  >
                    <option value="study">Study</option>
                    <option value="personal">Personal</option>
                    <option value="work">Work</option>
                  </select>

                  <select
                    value={taskPriority}
                    onChange={(e) => setTaskPriority(e.target.value as 'low' | 'medium' | 'high')}
                    aria-label="Task priority"
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/60 px-3 py-1.5 text-xs text-slate-800 dark:text-slate-200 focus:border-sky-500 focus:outline-none"
                  >
                    <option value="low">Low Priority</option>
                    <option value="medium">Medium Priority</option>
                    <option value="high">High Priority</option>
                  </select>

                  <input
                    type="date"
                    value={taskDueDate}
                    onChange={(e) => setTaskDueDate(e.target.value)}
                    aria-label="Due date"
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/60 px-3 py-1.5 text-xs text-slate-800 dark:text-slate-200 focus:border-sky-500 focus:outline-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting || !taskTitle.trim()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 px-4 py-2 text-xs font-medium text-white transition-colors disabled:opacity-50 whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Task</span>
                </button>
              </div>
            </form>

            {/* Category filter bar */}
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/60 dark:bg-slate-900 w-fit">
              {(['all', 'study', 'personal', 'work'] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize transition-colors whitespace-nowrap ${
                    categoryFilter === cat
                      ? 'bg-white dark:bg-[#1a2438] text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#101726]">
              {loading ? (
                <p className="p-8 text-center text-xs text-slate-400">Loading tasks...</p>
              ) : filteredTasks.length === 0 ? (
                <p className="p-10 text-center text-xs text-slate-400">
                  No tasks match this filter yet.
                </p>
              ) : (
                <ul className="divide-y divide-slate-200 dark:divide-slate-800/80">
                  {filteredTasks.map((task) => (
                    <li
                      key={task._id}
                      className="px-5 py-3.5 flex items-start justify-between gap-4"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <button
                          type="button"
                          onClick={() => {
                            void handleCycleTaskStatus(task);
                          }}
                          aria-label={`Cycle status for ${task.title}`}
                          className="mt-0.5 text-slate-400 hover:text-sky-500 transition-colors shrink-0"
                        >
                          {task.status === 'completed' ? (
                            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                          ) : (
                            <Circle className="h-4 w-4" />
                          )}
                        </button>
                        <div className="min-w-0">
                          <p
                            className={`text-sm font-medium ${
                              task.status === 'completed'
                                ? 'line-through text-slate-400'
                                : 'text-slate-900 dark:text-slate-100'
                            }`}
                          >
                            {task.title}
                          </p>
                          {task.description && (
                            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                              {task.description}
                            </p>
                          )}
                          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                            {task.category} · {task.priority} priority ·{' '}
                            {task.status.replace('_', ' ')}
                            {task.dueDate
                              ? ` · Due ${new Date(task.dueDate).toLocaleDateString()}`
                              : ''}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          void handleDeleteTask(task._id);
                        }}
                        aria-label={`Delete task ${task.title}`}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-red-500/10 hover:text-red-500 transition-colors shrink-0"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            <form
              onSubmit={handleCreateReminder}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#101726] p-5 space-y-4"
            >
              <div className="grid sm:grid-cols-3 gap-3">
                <input
                  type="text"
                  required
                  value={remTitle}
                  onChange={(e) => setRemTitle(e.target.value)}
                  placeholder="Reminder title..."
                  className="sm:col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/60 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none"
                />
                <input
                  type="datetime-local"
                  required
                  value={remWhen}
                  onChange={(e) => setRemWhen(e.target.value)}
                  aria-label="Reminder date and time"
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/60 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <input
                  type="text"
                  value={remNotes}
                  onChange={(e) => setRemNotes(e.target.value)}
                  placeholder="Optional reminder notes..."
                  className="flex-1 min-w-[200px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/60 px-3.5 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={submitting || !remTitle.trim() || !remWhen}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 px-4 py-2 text-xs font-medium text-white transition-colors disabled:opacity-50 whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Schedule Reminder</span>
                </button>
              </div>
            </form>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#101726]">
              {loading ? (
                <p className="p-8 text-center text-xs text-slate-400">Loading reminders...</p>
              ) : reminders.length === 0 ? (
                <p className="p-10 text-center text-xs text-slate-400">
                  No reminders scheduled yet.
                </p>
              ) : (
                <ul className="divide-y divide-slate-200 dark:divide-slate-800/80">
                  {reminders.map((rem) => (
                    <li
                      key={rem._id}
                      className="px-5 py-3.5 flex items-start justify-between gap-4"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <button
                          type="button"
                          onClick={() => {
                            void handleToggleReminder(rem);
                          }}
                          aria-label={`Toggle reminder ${rem.title}`}
                          className="mt-0.5 text-slate-400 hover:text-sky-500 transition-colors shrink-0"
                        >
                          {rem.status === 'completed' ? (
                            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                          ) : (
                            <Circle className="h-4 w-4" />
                          )}
                        </button>
                        <div className="min-w-0">
                          <p
                            className={`text-sm font-medium ${
                              rem.status === 'completed'
                                ? 'line-through text-slate-400'
                                : 'text-slate-900 dark:text-slate-100'
                            }`}
                          >
                            {rem.title}
                          </p>
                          {rem.notes && (
                            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                              {rem.notes}
                            </p>
                          )}
                          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                            {new Date(rem.scheduledAt).toLocaleString()} · {rem.status}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          void handleDeleteReminder(rem._id);
                        }}
                        aria-label={`Delete reminder ${rem.title}`}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-red-500/10 hover:text-red-500 transition-colors shrink-0"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
