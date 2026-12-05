import React, { useState } from 'react';
import { CheckCircle2, Moon, Sun } from 'lucide-react';
import type { UserPreferences, UserProfile } from '../types/assistant.ts';
import { PWAInstallButton } from './PWAControls.tsx';

interface SettingsPanelProps {
  user: UserProfile;
  speechInputSupported: boolean;
  speechOutputSupported: boolean;
  onUpdatePreferences: (partial: Partial<UserPreferences>) => Promise<void>;
  onSignOut: () => void;
}

export const SettingsPanel: React.FC<SettingsPanelProps> = ({
  user,
  speechInputSupported,
  speechOutputSupported,
  onUpdatePreferences,
  onSignOut,
}) => {
  const [savedNotice, setSavedNotice] = useState(false);

  const savePref = async (partial: Partial<UserPreferences>) => {
    await onUpdatePreferences(partial);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  };

  const prefs = user.preferences;

  return (
    <div className="h-full overflow-y-auto px-4 sm:px-6 py-6">
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
              Settings & Preferences
            </h1>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Personalize language, voice interaction, appearance, and response style.
            </p>
          </div>
          {savedNotice && (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Saved
            </span>
          )}
        </div>

        {/* Appearance & Language */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#101726] divide-y divide-slate-200 dark:divide-slate-800">
          <div className="p-5 flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">Theme</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Switch between executive dark mode and light mode.
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900">
              <button
                type="button"
                onClick={() => {
                  void savePref({ theme: 'dark' });
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  prefs.theme === 'dark'
                    ? 'bg-white dark:bg-[#1a2438] text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Moon className="h-3.5 w-3.5" />
                Dark
              </button>
              <button
                type="button"
                onClick={() => {
                  void savePref({ theme: 'light' });
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  prefs.theme === 'light'
                    ? 'bg-white dark:bg-[#1a2438] text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Sun className="h-3.5 w-3.5" />
                Light
              </button>
            </div>
          </div>

          <div className="p-5 flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                Primary Language
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Sets voice recognition and preferred response language (both English & Hindi work anytime).
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900">
              <button
                type="button"
                onClick={() => {
                  void savePref({ language: 'en' });
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  prefs.language === 'en'
                    ? 'bg-white dark:bg-[#1a2438] text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                English
              </button>
              <button
                type="button"
                onClick={() => {
                  void savePref({ language: 'hi' });
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  prefs.language === 'hi'
                    ? 'bg-white dark:bg-[#1a2438] text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                हिन्दी (Hindi)
              </button>
            </div>
          </div>

          <div className="p-5 flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                Response Style
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Controls how concise or thorough JARVIS answers are.
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900">
              {(['concise', 'balanced', 'detailed'] as const).map((style) => (
                <button
                  key={style}
                  type="button"
                  onClick={() => {
                    void savePref({ assistantPersona: style });
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize transition-colors whitespace-nowrap ${
                    prefs.assistantPersona === style
                      ? 'bg-white dark:bg-[#1a2438] text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {style}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Voice Controls */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#101726] divide-y divide-slate-200 dark:divide-slate-800">
          <div className="p-5 flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                Automatically Speak Replies
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Read assistant responses aloud even outside dedicated Voice Mode.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={prefs.autoSpeak}
              onClick={() => {
                void savePref({ autoSpeak: !prefs.autoSpeak });
              }}
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors ${
                prefs.autoSpeak ? 'bg-sky-600' : 'bg-slate-300 dark:bg-slate-700'
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition mt-0.5 ${
                  prefs.autoSpeak ? 'translate-x-5.5' : 'translate-x-0.5'
                }`}
              />
            </button>
          </div>

          <div className="p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                Voice Playback Speed
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                Current speed: {prefs.voiceRate.toFixed(1)}x · Input{' '}
                {speechInputSupported ? 'supported' : 'unsupported'} · Output{' '}
                {speechOutputSupported ? 'supported' : 'unsupported'}
              </p>
            </div>
            <input
              type="range"
              min={0.7}
              max={1.5}
              step={0.1}
              value={prefs.voiceRate}
              onChange={(e) => {
                void savePref({ voiceRate: Number(e.target.value) });
              }}
              aria-label="Voice playback speed"
              className="w-36 accent-sky-600"
            />
          </div>
        </section>

        {/* PWA & Account */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#101726] divide-y divide-slate-200 dark:divide-slate-800">
          <div className="p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                Install as App (PWA)
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Launch JARVIS directly from your desktop or mobile home screen.
              </p>
            </div>
            <PWAInstallButton />
          </div>

          <div className="p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">{user.name}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">{user.email}</p>
            </div>
            <button
              type="button"
              onClick={onSignOut}
              className="rounded-lg border border-red-500/35 px-4 py-2 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-500/10 transition-colors whitespace-nowrap"
            >
              Sign Out
            </button>
          </div>
        </section>
      </div>
    </div>
  );
};
