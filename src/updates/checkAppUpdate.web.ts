type UpdateHandlers = {
  onRequiredUpdate: () => void;
  onOptionalUpdate: () => void;
};

/** Native store update prompts are not available in the web app. */
export function runAppUpdateCheck(_handlers: UpdateHandlers): Promise<void> {
  return Promise.resolve();
}
