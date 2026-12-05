import React, { useCallback, useEffect, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  ExternalLink,
  FolderOpen,
  Loader2,
  Mail,
  RefreshCw,
  Search,
} from 'lucide-react';
import { apiRequest } from '../services/api.ts';
import { GoogleSignInButton } from './GoogleSignInButton.tsx';
import { ConfirmDialog } from './ConfirmDialog.tsx';

interface CalendarEvent {
  id: string;
  summary: string;
  description: string;
  location: string;
  start: string;
  end: string;
  htmlLink: string;
}

interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  webViewLink?: string;
}

interface GoogleWorkspacePanelProps {
  connected: boolean;
  googleEmail: string | null;
  connecting: boolean;
  onConnect: () => Promise<void>;
  onDisconnect: () => Promise<void>;
  onDataMutated: () => void;
}

export const GoogleWorkspacePanel: React.FC<GoogleWorkspacePanelProps> = ({
  connected,
  googleEmail,
  connecting,
  onConnect,
  onDisconnect,
  onDataMutated,
}) => {
  const [tab, setTab] = useState<'calendar' | 'gmail' | 'drive'>('calendar');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Calendar state
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [loadingEvents, setLoadingEvents] = useState(false);
  const [evSummary, setEvSummary] = useState('');
  const [evStart, setEvStart] = useState('');
  const [evEnd, setEvEnd] = useState('');
  const [evLocation, setEvLocation] = useState('');
  const [confirmEventModal, setConfirmEventModal] = useState(false);

  // Gmail state
  const [mailTo, setMailTo] = useState('');
  const [mailSubject, setMailSubject] = useState('');
  const [mailBody, setMailBody] = useState('');
  const [confirmMailMode, setConfirmMailMode] = useState<'draft' | 'send' | null>(null);

  // Drive state
  const [driveFiles, setDriveFiles] = useState<DriveFile[]>([]);
  const [driveQuery, setDriveQuery] = useState('');
  const [loadingDrive, setLoadingDrive] = useState(false);
  const [summarizingId, setSummarizingId] = useState<string | null>(null);
  const [driveSummary, setDriveSummary] = useState<{ name: string; summary: string } | null>(null);

  const [busyAction, setBusyAction] = useState(false);

  const loadCalendarEvents = useCallback(async () => {
    if (!connected) return;
    setLoadingEvents(true);
    setError(null);
    try {
      const res = await apiRequest<{ events: CalendarEvent[] }>('/api/workspace/calendar/events');
      setEvents(res.events || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch Google Calendar events.');
    } finally {
      setLoadingEvents(false);
    }
  }, [connected]);

  const loadDriveFiles = useCallback(async (q = '') => {
    if (!connected) return;
    setLoadingDrive(true);
    setError(null);
    try {
      const params = q.trim() ? `?q=${encodeURIComponent(q.trim())}` : '';
      const res = await apiRequest<{ files: DriveFile[] }>(`/api/workspace/drive/files${params}`);
      setDriveFiles(res.files || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch Google Drive files.');
    } finally {
      setLoadingDrive(false);
    }
  }, [connected]);

  useEffect(() => {
    if (connected) {
      void loadCalendarEvents();
      void loadDriveFiles();
    }
  }, [connected, loadCalendarEvents, loadDriveFiles]);

  const executeCreateEvent = async () => {
    setBusyAction(true);
    setError(null);
    setNotice(null);
    try {
      await apiRequest('/api/workspace/calendar/events', {
        method: 'POST',
        body: {
          summary: evSummary.trim(),
          startIso: new Date(evStart).toISOString(),
          endIso: new Date(evEnd).toISOString(),
          location: evLocation.trim(),
        },
      });
      setConfirmEventModal(false);
      setEvSummary('');
      setEvStart('');
      setEvEnd('');
      setEvLocation('');
      setNotice('Calendar event created in Google Calendar.');
      await loadCalendarEvents();
      onDataMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create calendar event.');
    } finally {
      setBusyAction(false);
    }
  };

  const executeEmailAction = async () => {
    if (!confirmMailMode) return;
    setBusyAction(true);
    setError(null);
    setNotice(null);
    try {
      const endpoint =
        confirmMailMode === 'send' ? '/api/workspace/gmail/send' : '/api/workspace/gmail/draft';
      await apiRequest(endpoint, {
        method: 'POST',
        body: {
          to: mailTo.trim(),
          subject: mailSubject.trim(),
          body: mailBody.trim(),
        },
      });
      setNotice(
        confirmMailMode === 'send'
          ? `Email sent via Gmail to ${mailTo.trim()}.`
          : `Gmail draft saved for ${mailTo.trim()}.`
      );
      setConfirmMailMode(null);
      setMailTo('');
      setMailSubject('');
      setMailBody('');
      onDataMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gmail operation failed.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleSummarizeDriveFile = async (file: DriveFile) => {
    setSummarizingId(file.id);
    setError(null);
    try {
      const res = await apiRequest<{ file: { name: string }; summary: string }>(
        '/api/workspace/drive/summarize',
        {
          method: 'POST',
          body: { fileId: file.id },
        }
      );
      setDriveSummary({ name: res.file.name, summary: res.summary });
      onDataMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to summarize this Google Drive file.');
    } finally {
      setSummarizingId(null);
    }
  };

  return (
    <div className="h-full overflow-y-auto px-4 sm:px-6 py-6">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
              Google Workspace
            </h1>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Connect Google Calendar, Gmail, and Google Drive with least-privilege permissions and explicit confirmation before sending or creating.
            </p>
          </div>

          {connected && (
            <div className="flex items-center gap-3">
              <span className="text-xs text-slate-600 dark:text-slate-300">
                Connected{googleEmail ? ` · ${googleEmail}` : ''}
              </span>
              <button
                type="button"
                onClick={() => {
                  void onDisconnect();
                }}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                Disconnect
              </button>
            </div>
          )}
        </div>

        {error && (
          <div className="flex items-center gap-2.5 rounded-xl border border-red-500/30 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-xs text-red-700 dark:text-red-300">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {notice && (
          <div className="flex items-center gap-2.5 rounded-xl border border-emerald-500/30 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-3 text-xs text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        {!connected ? (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#101726] p-8 space-y-6">
            <div className="max-w-xl space-y-2">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Authorize Google Workspace
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Google Calendar, Gmail, and Google Drive remain inactive until you connect your Google account. Once connected, both this hub and the JARVIS chat agent can access your authorized Workspace tools.
              </p>
            </div>

            <div className="grid sm:grid-cols-3 gap-4 text-xs border-y border-slate-200 dark:border-slate-800 py-4">
              <div>
                <p className="font-semibold text-slate-900 dark:text-slate-100">Google Calendar</p>
                <p className="mt-1 text-slate-500 dark:text-slate-400">
                  Read upcoming events and schedule new meetings after your approval.
                </p>
              </div>
              <div>
                <p className="font-semibold text-slate-900 dark:text-slate-100">Gmail</p>
                <p className="mt-1 text-slate-500 dark:text-slate-400">
                  Save composed drafts or send approved emails directly from your mailbox.
                </p>
              </div>
              <div>
                <p className="font-semibold text-slate-900 dark:text-slate-100">Google Drive</p>
                <p className="mt-1 text-slate-500 dark:text-slate-400">
                  Read-only access to browse and summarize authorized Docs, Sheets, and text files.
                </p>
              </div>
            </div>

            <GoogleSignInButton
              label="Connect Google Workspace"
              loading={connecting}
              onClick={() => {
                void onConnect();
              }}
            />
          </div>
        ) : (
          <div className="space-y-6">
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-900 w-fit">
              <button
                type="button"
                onClick={() => setTab('calendar')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  tab === 'calendar'
                    ? 'bg-white dark:bg-[#1a2438] text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Calendar className="h-3.5 w-3.5" />
                <span>Calendar</span>
              </button>
              <button
                type="button"
                onClick={() => setTab('gmail')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  tab === 'gmail'
                    ? 'bg-white dark:bg-[#1a2438] text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Mail className="h-3.5 w-3.5" />
                <span>Gmail</span>
              </button>
              <button
                type="button"
                onClick={() => setTab('drive')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  tab === 'drive'
                    ? 'bg-white dark:bg-[#1a2438] text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <FolderOpen className="h-3.5 w-3.5" />
                <span>Google Drive</span>
              </button>
            </div>

            {tab === 'calendar' && (
              <div className="grid lg:grid-cols-12 gap-6 items-start">
                <section className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#101726] p-5">
                  <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Upcoming Events
                    </h2>
                    <button
                      type="button"
                      onClick={() => {
                        void loadCalendarEvents();
                      }}
                      className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900 dark:hover:text-slate-100"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${loadingEvents ? 'animate-spin' : ''}`} />
                      <span>Refresh</span>
                    </button>
                  </div>

                  {loadingEvents ? (
                    <p className="py-8 text-center text-xs text-slate-400">
                      Loading Google Calendar...
                    </p>
                  ) : events.length === 0 ? (
                    <p className="py-8 text-center text-xs text-slate-400">
                      No upcoming events found on your primary calendar.
                    </p>
                  ) : (
                    <ul className="divide-y divide-slate-200 dark:divide-slate-800/80">
                      {events.map((ev) => (
                        <li key={ev.id} className="py-3 flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                              {ev.summary}
                            </p>
                            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                              {ev.start ? new Date(ev.start).toLocaleString() : 'All day'}
                              {ev.location ? ` · ${ev.location}` : ''}
                            </p>
                          </div>
                          {ev.htmlLink && (
                            <a
                              href={ev.htmlLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-xs text-sky-600 dark:text-sky-400 hover:underline inline-flex items-center gap-1 shrink-0"
                            >
                              <span>Open</span>
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (evSummary.trim() && evStart && evEnd) setConfirmEventModal(true);
                  }}
                  className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#101726] p-5 space-y-3.5"
                >
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Schedule Event
                  </h2>
                  <input
                    type="text"
                    required
                    value={evSummary}
                    onChange={(e) => setEvSummary(e.target.value)}
                    placeholder="Event title"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/60 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
                  />
                  <div>
                    <label className="block text-xs text-slate-500 mb-1">Start</label>
                    <input
                      type="datetime-local"
                      required
                      value={evStart}
                      onChange={(e) => setEvStart(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/60 px-3 py-2 text-xs focus:border-sky-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-500 mb-1">End</label>
                    <input
                      type="datetime-local"
                      required
                      value={evEnd}
                      onChange={(e) => setEvEnd(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/60 px-3 py-2 text-xs focus:border-sky-500 focus:outline-none"
                    />
                  </div>
                  <input
                    type="text"
                    value={evLocation}
                    onChange={(e) => setEvLocation(e.target.value)}
                    placeholder="Location or video call link (optional)"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/60 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="w-full rounded-lg bg-sky-600 hover:bg-sky-500 py-2 text-xs font-medium text-white transition-colors"
                  >
                    Review & Create Event
                  </button>
                </form>
              </div>
            )}

            {tab === 'gmail' && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#101726] p-6 max-w-2xl space-y-4">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Compose Gmail Message
                </h2>
                <input
                  type="email"
                  required
                  value={mailTo}
                  onChange={(e) => setMailTo(e.target.value)}
                  placeholder="Recipient email (e.g. colleague@company.com)"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/60 px-3.5 py-2 text-sm focus:border-sky-500 focus:outline-none"
                />
                <input
                  type="text"
                  required
                  value={mailSubject}
                  onChange={(e) => setMailSubject(e.target.value)}
                  placeholder="Subject"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/60 px-3.5 py-2 text-sm focus:border-sky-500 focus:outline-none"
                />
                <textarea
                  rows={6}
                  required
                  value={mailBody}
                  onChange={(e) => setMailBody(e.target.value)}
                  placeholder="Write your email body or ask JARVIS in chat to draft it for you..."
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/60 px-3.5 py-2.5 text-sm focus:border-sky-500 focus:outline-none"
                />
                <div className="flex flex-wrap items-center justify-end gap-3">
                  <button
                    type="button"
                    disabled={!mailTo.trim() || !mailSubject.trim() || !mailBody.trim()}
                    onClick={() => setConfirmMailMode('draft')}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap"
                  >
                    Save Gmail Draft
                  </button>
                  <button
                    type="button"
                    disabled={!mailTo.trim() || !mailSubject.trim() || !mailBody.trim()}
                    onClick={() => setConfirmMailMode('send')}
                    className="rounded-lg bg-sky-600 hover:bg-sky-500 px-4 py-2 text-xs font-medium text-white disabled:opacity-40 whitespace-nowrap"
                  >
                    Review & Send Email
                  </button>
                </div>
              </div>
            )}

            {tab === 'drive' && (
              <div className="space-y-5">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void loadDriveFiles(driveQuery);
                  }}
                  className="flex items-center gap-2 max-w-md"
                >
                  <div className="relative flex-1">
                    <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="search"
                      value={driveQuery}
                      onChange={(e) => setDriveQuery(e.target.value)}
                      placeholder="Search Google Drive filenames..."
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#101726] pl-8 pr-3 py-2 text-xs focus:border-sky-500 focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#101726] px-3.5 py-2 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    Search
                  </button>
                </form>

                {driveSummary && (
                  <div className="rounded-xl border border-sky-500/30 bg-white dark:bg-[#101726] p-5 space-y-2">
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Summary: {driveSummary.name}
                    </p>
                    <div className="jarvis-prose text-sm text-slate-700 dark:text-slate-300">
                      <ReactMarkdown>{driveSummary.summary}</ReactMarkdown>
                    </div>
                  </div>
                )}

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#101726]">
                  {loadingDrive ? (
                    <p className="p-8 text-center text-xs text-slate-400">
                      Loading Google Drive files...
                    </p>
                  ) : driveFiles.length === 0 ? (
                    <p className="p-8 text-center text-xs text-slate-400">
                      No matching files found in Google Drive.
                    </p>
                  ) : (
                    <ul className="divide-y divide-slate-200 dark:divide-slate-800/80">
                      {driveFiles.map((file) => (
                        <li
                          key={file.id}
                          className="px-5 py-3.5 flex items-center justify-between gap-4"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                              {file.name}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                              {file.modifiedTime
                                ? `Modified ${new Date(file.modifiedTime).toLocaleDateString()}`
                                : 'Google Drive file'}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              disabled={summarizingId === file.id}
                              onClick={() => {
                                void handleSummarizeDriveFile(file);
                              }}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
                            >
                              {summarizingId === file.id && (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              )}
                              <span>Summarize</span>
                            </button>
                            {file.webViewLink && (
                              <a
                                href={file.webViewLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label={`Open ${file.name} in Drive`}
                                className="rounded-lg p-1.5 text-slate-400 hover:text-sky-500"
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                              </a>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={confirmEventModal}
        title="Create Google Calendar Event"
        description="Confirm adding this event to your primary Google Calendar."
        details={[
          { label: 'Title', value: evSummary },
          { label: 'Start', value: evStart ? new Date(evStart).toLocaleString() : '' },
          { label: 'End', value: evEnd ? new Date(evEnd).toLocaleString() : '' },
          ...(evLocation ? [{ label: 'Location', value: evLocation }] : []),
        ]}
        confirmLabel="Create Event"
        busy={busyAction}
        onConfirm={() => {
          void executeCreateEvent();
        }}
        onCancel={() => setConfirmEventModal(false)}
      />

      <ConfirmDialog
        open={Boolean(confirmMailMode)}
        title={confirmMailMode === 'send' ? 'Send Email via Gmail' : 'Save Draft to Gmail'}
        description={
          confirmMailMode === 'send'
            ? 'This will immediately send an email from your connected Gmail account.'
            : 'This will save a new draft in your Gmail Drafts folder.'
        }
        details={[
          { label: 'Recipient', value: mailTo },
          { label: 'Subject', value: mailSubject },
        ]}
        confirmLabel={confirmMailMode === 'send' ? 'Send Email' : 'Save Draft'}
        destructive={confirmMailMode === 'send'}
        busy={busyAction}
        onConfirm={() => {
          void executeEmailAction();
        }}
        onCancel={() => setConfirmMailMode(null)}
      />
    </div>
  );
};
