import { BitmapFont, BitmapText, Container } from 'pixi.js';
import { DamageTextPool, MAX_DAMAGE_TEXTS } from '../ecs/DamageTextPool.ts';
import { PERSPECTIVE_Y_SCALE } from '../systems/MovementSystem.ts';

const FONT_NAME = 'DamageFont';

/**
 * Renders floating damage numbers using a pre-allocated BitmapText pool.
 */
export class DamageTextRenderer {
  public readonly container = new Container();
  private readonly pool: BitmapText[] = [];
  private activeCount = 0;

  constructor() {
    BitmapFont.install({
      name: FONT_NAME,
      style: {
        fontFamily: 'ui-monospace, Consolas, monospace',
        fontSize: 18,
        fontWeight: 'bold',
        fill: '#ffffff',
        stroke: { color: '#000000', width: 3 },
      },
    });

    for (let i = 0; i < MAX_DAMAGE_TEXTS; i++) {
      const bt = new BitmapText({
        text: '',
        style: {
          fontFamily: FONT_NAME,
          fontSize: 16,
        },
        anchor: 0.5,
      });
      bt.visible = false;
      this.pool.push(bt);
      this.container.addChild(bt);
    }
  }

  render(camX: number, camY: number, viewW: number, viewH: number, texts: DamageTextPool): void {
    const halfW = viewW * 0.5;
    const halfH = viewH * 0.5;
    const count = texts.count;

    for (let i = 0; i < count; i++) {
      const bt = this.pool[i];
      bt.visible = true;
      bt.text = String(texts.value[i]);
      bt.x = texts.x[i] - camX + halfW;
      bt.y = (texts.y[i] - camY) * PERSPECTIVE_Y_SCALE + halfH - texts.z[i];

      const ratio = texts.ttl[i] / texts.maxTtl[i];
      bt.alpha = Math.min(1, ratio * 1.6);
      bt.tint = texts.isCrit[i] ? 0xfbbf24 : 0xffffff;
      const scale = texts.isCrit[i] ? 1.15 : 0.9;
      bt.scale.set(scale);
    }

    for (let i = count; i < this.activeCount; i++) {
      this.pool[i].visible = false;
    }
    this.activeCount = count;
  }
}
