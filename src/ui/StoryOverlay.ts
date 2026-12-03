import { StoryConfig } from '../data/types.ts';

export class StoryOverlay {
  private readonly wrap = document.getElementById('story-modal')!;
  private readonly titleEl = document.getElementById('story-title')!;
  private readonly speakerEl = document.getElementById('story-speaker')!;
  private readonly textEl = document.getElementById('story-text')!;
  private readonly nextBtn = document.getElementById('btn-story-next')!;
  private readonly skipBtn = document.getElementById('btn-story-skip')!;

  private lines: StoryConfig['lines'] = [];
  private cursor = 0;
  private onDone: (() => void) | null = null;

  constructor() {
    this.nextBtn.addEventListener('click', () => this.advance());
    this.skipBtn.addEventListener('click', () => this.finish());
    window.addEventListener('keydown', (e) => {
      if (!this.wrap.classList.contains('open')) return;
      if ((e.code === 'Space' || e.code === 'Enter') && !e.repeat) {
        e.preventDefault();
        this.advance();
      } else if (e.code === 'Escape') {
        this.finish();
      }
    });
  }

  play(story: StoryConfig, onDone: () => void): void {
    if (!story.lines.length) {
      onDone();
      return;
    }
    this.lines = story.lines;
    this.cursor = 0;
    this.onDone = onDone;
    this.titleEl.textContent = story.title;
    this.renderLine();
    this.wrap.classList.add('open');
  }

  hide(): void {
    this.wrap.classList.remove('open');
    this.onDone = null;
  }

  private renderLine(): void {
    const line = this.lines[this.cursor];
    this.speakerEl.textContent = line.speaker;
    this.textEl.textContent = line.text;
    this.nextBtn.textContent =
      this.cursor >= this.lines.length - 1 ? '開始戰鬥 [Space]' : '下一句 [Space]';
  }

  private advance(): void {
    this.cursor++;
    if (this.cursor >= this.lines.length) {
      this.finish();
    } else {
      this.renderLine();
    }
  }

  private finish(): void {
    const cb = this.onDone;
    this.hide();
    cb?.();
  }
}
