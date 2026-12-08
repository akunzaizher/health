import type { VisionModelItem } from '../types/health';

export type AiModelVendor = 'deepseek';

export interface AiModelVendorPreset {
  id: AiModelVendor;
  label: string;
  provider: 'openai_compatible';
  defaultBaseUrl: string;
  defaultModelId: string;
}

export const DEEPSEEK_MODEL_PRESET: AiModelVendorPreset = {
  id: 'deepseek',
  label: 'DeepSeek',
  provider: 'openai_compatible',
  defaultBaseUrl: 'https://api.deepseek.com',
  defaultModelId: 'deepseek-flash',
};

export const AI_MODEL_VENDOR_PRESETS: ReadonlyArray<AiModelVendorPreset> = [
  DEEPSEEK_MODEL_PRESET,
];

export function getAiModelVendorPreset(_vendor: AiModelVendor = 'deepseek'): AiModelVendorPreset {
  return DEEPSEEK_MODEL_PRESET;
}

/**
 * 已保存且非空的 API Key 自动锁定，禁止复制与二次修改。
 */
export function isSavedApiKeyLocked(apiKey: string): boolean {
  return apiKey.trim().length > 0;
}

export interface ModelEditDraft {
  endpoint: string;
  model: string;
  apiKey: string;
}

export function createModelEditDraft(
  saved: Pick<VisionModelItem, 'endpoint' | 'model' | 'apiKey'>
): ModelEditDraft {
  return {
    endpoint: saved.endpoint,
    model: saved.model,
    apiKey: isSavedApiKeyLocked(saved.apiKey) ? '' : saved.apiKey,
  };
}

/**
 * 仅当当前编辑文本与已保存内容确实不同时返回 true；
 * 若改动后又改回原本保存的内容，返回 false（不展示取消/保存按钮）。
 */
export function hasModelDraftChanges(
  saved: Pick<VisionModelItem, 'endpoint' | 'model' | 'apiKey'>,
  draft: ModelEditDraft
): boolean {
  const endpointChanged = draft.endpoint !== saved.endpoint;
  const modelChanged = draft.model !== saved.model;
  const keyChanged = !isSavedApiKeyLocked(saved.apiKey) && draft.apiKey !== saved.apiKey;
  return endpointChanged || modelChanged || keyChanged;
}

export function canSaveModelDraft(
  saved: Pick<VisionModelItem, 'endpoint' | 'model' | 'apiKey'>,
  draft: ModelEditDraft
): boolean {
  if (!hasModelDraftChanges(saved, draft)) return false;
  if (!draft.endpoint.trim() || !draft.model.trim()) return false;
  return true;
}

export function buildModelDraftPatch(
  saved: Pick<VisionModelItem, 'endpoint' | 'model' | 'apiKey'>,
  draft: ModelEditDraft
): Partial<VisionModelItem> {
  const patch: Partial<VisionModelItem> = {
    endpoint: draft.endpoint.trim(),
    model: draft.model.trim(),
  };
  if (!isSavedApiKeyLocked(saved.apiKey) && draft.apiKey.trim().length > 0) {
    patch.apiKey = draft.apiKey.trim();
  }
  return patch;
}

export function buildNewMultimodalModel(params: {
  name: string;
  endpoint: string;
  model: string;
  apiKey: string;
  id?: string;
}): VisionModelItem | null {
  const preset = DEEPSEEK_MODEL_PRESET;
  const endpoint = params.endpoint.trim();
  const model = params.model.trim();
  const apiKey = params.apiKey.trim();
  if (!endpoint || !model || !apiKey) return null;

  return {
    id: params.id ?? `model-${Date.now()}`,
    name: params.name.trim() || preset.label,
    provider: preset.provider,
    endpoint,
    model,
    apiKey,
  };
}
