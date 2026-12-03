/**
 * Unified keyboard (WASD / Arrows) and pointer/touch virtual joystick input.
 * Outputs normalized movement vector without allocating objects per frame.
 */
export class InputManager {
  public moveX = 0;
  public moveY = 0;
  public burstPressed = false;

  private readonly keys = new Set<string>();
  private dragActive = false;
  private dragStartX = 0;
  private dragStartY = 0;
  private dragCurrX = 0;
  private dragCurrY = 0;
  private readonly maxDragRadius = 48;

  constructor(target: HTMLElement) {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);

    target.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
  }

  destroy(target: HTMLElement): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);

    target.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
  }

  sample(): void {
    let kx = 0;
    let ky = 0;

    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) kx -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) kx += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) ky -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) ky += 1;

    if (kx !== 0 || ky !== 0) {
      const len = Math.hypot(kx, ky);
      this.moveX = kx / len;
      this.moveY = ky / len;
      return;
    }

    if (this.dragActive) {
      const dx = this.dragCurrX - this.dragStartX;
      const dy = this.dragCurrY - this.dragStartY;
      const dist = Math.hypot(dx, dy);
      if (dist > 6) {
        const scale = Math.min(1, dist / this.maxDragRadius);
        this.moveX = (dx / dist) * scale;
        this.moveY = (dy / dist) * scale;
        return;
      }
    }

    this.moveX = 0;
    this.moveY = 0;
  }

  consumeBurst(): boolean {
    if (!this.burstPressed) return false;
    this.burstPressed = false;
    return true;
  }

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    this.keys.add(e.code);
    if (e.code === 'Space' && !e.repeat) {
      this.burstPressed = true;
    }
  };

  private readonly onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private readonly onBlur = (): void => {
    this.keys.clear();
    this.dragActive = false;
  };

  private readonly onPointerDown = (e: PointerEvent): void => {
    this.dragActive = true;
    this.dragStartX = e.clientX;
    this.dragStartY = e.clientY;
    this.dragCurrX = e.clientX;
    this.dragCurrY = e.clientY;
  };

  private readonly onPointerMove = (e: PointerEvent): void => {
    if (!this.dragActive) return;
    this.dragCurrX = e.clientX;
    this.dragCurrY = e.clientY;
  };

  private readonly onPointerUp = (): void => {
    this.dragActive = false;
  };
}
