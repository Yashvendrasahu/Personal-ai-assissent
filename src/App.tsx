import { useCallback, useEffect, useState } from 'react';
import { Menu, Mic, Moon, Sun } from 'lucide-react';
import { apiRequest, setSessionToken } from './services/api.ts';
import {
  connectGoogleWorkspace,
  disconnectGoogleWorkspace,
  initGoogleWorkspaceAuth,
} from './services/googleAuth.ts';
import { useVoiceAssistant } from './hooks/useVoiceAssistant.ts';
import type {
  AppView,
  ChatMessage,
  ConversationSummary,
  SystemHealth,
  UserPreferences,
  UserProfile,
} from './types/assistant.ts';
import { AuthScreen } from './components/AuthScreen.tsx';
import { Sidebar } from './components/Sidebar.tsx';
import { ChatWorkspace } from './components/ChatWorkspace.tsx';
import { ProductivityDashboard } from './components/ProductivityDashboard.tsx';
import { TasksRemindersPanel } from './components/TasksRemindersPanel.tsx';
import { MemoryVaultPanel } from './components/MemoryVaultPanel.tsx';
import { DocumentsPanel } from './components/DocumentsPanel.tsx';
import { GoogleWorkspacePanel } from './components/GoogleWorkspacePanel.tsx';
import { SettingsPanel } from './components/SettingsPanel.tsx';
import { ConfirmDialog } from './components/ConfirmDialog.tsx';
import { OfflineIndicator } from './components/PWAControls.tsx';

const VIEW_TITLES: Record<AppView, string> = {
  assistant: 'Assistant',
  dashboard: 'Dashboard',
  tasks: 'Tasks & Reminders',
  memory: 'Personal Memory',
  documents: 'Document Intelligence',
  workspace: 'Google Workspace',
  settings: 'Settings',
};

export default function App() {
  const [health, setHealth] = useState<SystemHealth | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');

  const [activeView, setActiveView] = useState<AppView>('assistant');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Conversations & active thread state
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [conversationPage, setConversationPage] = useState(1);
  const [hasMoreConversations, setHasMoreConversations] = useState(false);
  const [conversationSearch, setConversationSearch] = useState('');
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [activeConversationTitle, setActiveConversationTitle] = useState<string>('New Conversation');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [messagePage, setMessagePage] = useState(1);
  const [hasOlderMessages, setHasOlderMessages] = useState(false);
  const [loadingMessages, setLoadingMessages] = useState(false);

  // Conversation delete confirmation
  const [deleteConvTarget, setDeleteConvTarget] = useState<ConversationSummary | null>(null);
  const [deleteConvBusy, setDeleteConvBusy] = useState(false);

  // Google Workspace state
  const [googleConnected, setGoogleConnected] = useState(false);
  const [googleEmail, setGoogleEmail] = useState<string | null>(null);
  const [googleConnecting, setGoogleConnecting] = useState(false);

  // Cross-panel refresh counter whenever tools or panels mutate DB records
  const [refreshSignal, setRefreshSignal] = useState(0);
  const [pendingVoicePrompt, setPendingVoicePrompt] = useState<string | null>(null);

  const bumpRefresh = useCallback(() => {
    setRefreshSignal((n) => n + 1);
  }, []);

  // Sync Tailwind dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  const loadHealth = useCallback(async () => {
    try {
      const res = await fetch('/api/health');
      if (res.ok) {
        const data = (await res.json()) as SystemHealth;
        setHealth(data);
      }
    } catch {
      // Offline or starting up
    }
  }, []);

  useEffect(() => {
    void loadHealth();
  }, [loadHealth]);

  useEffect(() => {
    const unsubscribe = initGoogleWorkspaceAuth(
      (gUser) => {
        setGoogleConnected(true);
        setGoogleEmail(gUser.email);
      },
      () => {
        setGoogleConnected(false);
        setGoogleEmail(null);
      }
    );
    return unsubscribe;
  }, []);

  const voice = useVoiceAssistant({
    language: user?.preferences.language || 'en',
    voiceRate: user?.preferences.voiceRate || 1.0,
    onFinalTranscript: (spokenText) => {
      setActiveView('assistant');
      setPendingVoicePrompt(spokenText);
    },
  });

  const loadConversations = useCallback(
    async (page = 1, append = false) => {
      if (!user) return;
      try {
        const params = new URLSearchParams({ page: String(page), limit: '25' });
        if (conversationSearch.trim()) params.set('q', conversationSearch.trim());
        const res = await apiRequest<{
          conversations: ConversationSummary[];
          pagination: { hasMore: boolean };
        }>(`/api/conversations?${params.toString()}`);

        setConversations((prev) =>
          append ? [...prev, ...(res.conversations || [])] : res.conversations || []
        );
        setConversationPage(page);
        setHasMoreConversations(Boolean(res.pagination?.hasMore));
      } catch {
        // Handled silently if session expired
      }
    },
    [user, conversationSearch]
  );

  useEffect(() => {
    if (user) {
      void loadConversations(1, false);
    }
  }, [user, loadConversations]);

  const openConversation = useCallback(async (id: string, page = 1, prepend = false) => {
    setLoadingMessages(!prepend);
    try {
      const res = await apiRequest<{
        conversation: { _id: string; title: string; messages: ChatMessage[] };
        pagination: { hasOlder: boolean };
      }>(`/api/conversations/${id}?page=${page}&limit=40`);

      setActiveConversationId(res.conversation._id);
      setActiveConversationTitle(res.conversation.title);
      setMessagePage(page);
      setHasOlderMessages(Boolean(res.pagination?.hasOlder));
      setMessages((prev) =>
        prepend ? [...res.conversation.messages, ...prev] : res.conversation.messages
      );
    } catch {
      // Ignore if removed
    } finally {
      setLoadingMessages(false);
    }
  }, []);

  const handleNewConversation = () => {
    setActiveConversationId(null);
    setActiveConversationTitle('New Conversation');
    setMessages([]);
    setMessagePage(1);
    setHasOlderMessages(false);
    setActiveView('assistant');
  };

  const handleRenameConversation = async (id: string, title: string) => {
    await apiRequest(`/api/conversations/${id}`, {
      method: 'PATCH',
      body: { title },
    });
    if (activeConversationId === id) {
      setActiveConversationTitle(title);
    }
    await loadConversations(1, false);
  };

  const handleConfirmDeleteConversation = async () => {
    if (!deleteConvTarget) return;
    setDeleteConvBusy(true);
    try {
      await apiRequest(`/api/conversations/${deleteConvTarget._id}`, {
        method: 'DELETE',
      });
      if (activeConversationId === deleteConvTarget._id) {
        handleNewConversation();
      }
      setDeleteConvTarget(null);
      await loadConversations(1, false);
      bumpRefresh();
    } finally {
      setDeleteConvBusy(false);
    }
  };

  const handleUpdatePreferences = async (partial: Partial<UserPreferences>) => {
    if (partial.theme) setTheme(partial.theme);
    if (!user) return;
    const res = await apiRequest<{ user: UserProfile }>('/api/auth/preferences', {
      method: 'PATCH',
      body: partial,
    });
    setUser(res.user);
    setTheme(res.user.preferences.theme);
  };

  const handleToggleTheme = () => {
    const nextTheme = theme === 'dark' ? 'light' : 'dark';
    setTheme(nextTheme);
    if (user) {
      void handleUpdatePreferences({ theme: nextTheme });
    }
  };

  const handleConnectGoogle = async () => {
    setGoogleConnecting(true);
    try {
      const result = await connectGoogleWorkspace();
      setGoogleConnected(true);
      setGoogleEmail(result.email);
    } finally {
      setGoogleConnecting(false);
    }
  };

  const handleDisconnectGoogle = async () => {
    await disconnectGoogleWorkspace();
    setGoogleConnected(false);
    setGoogleEmail(null);
  };

  const handleSignOut = async () => {
    voice.stopListening();
    voice.stopSpeaking();
    setSessionToken(null);
    await disconnectGoogleWorkspace();
    setGoogleConnected(false);
    setGoogleEmail(null);
    setUser(null);
    setConversations([]);
    setMessages([]);
    setActiveConversationId(null);
  };

  if (!user) {
    return (
      <>
        <AuthScreen
          health={health}
          theme={theme}
          onToggleTheme={handleToggleTheme}
          onRetryHealth={() => {
            void loadHealth();
          }}
          onAuthenticated={(signedInUser, gEmail) => {
            setUser(signedInUser);
            setTheme(signedInUser.preferences.theme || 'dark');
            if (gEmail) {
              setGoogleConnected(true);
              setGoogleEmail(gEmail);
            }
          }}
        />
        <OfflineIndicator />
      </>
    );
  }

  return (
    <div className="h-screen flex overflow-hidden bg-[#f8fafc] dark:bg-[#090d16] text-slate-900 dark:text-slate-100">
      <Sidebar
        openMobile={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        activeView={activeView}
        onSelectView={setActiveView}
        user={user}
        conversations={conversations}
        activeConversationId={activeConversationId}
        conversationSearch={conversationSearch}
        onSearchChange={setConversationSearch}
        hasMoreConversations={hasMoreConversations}
        onLoadMoreConversations={() => {
          void loadConversations(conversationPage + 1, true);
        }}
        onNewConversation={handleNewConversation}
        onSelectConversation={(id) => {
          void openConversation(id, 1, false);
        }}
        onRenameConversation={handleRenameConversation}
        onRequestDeleteConversation={(conv) => setDeleteConvTarget(conv)}
        onSignOut={() => {
          void handleSignOut();
        }}
      />

      <div className="flex-1 flex flex-col min-w-0 h-full">
        {/* Clean Workspace Top Bar */}
        <header className="h-14 shrink-0 flex items-center justify-between gap-4 px-4 sm:px-6 border-b border-slate-200 dark:border-slate-800/80 bg-white/80 dark:bg-[#090d16]/90 backdrop-blur-xs">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden rounded-lg p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
            >
              <Menu className="h-4 w-4" />
            </button>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
              {activeView === 'assistant'
                ? activeConversationTitle
                : VIEW_TITLES[activeView]}
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setActiveView('assistant');
                const next = !voice.voiceModeActive;
                voice.setVoiceModeActive(next);
                if (next && voice.speechInputSupported) {
                  voice.startListening();
                } else {
                  voice.stopListening();
                }
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                voice.voiceModeActive
                  ? 'border-sky-500 bg-sky-600 text-white'
                  : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Mic className="h-3.5 w-3.5" />
              <span>{voice.voiceModeActive ? 'Voice Active' : 'Voice Mode'}</span>
            </button>

            <button
              type="button"
              onClick={handleToggleTheme}
              aria-label="Toggle color theme"
              className="rounded-lg border border-slate-200 dark:border-slate-800 p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </header>

        {/* Main Active View */}
        <main className="flex-1 min-h-0 overflow-hidden">
          {activeView === 'assistant' && (
            <ChatWorkspace
              userName={user.name}
              preferences={user.preferences}
              conversationId={activeConversationId}
              messages={messages}
              loadingMessages={loadingMessages}
              hasOlderMessages={hasOlderMessages}
              onLoadOlderMessages={() => {
                if (activeConversationId) {
                  void openConversation(activeConversationId, messagePage + 1, true);
                }
              }}
              googleConnected={googleConnected}
              voice={voice}
              onConversationUpdated={(id, title) => {
                setActiveConversationId(id);
                if (title) setActiveConversationTitle(title);
                void loadConversations(1, false);
              }}
              onMessagesChange={setMessages}
              onDataMutated={bumpRefresh}
              pendingVoicePrompt={pendingVoicePrompt}
              onConsumeVoicePrompt={() => setPendingVoicePrompt(null)}
            />
          )}

          {activeView === 'dashboard' && (
            <ProductivityDashboard
              refreshSignal={refreshSignal}
              onOpenConversation={(id) => {
                void openConversation(id, 1, false);
                setActiveView('assistant');
              }}
              onNavigate={setActiveView}
            />
          )}

          {activeView === 'tasks' && (
            <TasksRemindersPanel
              refreshSignal={refreshSignal}
              onDataMutated={bumpRefresh}
            />
          )}

          {activeView === 'memory' && (
            <MemoryVaultPanel
              refreshSignal={refreshSignal}
              onDataMutated={bumpRefresh}
            />
          )}

          {activeView === 'documents' && (
            <DocumentsPanel
              refreshSignal={refreshSignal}
              onDataMutated={bumpRefresh}
            />
          )}

          {activeView === 'workspace' && (
            <GoogleWorkspacePanel
              connected={googleConnected}
              googleEmail={googleEmail}
              connecting={googleConnecting}
              onConnect={handleConnectGoogle}
              onDisconnect={handleDisconnectGoogle}
              onDataMutated={bumpRefresh}
            />
          )}

          {activeView === 'settings' && (
            <SettingsPanel
              user={user}
              speechInputSupported={voice.speechInputSupported}
              speechOutputSupported={voice.speechOutputSupported}
              onUpdatePreferences={handleUpdatePreferences}
              onSignOut={() => {
                void handleSignOut();
              }}
            />
          )}
        </main>
      </div>

      <ConfirmDialog
        open={Boolean(deleteConvTarget)}
        title="Delete Conversation"
        description="This permanently removes the conversation and its messages from your history."
        details={
          deleteConvTarget
            ? [{ label: 'Conversation', value: deleteConvTarget.title }]
            : undefined
        }
        confirmLabel="Delete Conversation"
        destructive
        busy={deleteConvBusy}
        onConfirm={() => {
          void handleConfirmDeleteConversation();
        }}
        onCancel={() => setDeleteConvTarget(null)}
      />

      <OfflineIndicator />
    </div>
  );
}
