import { releaseProxy, wrap } from 'comlink';

// Comlink does not forward worker startup or message deserialization errors.
export function createComlinkWorker<T>(worker: Worker, onFailure: (error: Error) => void) {
  const remote = wrap<T>(worker);
  const handleError = (event: ErrorEvent) => onFailure(new Error(event.message || 'Unknown worker error'));
  const handleMessageError = () => onFailure(new Error('Worker message could not be deserialized'));

  worker.addEventListener('error', handleError);
  worker.addEventListener('messageerror', handleMessageError);

  return {
    remote,
    terminate(): void {
      worker.removeEventListener('error', handleError);
      worker.removeEventListener('messageerror', handleMessageError);
      remote[releaseProxy]();
      worker.terminate();
    }
  };
}
