import { useOutletContext } from 'react-router-dom';
import type { Settings } from '@/types/workspace';
export type WorkspaceContext = {
  settings: Settings | undefined;
  settingsError: string | undefined;
  refreshSettings: () => void;
};
export function useWorkspace() {
  return useOutletContext<WorkspaceContext>();
}
