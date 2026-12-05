import React, { useState } from 'react';
import {
  Brain,
  Check,
  CheckSquare,
  FileText,
  Globe,
  LayoutDashboard,
  LogOut,
  MessageSquare,
  Pencil,
  Plus,
  Search,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import type { AppView, ConversationSummary, UserProfile } from '../types/assistant.ts';
import { PWAInstallButton } from './PWAControls.tsx';

interface SidebarProps {
  openMobile: boolean;
  onCloseMobile: () => void;
  activeView: AppView;
  onSelectView: (view: AppView) => void;
  user: UserProfile;
  conversations: ConversationSummary[];
  activeConversationId: string | null;
  conversationSearch: string;
  onSearchChange: (q: string) => void;
  hasMoreConversations: boolean;
  onLoadMoreConversations: () => void;
  onNewConversation: () => void;
  onSelectConversation: (id: string) => void;
  onRenameConversation: (id: string, title: string) => Promise<void>;
  onRequestDeleteConversation: (conv: ConversationSummary) => void;
  onSignOut: () => void;
}

const NAV_ITEMS: Array<{ id: AppView; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'assistant', label: 'Assistant', icon: MessageSquare },
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'tasks', label: 'Tasks & Reminders', icon: CheckSquare },
  { id: 'memory', label: 'Memory', icon: Brain },
  { id: 'documents', label: 'Documents', icon: FileText },
  { id: 'workspace', label: 'Google Workspace', icon: Globe },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export const Sidebar: React.FC<SidebarProps> = ({
  openMobile,
  onCloseMobile,
  activeView,
  onSelectView,
  user,
  conversations,
  activeConversationId,
  conversationSearch,
  onSearchChange,
  hasMoreConversations,
  onLoadMoreConversations,
  onNewConversation,
  onSelectConversation,
  onRenameConversation,
  onRequestDeleteConversation,
  onSignOut,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');

  const startEditing = (conv: ConversationSummary, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingId(conv._id);
    setDraftTitle(conv.title);
  };

  const commitRename = async (id: string) => {
    const trimmed = draftTitle.trim();
    setEditingId(null);
    if (trimmed) {
      await onRenameConversation(id, trimmed);
    }
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-white dark:bg-[#0d1320] border-r border-slate-200 dark:border-slate-800/80 w-[268px]">
      {/* Brand & New Chat */}
      <div className="flex items-center justify-between gap-3 px-4 py-4 border-b border-slate-200 dark:border-slate-800/80">
        <button
          type="button"
          onClick={() => {
            onSelectView('assistant');
            onCloseMobile();
          }}
          className="flex items-center gap-2.5 whitespace-nowrap shrink-0"
        >
          <img src="/icon.svg" alt="JARVIS emblem" className="h-6 w-6 rounded-md" />
          <span className="text-base font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            JARVIS
          </span>
        </button>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              onNewConversation();
              onCloseMobile();
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 px-3 py-1.5 text-xs font-medium text-white transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New Chat</span>
          </button>

          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="lg:hidden rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Primary Workspace Navigation */}
      <nav aria-label="Workspace navigation" className="px-3 py-3 space-y-0.5 border-b border-slate-200 dark:border-slate-800/80">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectView(item.id);
                onCloseMobile();
              }}
              className={`w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-sky-500/12 text-sky-700 dark:text-sky-300'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Conversations History & Search */}
      <div className="flex-1 min-h-0 flex flex-col px-3 pt-3">
        <div className="flex items-center justify-between px-1 mb-2">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Conversations
          </span>
          <span className="text-xs text-slate-400 tabular-nums">{conversations.length}</span>
        </div>

        <div className="relative mb-2.5">
          <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={conversationSearch}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search conversations..."
            aria-label="Search conversations"
            className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 pl-8 pr-3 py-1.5 text-xs text-slate-800 dark:text-slate-200 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none"
          />
        </div>

        <div className="flex-1 overflow-y-auto space-y-0.5 pb-3">
          {conversations.length === 0 ? (
            <p className="px-2 py-6 text-center text-xs text-slate-400">
              {conversationSearch
                ? 'No matching conversations found.'
                : 'Start a conversation to build your persistent history.'}
            </p>
          ) : (
            conversations.map((conv) => {
              const isSelected = activeView === 'assistant' && activeConversationId === conv._id;
              const isEditing = editingId === conv._id;
              return (
                <div
                  key={conv._id}
                  onClick={() => {
                    if (!isEditing) {
                      onSelectConversation(conv._id);
                      onSelectView('assistant');
                      onCloseMobile();
                    }
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !isEditing) {
                      onSelectConversation(conv._id);
                      onSelectView('assistant');
                      onCloseMobile();
                    }
                  }}
                  className={`group flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-xs transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-slate-100 dark:bg-slate-800/90 text-slate-900 dark:text-slate-100 font-medium'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100/70 dark:hover:bg-slate-800/40 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {isEditing ? (
                    <div
                      className="flex items-center gap-1 flex-1 min-w-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <input
                        type="text"
                        value={draftTitle}
                        onChange={(e) => setDraftTitle(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void commitRename(conv._id);
                          if (e.key === 'Escape') setEditingId(null);
                        }}
                        autoFocus
                        className="w-full rounded border border-sky-500 bg-white dark:bg-slate-950 px-1.5 py-0.5 text-xs text-slate-900 dark:text-slate-100 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          void commitRename(conv._id);
                        }}
                        aria-label="Save title"
                        className="p-1 text-emerald-500 hover:bg-slate-200 dark:hover:bg-slate-700 rounded"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : (
                    <>
                      <span className="truncate flex-1">{conv.title}</span>
                      <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity shrink-0">
                        <button
                          type="button"
                          onClick={(e) => startEditing(conv, e)}
                          aria-label={`Rename ${conv.title}`}
                          className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                        >
                          <Pencil className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onRequestDeleteConversation(conv);
                          }}
                          aria-label={`Delete ${conv.title}`}
                          className="p-1 rounded hover:bg-red-500/15 text-slate-400 hover:text-red-500"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              );
            })
          )}

          {hasMoreConversations && (
            <button
              type="button"
              onClick={onLoadMoreConversations}
              className="mt-2 w-full rounded-lg border border-slate-200 dark:border-slate-800 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 transition-colors"
            >
              Load older conversations
            </button>
          )}
        </div>
      </div>

      {/* Account Footer */}
      <div className="p-3 border-t border-slate-200 dark:border-slate-800/80 space-y-2.5">
        <PWAInstallButton compact />
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
              {user.name}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {user.email}
            </p>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            aria-label="Sign out"
            title="Sign out"
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 transition-colors shrink-0"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block shrink-0 h-full">{sidebarContent}</aside>

      {openMobile && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full">{sidebarContent}</div>
        </div>
      )}
    </>
  );
};
