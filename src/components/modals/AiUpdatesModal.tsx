import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { RefreshCw, Sparkles, X } from 'lucide-react';
import { invoke } from '@tauri-apps/api/core';
import { useCommandStore } from '../../store/useCommandStore';
import type { UpdateCheckResult } from '../../types/command';

export const AiUpdatesModal: React.FC = () => {
  const { aiConfig, aiModalOpen, setAiModalOpen, loadAiConfig, saveAiConfig } =
    useCommandStore();

  const [provider, setProvider] = useState(aiConfig.provider);
  const [apiKey, setApiKey] = useState('');
  const [model, setModel] = useState(aiConfig.model);
  const [endpoint, setEndpoint] = useState(aiConfig.endpoint);
  const [aiSavedMsg, setAiSavedMsg] = useState<string | null>(null);
  const [updateResult, setUpdateResult] = useState<UpdateCheckResult | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);

  useEffect(() => {
    if (aiModalOpen) {
      void loadAiConfig();
    }
  }, [aiModalOpen, loadAiConfig]);

  useEffect(() => {
    setProvider(aiConfig.provider);
    setModel(aiConfig.model);
    setEndpoint(aiConfig.endpoint);
  }, [aiConfig]);

  const handleSaveAi = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveAiConfig({
      provider,
      apiKey: apiKey.trim() || undefined,
      model,
      endpoint,
    });
    setApiKey('');
    setAiSavedMsg('AI settings saved.');
  };

  const handleCheckUpdates = async () => {
    setCheckingUpdate(true);
    const res = await invoke<UpdateCheckResult>('check_app_updates').catch(() => null);
    setUpdateResult(res);
    setCheckingUpdate(false);
  };

  return (
    <AnimatePresence>
      {aiModalOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={() => setAiModalOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            style={{
              background: 'oklch(0.16 0.015 250 / 0.88)',
              border: '1px solid oklch(1 0 0 / 0.16)',
            }}
            className="w-[440px] max-w-[94vw] space-y-4 rounded-[22px] p-4 text-[11.5px] text-[var(--text-primary)] shadow-2xl backdrop-blur-2xl"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[var(--accent-active)]" />
                <span className="text-[13px] font-semibold">AI Command Bar & Updates</span>
              </div>
              <button
                type="button"
                onClick={() => setAiModalOpen(false)}
                className="cursor-pointer rounded-full p-1 text-white/60 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSaveAi(e)} className="space-y-2 border-b border-white/10 pb-3">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-white">AI Provider</span>
                {aiSavedMsg && <span className="text-[10px] text-emerald-300">{aiSavedMsg}</span>}
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {(['ollama', 'openai', 'gemini'] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => {
                      setProvider(p);
                      if (p === 'ollama') {
                        setModel('llama3.2');
                        setEndpoint('http://localhost:11434/api/chat');
                      } else if (p === 'openai') {
                        setModel('gpt-4o-mini');
                        setEndpoint('https://api.openai.com/v1/chat/completions');
                      } else {
                        setModel('gemini-2.5-flash');
                        setEndpoint('https://generativelanguage.googleapis.com');
                      }
                    }}
                    className={`cursor-pointer rounded-lg border py-1 text-[10.5px] font-medium capitalize ${
                      provider === p
                        ? 'border-[var(--accent-active)] bg-sky-500/20 text-white'
                        : 'border-white/12 bg-white/6 text-white/70'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <input
                  type="text"
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  placeholder="Model (e.g. llama3.2)"
                  className="rounded-lg border border-white/15 bg-white/8 px-2.5 py-1 text-[10.5px] text-white focus:outline-none"
                />
                {provider !== 'ollama' && (
                  <input
                    type="password"
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    placeholder={aiConfig.apiKeySet ? 'API Key saved (leave blank)' : 'API Key'}
                    className="rounded-lg border border-white/15 bg-white/8 px-2.5 py-1 text-[10.5px] text-white focus:outline-none"
                  />
                )}
              </div>

              <button
                type="submit"
                className="cursor-pointer rounded-lg bg-white/12 px-3 py-1 text-[10.5px] font-medium text-white hover:bg-white/20"
              >
                Save AI Config
              </button>
            </form>

            <div className="flex items-center justify-between gap-2">
              <div className="text-[10.5px] text-white/70">
                {updateResult
                  ? updateResult.updateAvailable
                    ? `Update v${updateResult.latestVersion} available!`
                    : `Up to date (v${updateResult.currentVersion})`
                  : 'Check for AuraDock updates'}
              </div>
              <button
                type="button"
                disabled={checkingUpdate}
                onClick={() => void handleCheckUpdates()}
                className="flex cursor-pointer items-center gap-1 rounded-lg bg-white/12 px-2.5 py-1 text-[10.5px] font-medium text-white hover:bg-white/20"
              >
                <RefreshCw className={`h-3 w-3 ${checkingUpdate ? 'animate-spin' : ''}`} />
                <span>Check Updates</span>
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
