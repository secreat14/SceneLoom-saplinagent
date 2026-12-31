// Public compatibility bridge + application-owned Clawtask relay engine ID.
// Kernel implementation stays untouched under kernel/.
import {
  ENGINE_CODEX,
  ENGINE_OPENCODE,
  ENGINE_CLAUDE,
  ENGINE_GROK,
  ENGINE_IDS,
  agentReady,
  validateEngineSelection as kernelValidateEngineSelection,
  assertSessionSelection as kernelAssertSessionSelection,
} from '../../../kernel/engines/providers/contract.mjs';

export { ENGINE_CODEX, ENGINE_OPENCODE, ENGINE_CLAUDE, ENGINE_GROK, ENGINE_IDS, agentReady };

export const ENGINE_CLAWTASK = 'clawtask';
export const CLAWTASK_PROVIDER_ID = 'clawtask-relay';
export const CLAWTASK_MODEL_ID = 'auto';
export const APP_ENGINE_IDS = Object.freeze([...ENGINE_IDS, ENGINE_CLAWTASK]);

export function validateEngineSelection(input = {}) {
  if (input.engine === ENGINE_CLAWTASK) {
    const providerId = input.providerId ?? CLAWTASK_PROVIDER_ID;
    const modelId = input.modelId ?? CLAWTASK_MODEL_ID;
    if (providerId !== CLAWTASK_PROVIDER_ID || modelId !== CLAWTASK_MODEL_ID) {
      throw Object.assign(
        new Error('Clawtask relay uses a fixed provider (clawtask-relay) and fixed model (auto).'),
        { code: 'INVALID_ENGINE_SELECTION', status: 400 },
      );
    }
    return { engine: ENGINE_CLAWTASK, providerId: CLAWTASK_PROVIDER_ID, modelId: CLAWTASK_MODEL_ID };
  }
  return kernelValidateEngineSelection(input);
}

export function assertSessionSelection(session, requested) {
  if (session?.engine === ENGINE_CLAWTASK || requested?.engine === ENGINE_CLAWTASK) {
    const saved = validateEngineSelection(session);
    if (!requested || requested.engine === undefined) return saved;
    const selected = validateEngineSelection(requested);
    if (selected.engine !== saved.engine || selected.providerId !== saved.providerId || selected.modelId !== saved.modelId) {
      throw Object.assign(
        new Error('This conversation is already bound to another engine or model. Start a new conversation to switch'),
        { code: 'SESSION_ENGINE_MISMATCH', status: 409 },
      );
    }
    return saved;
  }
  return kernelAssertSessionSelection(session, requested);
}
