import { useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { createSession, getSession, uploadVideo, type UploadParams } from '../api/client';
import type { AnalysisSession, ExerciseType } from '../domain/types';
import { runAnalysis, type AnalysisApi } from './analysisRun';
import { readVideoDuration } from './readVideoDuration';
import { SESSIONS_KEY } from './useSessions';

const API: AnalysisApi = { readVideoDuration, createSession, uploadVideo, getSession };

/** Steps of one video analysis, in order. */
export type AnalysisStage = 'idle' | 'uploading' | 'analyzing' | 'done' | 'error';

export interface AnalysisState {
  stage: AnalysisStage;
  exerciseType: ExerciseType;
  fileName: string;
  /** Upload fraction (0..1); null while the stage has no measurable progress. */
  uploadProgress: number | null;
  result: AnalysisSession | null;
  errorMessage: string | null;
}

const IDLE: AnalysisState = {
  stage: 'idle',
  exerciseType: 'SQUAT',
  fileName: '',
  uploadProgress: null,
  result: null,
  errorMessage: null,
};

export const isBusy = (state: AnalysisState) => state.stage === 'uploading' || state.stage === 'analyzing';

interface AnalysisValue {
  state: AnalysisState;
  analyze: (file: File, exerciseType: ExerciseType, params: UploadParams) => void;
  clear: () => void;
}

const AnalysisContext = createContext<AnalysisValue | null>(null);

/** Runs a video analysis against the API: create session → upload → poll until FINISHED or ERROR. Lives above the tabs. */
export function AnalysisProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [state, setState] = useState<AnalysisState>(IDLE);
  const controller = useRef<AbortController | null>(null);

  const analyze = useCallback(
    (file: File, exerciseType: ExerciseType, params: UploadParams) => {
      if (controller.current) return;
      const abort = new AbortController();
      controller.current = abort;
      setState({ ...IDLE, stage: 'uploading', exerciseType, fileName: file.name, uploadProgress: 0 });

      // Every update goes through this guard: a cancelled run must never touch the state of a newer one
      const update = (next: (s: AnalysisState) => AnalysisState) => {
        if (!abort.signal.aborted) setState(next);
      };

      void (async () => {
        try {
          const result = await runAnalysis(API, file, exerciseType, params, abort.signal, (event) =>
            update((s) =>
              event.type === 'progress'
                ? s.stage === 'uploading' ? { ...s, uploadProgress: event.fraction } : s
                : { ...s, stage: 'analyzing', uploadProgress: null },
            ),
          );
          update((s) => ({ ...s, stage: 'done', result }));
          void queryClient.invalidateQueries({ queryKey: SESSIONS_KEY });
        } catch (e) {
          const message = e instanceof Error ? e.message : 'Something went wrong.';
          update((s) => ({ ...s, stage: 'error', uploadProgress: null, errorMessage: message }));
        } finally {
          if (controller.current === abort) controller.current = null;
        }
      })();
    },
    [queryClient],
  );

  const clear = useCallback(() => {
    controller.current?.abort();
    controller.current = null;
    setState(IDLE);
  }, []);

  const value = useMemo(() => ({ state, analyze, clear }), [state, analyze, clear]);
  return <AnalysisContext.Provider value={value}>{children}</AnalysisContext.Provider>;
}

export function useAnalysis(): AnalysisValue {
  const value = useContext(AnalysisContext);
  if (!value) throw new Error('useAnalysis must be used inside AnalysisProvider');
  return value;
}
