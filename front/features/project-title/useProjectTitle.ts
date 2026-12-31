import { useEffect } from 'react';

// Older runtimes expose only applicationRoot; never substitute the native app name.
export function projectFolderTitle(value: unknown): string | null {
  if (!value || typeof value !== 'object') return null;
  const { projectFolderName, applicationRoot } = value as Record<string, unknown>;
  if (typeof projectFolderName === 'string' && projectFolderName.trim()) return projectFolderName.trim();
  if (typeof applicationRoot === 'string') return applicationRoot.split(/[\\/]/).filter(Boolean).at(-1) || null;
  return null;
}

export function useProjectTitle(fallback: string) {
  useEffect(() => {
    document.title = fallback;
  }, [fallback]);
}
