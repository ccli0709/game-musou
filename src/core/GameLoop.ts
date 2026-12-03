export const FIXED_DT = 1 / 60;
const MAX_FRAME_DT = 0.1;

export type FixedUpdateFn = (dt: number) => void;
export type RenderFn = (alpha: number, frameDt: number) => void;

/**
 * Fixed-timestep 60Hz game loop with accumulator and spiral-of-death clamping.
 */
export class GameLoop {
  private accumulator = 0;
  private lastTime = 0;
  private rafId = 0;
  private running = false;

  constructor(
    private readonly onFixedUpdate: FixedUpdateFn,
    private readonly onRender: RenderFn,
  ) {}

  start(): void {
    if (this.running) return;
    this.running = true;
    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame(this.tick);
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.rafId);
  }

  private readonly tick = (now: number): void => {
    if (!this.running) return;

    let frameDt = (now - this.lastTime) * 0.001;
    this.lastTime = now;

    if (frameDt > MAX_FRAME_DT) {
      frameDt = MAX_FRAME_DT;
    } else if (frameDt < 0) {
      frameDt = 0;
    }

    this.accumulator += frameDt;

    while (this.accumulator >= FIXED_DT) {
      this.onFixedUpdate(FIXED_DT);
      this.accumulator -= FIXED_DT;
    }

    const alpha = this.accumulator / FIXED_DT;
    this.onRender(alpha, frameDt);

    this.rafId = requestAnimationFrame(this.tick);
  };
}
