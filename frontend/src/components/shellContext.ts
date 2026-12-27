import { createContext, useContext } from 'react';
import type { Priority, StudySession } from '../api/types';

export interface SessionPreset {
  subjectId?: string;
  topicId?: string | null;
  topic?: string;
  goal?: string;
  study_date?: string;
  study_time?: string;
  duration?: number;
  priority?: Priority;
}

export interface SessionDrawerOpenOptions {
  onClose?: () => void;
}

export interface ShellContextValue {
  openSessionDrawer: (
    preset?: SessionPreset,
    session?: StudySession | null,
    options?: SessionDrawerOpenOptions
  ) => void;
  openPeriodModal: () => void;
}

export const ShellContext = createContext<ShellContextValue | null>(null);

export function useShell(): ShellContextValue {
  const context = useContext(ShellContext);
  if (!context) {
    throw new Error('useShell precisa ser usado dentro do AppShell.');
  }
  return context;
}
