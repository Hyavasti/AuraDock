export interface IndexedAppItem {
  id: string;
  name: string;
  target: string;
  iconDataUrl?: string | null;
  source: string;
}

export interface IndexedFileItem {
  name: string;
  path: string;
  extension: string;
  sizeBytes: number;
  modifiedEpoch: number;
  previewSnippet?: string | null;
}

export interface AiConfigPublic {
  provider: 'openai' | 'gemini' | 'ollama' | string;
  apiKeySet: boolean;
  model: string;
  endpoint: string;
}

export interface AiIntentResult {
  tool:
    | 'update_dock_settings'
    | 'toggle_hardware'
    | 'manage_widgets'
    | 'system_action'
    | string;
  summary: string;
  params: Record<string, unknown>;
  providerUsed: string;
}

export interface InlineEvaluationResult {
  kind: 'math' | 'currency' | 'unit' | 'clock';
  label: string;
  value: string;
  detail: string;
}

export type CommandResultKind = 'eval' | 'app' | 'file' | 'toggle' | 'widget' | 'ai' | 'system';

export interface CommandResultItem {
  id: string;
  kind: CommandResultKind;
  title: string;
  subtitle: string;
  badge: string;
  iconDataUrl?: string | null;
  app?: IndexedAppItem;
  file?: IndexedFileItem;
  evalResult?: InlineEvaluationResult;
  aiIntent?: AiIntentResult;
  toggleTarget?: 'wifi' | 'bluetooth' | 'dnd' | 'mic' | 'keepAwake' | 'desktopIcons';
  widgetId?: string;
  systemAction?: 'sleep' | 'restart' | 'shutdown';
}

export interface UpdateCheckResult {
  currentVersion: string;
  latestVersion: string;
  updateAvailable: boolean;
  releaseUrl: string;
}
