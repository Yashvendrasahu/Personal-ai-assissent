import React, { useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import {
  AlertCircle,
  ArrowUp,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  Loader2,
  Mic,
  MicOff,
  ShieldAlert,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { apiRequest, buildAuthHeaders } from '../services/api.ts';
import type {
  ChatMessage,
  GroundingSource,
  PendingActionItem,
  ToolActionRecord,
  UserPreferences,
} from '../types/assistant.ts';

interface VoiceControlsProps {
  speechInputSupported: boolean;
  speechOutputSupported: boolean;
  isListening: boolean;
  isSpeaking: boolean;
  interimTranscript: string;
  voiceError: string | null;
  clearVoiceError: () => void;
  voiceModeActive: boolean;
  setVoiceModeActive: (active: boolean) => void;
  startListening: () => void;
  stopListening: () => void;
  speak: (text: string) => void;
  stopSpeaking: () => void;
}

interface ChatWorkspaceProps {
  userName: string;
  preferences: UserPreferences;
  conversationId: string | null;
  messages: ChatMessage[];
  loadingMessages: boolean;
  hasOlderMessages: boolean;
  onLoadOlderMessages: () => void;
  googleConnected: boolean;
  voice: VoiceControlsProps;
  onConversationUpdated: (id: string, title?: string) => void;
  onMessagesChange: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
  onDataMutated: () => void;
  pendingVoicePrompt: string | null;
  onConsumeVoicePrompt: () => void;
}

const STARTER_PROMPTS = [
  {
    title: 'Schedule a reminder',
    prompt: 'Remind me tomorrow at 9:00 AM to review my study notes and project roadmap.',
  },
  {
    title: 'Plan study tasks',
    prompt: 'Create a high-priority study task to practice system design concepts this week.',
  },
  {
    title: 'Search current web info',
    prompt: 'Search the web for the latest major breakthroughs in renewable battery storage.',
  },
  {
    title: 'Ask in Hindi or English',
    prompt: 'नमस्ते JARVIS, आज के लिए एक productive study schedule बनाने में मेरी मदद करो।',
  },
];

export const ChatWorkspace: React.FC<ChatWorkspaceProps> = ({
  userName,
  preferences,
  conversationId,
  messages,
  loadingMessages,
  hasOlderMessages,
  onLoadOlderMessages,
  googleConnected,
  voice,
  onConversationUpdated,
  onMessagesChange,
  onDataMutated,
  pendingVoicePrompt,
  onConsumeVoicePrompt,
}) => {
  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [liveStatus, setLiveStatus] = useState<string | null>(null);
  const [liveStreamText, setLiveStreamText] = useState('');
  const [liveToolActions, setLiveToolActions] = useState<ToolActionRecord[]>([]);
  const [pendingActions, setPendingActions] = useState<PendingActionItem[]>([]);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [chatError, setChatError] = useState<string | null>(null);

  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, liveStreamText, liveToolActions, pendingActions]);

  // Load any still-open pending confirmation actions
  useEffect(() => {
    let active = true;
    apiRequest<{ actions: PendingActionItem[] }>('/api/chat/pending-actions')
      .then((res) => {
        if (active) setPendingActions(res.actions || []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [conversationId]);

  const sendMessage = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed || isStreaming) return;

    setChatError(null);
    setInput('');
    setIsStreaming(true);
    setLiveStatus('Connecting...');
    setLiveStreamText('');
    setLiveToolActions([]);

    const optimisticUserMsg: ChatMessage = {
      role: 'user',
      content: trimmed,
      createdAt: new Date().toISOString(),
    };
    onMessagesChange((prev) => [...prev, optimisticUserMsg]);

    let accumulatedText = '';
    const collectedTools: ToolActionRecord[] = [];
    let activeConvId = conversationId;
    let convTitle: string | undefined;

    try {
      const response = await fetch('/api/chat/stream', {
        method: 'POST',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          conversationId: conversationId || undefined,
          message: trimmed,
        }),
      });

      if (!response.ok || !response.body) {
        const errPayload = await response.json().catch(() => ({}));
        throw new Error(
          errPayload.error || 'Unable to send message right now. Please try again.'
        );
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let finalSources: GroundingSource[] = [];
      let finalLatency: number | undefined;

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const rawEvents = buffer.split('\n\n');
        buffer = rawEvents.pop() || '';

        for (const rawEvent of rawEvents) {
          const lines = rawEvent.split('\n');
          let eventName = 'message';
          let dataLine = '';
          for (const line of lines) {
            if (line.startsWith('event:')) eventName = line.slice(6).trim();
            if (line.startsWith('data:')) dataLine += line.slice(5).trim();
          }
          if (!dataLine) continue;

          let parsed: Record<string, unknown>;
          try {
            parsed = JSON.parse(dataLine);
          } catch {
            continue;
          }

          if (eventName === 'conversation') {
            activeConvId = String(parsed.conversationId || '');
            convTitle = typeof parsed.title === 'string' ? parsed.title : undefined;
            if (activeConvId) {
              onConversationUpdated(activeConvId, convTitle);
            }
          } else if (eventName === 'status') {
            setLiveStatus(String(parsed.status || 'Working...'));
          } else if (eventName === 'tool_result') {
            const action = parsed as unknown as ToolActionRecord;
            collectedTools.push(action);
            setLiveToolActions([...collectedTools]);
          } else if (eventName === 'confirmation_required') {
            const pending = parsed as unknown as PendingActionItem;
            setPendingActions((prev) => {
              if (prev.some((a) => a.id === pending.id)) return prev;
              return [{ ...pending, status: 'pending' }, ...prev];
            });
          } else if (eventName === 'token') {
            const chunkText = String(parsed.text || '');
            accumulatedText += chunkText;
            setLiveStatus(null);
            setLiveStreamText(accumulatedText);
          } else if (eventName === 'done') {
            finalSources = (parsed.groundingSources as GroundingSource[]) || [];
            finalLatency =
              typeof parsed.responseTimeMs === 'number' ? parsed.responseTimeMs : undefined;
            if (typeof parsed.conversationId === 'string') {
              activeConvId = parsed.conversationId;
            }
          } else if (eventName === 'error') {
            throw new Error(String(parsed.error || 'Assistant response failed.'));
          }
        }
      }

      const assistantMsg: ChatMessage = {
        role: 'assistant',
        content: accumulatedText || 'Done.',
        toolActions: collectedTools,
        groundingSources: finalSources,
        responseTimeMs: finalLatency,
        createdAt: new Date().toISOString(),
      };

      onMessagesChange((prev) => [...prev, assistantMsg]);
      setLiveStreamText('');
      setLiveToolActions([]);
      setLiveStatus(null);

      if (activeConvId) {
        onConversationUpdated(activeConvId, convTitle);
      }
      if (collectedTools.length > 0) {
        onDataMutated();
      }
      if ((preferences.autoSpeak || voice.voiceModeActive) && assistantMsg.content) {
        voice.speak(assistantMsg.content);
      }
    } catch (err) {
      setChatError(
        err instanceof Error ? err.message : 'Unable to complete request. Please try again.'
      );
      setLiveStreamText('');
      setLiveToolActions([]);
      setLiveStatus(null);
    } finally {
      setIsStreaming(false);
    }
  };

  // Automatically submit transcripts captured via voice recognition
  useEffect(() => {
    if (pendingVoicePrompt && !isStreaming) {
      const promptToRun = pendingVoicePrompt;
      onConsumeVoicePrompt();
      void sendMessage(promptToRun);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingVoicePrompt]);

  const handleActionDecision = async (action: PendingActionItem, decision: 'confirm' | 'cancel') => {
    setActionBusyId(action.id);
    setChatError(null);
    try {
      const endpoint =
        decision === 'confirm'
          ? `/api/chat/actions/${action.id}/confirm`
          : `/api/chat/actions/${action.id}/cancel`;

      const res = await apiRequest<{ ok: boolean; status: string; summary?: string }>(endpoint, {
        method: 'POST',
      });

      setPendingActions((prev) =>
        prev.map((item) =>
          item.id === action.id
            ? {
                ...item,
                status: decision === 'confirm' ? 'executed' : 'rejected',
                resultSummary:
                  res.summary ||
                  (decision === 'confirm' ? 'Completed successfully.' : 'Action cancelled.'),
              }
            : item
        )
      );

      if (decision === 'confirm') {
        onDataMutated();
      }
    } catch (err) {
      setChatError(
        err instanceof Error ? err.message : 'Unable to process confirmation right now.'
      );
    } finally {
      setActionBusyId(null);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendMessage(input);
    }
  };

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* Voice Conversation Mode Bar */}
      {voice.voiceModeActive && (
        <div className="border-b border-slate-200 dark:border-slate-800/80 bg-slate-50 dark:bg-[#0d1424] px-6 py-4">
          <div className="max-w-3xl mx-auto flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={voice.isListening ? voice.stopListening : voice.startListening}
                className={`relative flex h-12 w-12 items-center justify-center rounded-full transition-colors ${
                  voice.isListening
                    ? 'bg-sky-600 text-white'
                    : 'bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-sky-600 hover:text-white'
                }`}
                aria-label={voice.isListening ? 'Stop listening' : 'Start listening'}
              >
                {voice.isListening ? <Mic className="h-5 w-5" /> : <MicOff className="h-5 w-5" />}
              </button>
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {voice.isListening
                    ? 'Listening...'
                    : voice.isSpeaking
                    ? 'JARVIS is speaking'
                    : 'Voice Conversation Ready'}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {voice.interimTranscript ||
                    (preferences.language === 'hi'
                      ? 'Hindi (hi-IN) voice active · Tap microphone to speak'
                      : 'English (en-US) voice active · Tap microphone to speak')}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {voice.isSpeaking && (
                <button
                  type="button"
                  onClick={voice.stopSpeaking}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  <VolumeX className="h-3.5 w-3.5" />
                  <span>Stop Audio</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  voice.stopListening();
                  voice.stopSpeaking();
                  voice.setVoiceModeActive(false);
                }}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                Exit Voice Mode
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Message Stream */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6">
        <div className="max-w-3xl mx-auto space-y-6">
          {hasOlderMessages && (
            <div className="text-center">
              <button
                type="button"
                onClick={onLoadOlderMessages}
                className="rounded-lg border border-slate-200 dark:border-slate-800 px-3.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                Load earlier messages
              </button>
            </div>
          )}

          {loadingMessages ? (
            <div className="space-y-4 py-8">
              <div className="h-14 rounded-xl bg-slate-200/60 dark:bg-slate-800/40 animate-pulse" />
              <div className="h-24 rounded-xl bg-slate-200/60 dark:bg-slate-800/40 animate-pulse" />
            </div>
          ) : messages.length === 0 && !isStreaming ? (
            <div className="py-10 sm:py-16 space-y-8">
              <div className="space-y-2.5">
                <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
                  Good to see you, {userName.split(' ')[0]}.
                </h1>
                <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 max-w-xl leading-relaxed">
                  Ask technical questions, create reminders and study tasks, analyze uploaded files, or manage Google Workspace with confirmation before every sensitive action.
                </p>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 pt-1">
                  <span>{preferences.language === 'hi' ? 'Hindi & English' : 'English & Hindi'}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {googleConnected ? 'Google Workspace connected' : 'Google Workspace optional'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {voice.speechInputSupported ? 'Voice input ready' : 'Keyboard input ready'}
                  </span>
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                {STARTER_PROMPTS.map((item) => (
                  <button
                    key={item.title}
                    type="button"
                    onClick={() => {
                      void sendMessage(item.prompt);
                    }}
                    className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#101726] p-4 hover:border-sky-500/50 transition-colors"
                  >
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      {item.title}
                    </p>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                      {item.prompt}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg, idx) => (
              <div
                key={msg._id || `${msg.createdAt}-${idx}`}
                className={
                  msg.role === 'user'
                    ? 'flex justify-end'
                    : 'flex flex-col items-start space-y-2.5'
                }
              >
                {msg.role === 'user' ? (
                  <div className="max-w-[85%] rounded-2xl rounded-br-md bg-sky-600 text-white px-4 py-3 text-sm leading-relaxed">
                    <p className="whitespace-pre-wrap">{msg.content}</p>
                  </div>
                ) : (
                  <div className="w-full space-y-3">
                    {msg.toolActions && msg.toolActions.length > 0 && (
                      <div className="divide-y divide-slate-200 dark:divide-slate-800/80 rounded-lg border border-slate-200 dark:border-slate-800/80 bg-slate-50/70 dark:bg-[#0e1524] text-xs">
                        {msg.toolActions.map((act, tIdx) => (
                          <div
                            key={`${act.toolName}-${tIdx}`}
                            className="flex items-start justify-between gap-3 px-3.5 py-2.5"
                          >
                            <div className="min-w-0">
                              <span className="font-medium text-slate-800 dark:text-slate-200">
                                {act.label}
                              </span>
                              <span className="mx-1.5 text-slate-400">·</span>
                              <span className="text-slate-600 dark:text-slate-400">
                                {act.summary}
                              </span>
                            </div>
                            <span
                              className={`shrink-0 font-medium ${
                                act.status === 'completed'
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : act.status === 'pending_confirmation'
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-red-600 dark:text-red-400'
                              }`}
                            >
                              {act.status === 'completed'
                                ? 'Done'
                                : act.status === 'pending_confirmation'
                                ? 'Needs Approval'
                                : 'Failed'}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="jarvis-prose text-sm sm:text-[15px] text-slate-800 dark:text-slate-200">
                      <ReactMarkdown>{msg.content}</ReactMarkdown>
                    </div>

                    {msg.groundingSources && msg.groundingSources.length > 0 && (
                      <div className="pt-1 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-medium text-slate-600 dark:text-slate-300">
                          Sources:
                        </span>
                        {msg.groundingSources.map((src) => (
                          <a
                            key={src.uri}
                            href={src.uri}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-sky-600 dark:text-sky-400 hover:underline max-w-[240px] truncate"
                          >
                            <span className="truncate">{src.title}</span>
                            <ExternalLink className="h-3 w-3 shrink-0" />
                          </a>
                        ))}
                      </div>
                    )}

                    <div className="flex items-center gap-3 text-xs text-slate-400 tabular-nums">
                      {typeof msg.responseTimeMs === 'number' && (
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          {(msg.responseTimeMs / 1000).toFixed(2)}s
                        </span>
                      )}
                      {voice.speechOutputSupported && (
                        <button
                          type="button"
                          onClick={() =>
                            voice.isSpeaking ? voice.stopSpeaking() : voice.speak(msg.content)
                          }
                          className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400 hover:text-sky-600 dark:hover:text-sky-400 transition-colors"
                        >
                          {voice.isSpeaking ? (
                            <>
                              <VolumeX className="h-3.5 w-3.5" />
                              <span>Stop</span>
                            </>
                          ) : (
                            <>
                              <Volume2 className="h-3.5 w-3.5" />
                              <span>Read aloud</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            ))
          )}

          {/* Live Streaming Assistant Turn */}
          {isStreaming && (
            <div className="space-y-3">
              {liveToolActions.length > 0 && (
                <div className="divide-y divide-slate-200 dark:divide-slate-800/80 rounded-lg border border-slate-200 dark:border-slate-800/80 bg-slate-50/70 dark:bg-[#0e1524] text-xs">
                  {liveToolActions.map((act, idx) => (
                    <div key={`${act.toolName}-${idx}`} className="px-3.5 py-2.5 flex justify-between gap-3">
                      <span>
                        <strong className="font-medium text-slate-800 dark:text-slate-200">
                          {act.label}
                        </strong>{' '}
                        <span className="text-slate-500 dark:text-slate-400">· {act.summary}</span>
                      </span>
                      <span className="text-sky-600 dark:text-sky-400 shrink-0">
                        {act.status === 'pending_confirmation' ? 'Needs Approval' : 'Done'}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {liveStatus && (
                <div className="inline-flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-500" />
                  <span>{liveStatus}</span>
                </div>
              )}

              {liveStreamText && (
                <div className="jarvis-prose text-sm sm:text-[15px] text-slate-800 dark:text-slate-200">
                  <ReactMarkdown>{liveStreamText}</ReactMarkdown>
                </div>
              )}
            </div>
          )}

          {/* Interactive Sensitive Action Confirmation Cards */}
          {pendingActions.length > 0 && (
            <div className="space-y-3 pt-2">
              {pendingActions.map((action) => {
                const isPending = !action.status || action.status === 'pending';
                return (
                  <div
                    key={action.id}
                    className="rounded-xl border border-amber-500/35 bg-white dark:bg-[#101726] p-4 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-2.5">
                        <ShieldAlert className="h-4 w-4 text-amber-500 shrink-0 mt-0.5" />
                        <div>
                          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {action.title}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                            {action.description}
                          </p>
                        </div>
                      </div>

                      {!isPending && (
                        <span
                          className={`inline-flex items-center gap-1 text-xs font-medium shrink-0 ${
                            action.status === 'executed'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {action.status === 'executed' ? (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          ) : (
                            <X className="h-3.5 w-3.5" />
                          )}
                          <span>
                            {action.status === 'executed' ? 'Completed' : 'Cancelled'}
                          </span>
                        </span>
                      )}
                    </div>

                    {typeof action.payload?.body === 'string' && (
                      <pre className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 p-3 text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap font-sans max-h-40 overflow-y-auto">
                        {action.payload.body}
                      </pre>
                    )}

                    {action.resultSummary && (
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        {action.resultSummary}
                      </p>
                    )}

                    {isPending && (
                      <div className="flex items-center justify-end gap-2.5 pt-1">
                        <button
                          type="button"
                          disabled={actionBusyId === action.id}
                          onClick={() => {
                            void handleActionDecision(action, 'cancel');
                          }}
                          className="rounded-lg border border-slate-200 dark:border-slate-700 px-3.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={actionBusyId === action.id}
                          onClick={() => {
                            void handleActionDecision(action, 'confirm');
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 px-3.5 py-1.5 text-xs font-medium text-white transition-colors disabled:opacity-50 whitespace-nowrap"
                        >
                          <Check className="h-3.5 w-3.5" />
                          <span>
                            {actionBusyId === action.id ? 'Executing...' : 'Approve & Run'}
                          </span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Error Alerts */}
          {(chatError || voice.voiceError) && (
            <div
              role="alert"
              className="flex items-start justify-between gap-3 rounded-xl border border-red-500/30 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-xs text-red-700 dark:text-red-300"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{chatError || voice.voiceError}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setChatError(null);
                  voice.clearVoiceError();
                }}
                aria-label="Dismiss error"
                className="text-red-500 hover:opacity-80"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          <div ref={scrollEndRef} />
        </div>
      </div>

      {/* Composer Bar */}
      <div className="border-t border-slate-200 dark:border-slate-800/80 bg-[#f8fafc] dark:bg-[#090d16] px-4 sm:px-6 py-3.5">
        <div className="max-w-3xl mx-auto">
          <div className="flex items-end gap-2 rounded-xl border border-slate-300 dark:border-slate-700/90 bg-white dark:bg-[#101726] p-2 focus-within:border-sky-500 transition-colors">
            <button
              type="button"
              onClick={voice.isListening ? voice.stopListening : voice.startListening}
              aria-label={voice.isListening ? 'Stop voice capture' : 'Start voice capture'}
              title={
                voice.speechInputSupported
                  ? voice.isListening
                    ? 'Stop listening'
                    : 'Speak a command'
                  : 'Voice input unsupported in this browser'
              }
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg transition-colors ${
                voice.isListening
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {voice.isListening ? <Mic className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </button>

            <textarea
              ref={textareaRef}
              rows={1}
              value={voice.isListening && voice.interimTranscript ? voice.interimTranscript : input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={isStreaming}
              placeholder={
                preferences.language === 'hi'
                  ? 'JARVIS से कुछ भी पूछें (English या हिन्दी)...'
                  : 'Ask JARVIS anything, create reminders, search documents, or draft an email...'
              }
              className="flex-1 max-h-36 min-h-[40px] resize-none bg-transparent px-2 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
            />

            <button
              type="button"
              disabled={isStreaming || !input.trim()}
              onClick={() => {
                void sendMessage(input);
              }}
              aria-label="Send message"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-sky-600 text-white hover:bg-sky-500 transition-colors disabled:opacity-40"
            >
              {isStreaming ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ArrowUp className="h-4 w-4" />
              )}
            </button>
          </div>
          <p className="mt-2 text-center text-[11px] text-slate-400">
            Sensitive actions always request your confirmation before running.
          </p>
        </div>
      </div>
    </div>
  );
};
