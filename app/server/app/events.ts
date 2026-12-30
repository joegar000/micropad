export abstract class AppEvent<T = any> extends CustomEvent<T> {
  public abstract before?(): void;
  public abstract after?(): void;
  public abstract onError?(e: Error | unknown): void;
}


export class ShutdownEvent extends AppEvent<{ exitCode: 0 | 1, reason: string }> {
  static type: string = 'ShutdownEvent';

  constructor(exitCode: 0 | 1, reason: string) {
    super(ShutdownEvent.type, { detail: { exitCode, reason } });
  }

  get exitCode() {
    return this.detail.exitCode;
  }

  get reason() {
    return this.detail.reason;
  }

  before(): void {
    console.info(`[Shutdown] Received ${this.reason}. Cleaning up...`);
    console.info('[Shutdown] Cleaning up...');

    // Force exit if cleanup hangs
    const forceExitTimer = setTimeout(() => {
      console.error('[Shutdown] Cleanup timed out after 10s. Forcing exit.');
      process.exit(1);
    }, 10000);
    // Don't let this timer keep the event loop alive if cleanup finishes early
    forceExitTimer.unref();
  }

  after(): void {
    console.info('[Shutdown] Cleanup complete.');
    process.exit(this.exitCode);
  }

  onError(e: Error | unknown): void {
    console.error('[Shutdown] Error during cleanup', e);
    process.exit(1);
  }
}

