export interface UserPreferences {
  theme: 'dark' | 'light';
  language: 'en' | 'hi';
  voiceEnabled: boolean;
  autoSpeak: boolean;
  voiceRate: number;
  assistantPersona: 'concise' | 'balanced' | 'detailed';
}

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  hasGoogleIdentity: boolean;
  picture: string | null;
  preferences: UserPreferences;
  createdAt?: string;
}

export interface ToolActionRecord {
  toolName: string;
  label: string;
  status: 'completed' | 'error' | 'pending_confirmation' | 'cancelled';
  summary: string;
  data?: Record<string, unknown>;
}

export interface GroundingSource {
  title: string;
  uri: string;
}

export interface PendingActionItem {
  id: string;
  actionType: string;
  title: string;
  description: string;
  payload: Record<string, unknown>;
  status?: 'pending' | 'executed' | 'rejected' | 'failed';
  resultSummary?: string;
}

export interface ChatMessage {
  _id?: string;
  role: 'user' | 'assistant';
  content: string;
  toolActions?: ToolActionRecord[];
  groundingSources?: GroundingSource[];
  responseTimeMs?: number;
  createdAt: string;
}

export interface ConversationSummary {
  _id: string;
  title: string;
  messageCount: number;
  lastMessagePreview: string;
  createdAt: string;
  updatedAt: string;
}

export interface TaskItem {
  _id: string;
  title: string;
  description: string;
  category: 'personal' | 'study' | 'work';
  status: 'todo' | 'in_progress' | 'completed';
  priority: 'low' | 'medium' | 'high';
  dueDate: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ReminderItem {
  _id: string;
  title: string;
  notes: string;
  scheduledAt: string;
  status: 'pending' | 'completed' | 'dismissed';
  notificationSettings: {
    inApp: boolean;
    sound: boolean;
  };
}

export interface MemoryItem {
  _id: string;
  memoryType: 'preference' | 'fact' | 'goal' | 'study' | 'context';
  content: string;
  importance: number;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentItem {
  _id: string;
  originalName: string;
  fileType: 'pdf' | 'txt' | 'docx';
  fileSize: number;
  summary: string;
  wordCount: number;
  uploadedAt: string;
}

export interface ActivityItem {
  _id: string;
  eventType: string;
  summary: string;
  toolName?: string;
  status: 'success' | 'error' | 'pending_confirmation';
  responseTimeMs?: number;
  createdAt: string;
}

export interface DashboardOverview {
  todaysTasks: TaskItem[];
  upcomingReminders: ReminderItem[];
  recentConversations: Array<{
    _id: string;
    title: string;
    messageCount: number;
    updatedAt: string;
  }>;
  recentMemories: MemoryItem[];
  recentDocuments: Array<{
    _id: string;
    originalName: string;
    fileType: 'pdf' | 'txt' | 'docx';
    wordCount: number;
    uploadedAt: string;
  }>;
  activityHistory: ActivityItem[];
  usageStatistics: {
    totalConversations: number;
    totalMessagesSent: number;
    toolsExecuted: number;
    avgResponseTimeMs: number;
    openTasks: number;
    completedTasks: number;
    savedMemories: number;
    uploadedDocuments: number;
    totalRecordedEvents: number;
  };
}

export interface SystemHealth {
  status: 'ready' | 'partial';
  database: {
    provider: string;
    configured: boolean;
    connected: boolean;
    status: string;
    lastConnectedAt: string | null;
    error: string | null;
  };
  assistant: {
    configured: boolean;
  };
  timestamp: string;
}

export type AppView =
  | 'assistant'
  | 'dashboard'
  | 'tasks'
  | 'memory'
  | 'documents'
  | 'workspace'
  | 'settings';
