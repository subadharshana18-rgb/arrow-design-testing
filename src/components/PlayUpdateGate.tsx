import { useEffect, useState } from 'react';

import { runAppUpdateCheck } from '../updates/checkAppUpdate';
import { AppUpdatePrompt } from './AppUpdatePrompt';

/** Checks for Play / server version on cold start and shows an update popup when needed. */
export function PlayUpdateGate() {
  const [prompt, setPrompt] = useState<'optional' | 'required' | null>(null);

  useEffect(() => {
    void runAppUpdateCheck({
      onRequiredUpdate: () => setPrompt('required'),
      onOptionalUpdate: () => setPrompt((current) => current ?? 'optional'),
    });
  }, []);

  return (
    <AppUpdatePrompt
      visible={prompt != null}
      required={prompt === 'required'}
      onDismiss={() => setPrompt(null)}
    />
  );
}
