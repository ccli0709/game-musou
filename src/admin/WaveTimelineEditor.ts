import { GameEventConfig, StageConfig } from '../data/types.ts';

/**
 * Interactive wave timeline preview + segment editor for a StageConfig.
 */
export function createWaveTimelineEditor(
  stage: StageConfig,
  allEvents: GameEventConfig[],
): HTMLElement {
  const wrap = document.createElement('div');
  wrap.style.marginTop = '12px';
  wrap.style.paddingTop = '10px';
  wrap.style.borderTop = '1px solid rgba(255,255,255,0.08)';

  const header = document.createElement('div');
  header.style.display = 'flex';
  header.style.justifyContent = 'space-between';
  header.style.alignItems = 'center';
  header.style.marginBottom = '8px';

  const title = document.createElement('span');
  title.style.fontSize = '12px';
  title.style.fontWeight = '700';
  title.style.color = '#7dd3fc';
  title.textContent = '波次時間軸與強度曲線 (藍柱: 同屏目標數 / 橘線: 血量倍率)';

  const addSegBtn = document.createElement('button');
  addSegBtn.className = 'btn';
  addSegBtn.style.padding = '3px 10px';
  addSegBtn.style.fontSize = '12px';
  addSegBtn.textContent = '+ 新增波次區間';

  header.append(title, addSegBtn);
  wrap.appendChild(header);

  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 140;
  canvas.style.width = '100%';
  canvas.style.maxWidth = '640px';
  canvas.style.borderRadius = '8px';
  canvas.style.border = '1px solid rgba(255,255,255,0.12)';
  canvas.style.background = '#090d12';
  canvas.style.display = 'block';
  canvas.style.marginBottom = '10px';
  wrap.appendChild(canvas);

  const tableWrap = document.createElement('div');
  tableWrap.style.display = 'flex';
  tableWrap.style.flexDirection = 'column';
  tableWrap.style.gap = '6px';
  wrap.appendChild(tableWrap);

  const ctx = canvas.getContext('2d')!;

  const drawCurve = () => {
    const W = canvas.width;
    const H = canvas.height;
    const padL = 36;
    const padR = 16;
    const padT = 16;
    const padB = 22;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    ctx.clearRect(0, 0, W, H);

    const maxSec = Math.max(
      300,
      stage.bossSpawnSec + 30,
      ...stage.waveCurve.map((w) => w.endSec),
    );
    const maxTarget = Math.max(500, ...stage.waveCurve.map((w) => w.targetCount));
    const maxHpMult = Math.max(2, ...stage.waveCurve.map((w) => w.hpMult));

    // Grid lines
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1;
    for (let t = 0; t <= maxSec; t += 60) {
      const x = padL + (t / maxSec) * plotW;
      ctx.beginPath();
      ctx.moveTo(x, padT);
      ctx.lineTo(x, padT + plotH);
      ctx.stroke();

      ctx.fillStyle = '#6b7280';
      ctx.font = '10px monospace';
      ctx.fillText(`${Math.floor(t / 60)}:00`, x - 12, H - 6);
    }

    // Bars for targetCount
    for (const seg of stage.waveCurve) {
      const x0 = padL + (seg.startSec / maxSec) * plotW;
      const x1 = padL + (seg.endSec / maxSec) * plotW;
      const bh = (seg.targetCount / maxTarget) * plotH;
      ctx.fillStyle = 'rgba(56, 189, 248, 0.35)';
      ctx.fillRect(x0, padT + plotH - bh, Math.max(2, x1 - x0 - 1), bh);
      ctx.strokeStyle = '#38bdf8';
      ctx.strokeRect(x0, padT + plotH - bh, Math.max(2, x1 - x0 - 1), bh);
    }

    // Line for hpMult
    ctx.strokeStyle = '#fb923c';
    ctx.lineWidth = 2;
    ctx.beginPath();
    stage.waveCurve.forEach((seg, idx) => {
      const mx = padL + (((seg.startSec + seg.endSec) * 0.5) / maxSec) * plotW;
      const my = padT + plotH - (seg.hpMult / maxHpMult) * plotH;
      if (idx === 0) ctx.moveTo(mx, my);
      else ctx.lineTo(mx, my);
    });
    ctx.stroke();

    // Boss spawn marker
    const bossX = padL + (stage.bossSpawnSec / maxSec) * plotW;
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(bossX, padT);
    ctx.lineTo(bossX, padT + plotH);
    ctx.stroke();
    ctx.fillStyle = '#fca5a5';
    ctx.font = 'bold 10px sans-serif';
    ctx.fillText('BOSS', bossX - 14, padT + 10);

    // Event markers
    for (const evId of stage.eventIds) {
      const ev = allEvents.find((e) => e.id === evId);
      if (!ev || ev.triggerType !== 'ON_TIME') continue;
      const ex = padL + (ev.triggerValue / maxSec) * plotW;
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(ex, padT + plotH - 6, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  };

  const renderRows = () => {
    tableWrap.innerHTML = '';
    stage.waveCurve.forEach((seg, idx) => {
      const row = document.createElement('div');
      row.style.display = 'grid';
      row.style.gridTemplateColumns = 'repeat(7, 1fr) auto';
      row.style.gap = '6px';
      row.style.alignItems = 'end';

      const makeNum = (lbl: string, val: number, onChg: (n: number) => void) => {
        const l = document.createElement('label');
        l.textContent = lbl;
        const inp = document.createElement('input');
        inp.type = 'number';
        inp.step = 'any';
        inp.value = String(val);
        inp.addEventListener('input', () => {
          onChg(Number(inp.value) || 0);
          drawCurve();
        });
        l.appendChild(inp);
        return l;
      };

      const delBtn = document.createElement('button');
      delBtn.className = 'btn danger';
      delBtn.style.padding = '5px 8px';
      delBtn.textContent = '×';
      delBtn.addEventListener('click', () => {
        stage.waveCurve.splice(idx, 1);
        renderRows();
        drawCurve();
      });

      row.append(
        makeNum('起(s)', seg.startSec, (n) => (seg.startSec = n)),
        makeNum('迄(s)', seg.endSec, (n) => (seg.endSec = n)),
        makeNum('目標怪數', seg.targetCount, (n) => (seg.targetCount = n)),
        makeNum('間隔(s)', seg.spawnInterval, (n) => (seg.spawnInterval = Math.max(0.1, n))),
        makeNum('每批數量', seg.batchSize, (n) => (seg.batchSize = Math.max(1, n))),
        makeNum('HP倍率', seg.hpMult, (n) => (seg.hpMult = Math.max(0.1, n))),
        makeNum('移速倍率', seg.speedMult, (n) => (seg.speedMult = Math.max(0.1, n))),
        delBtn,
      );
      tableWrap.appendChild(row);
    });
    drawCurve();
  };

  addSegBtn.addEventListener('click', () => {
    const last = stage.waveCurve[stage.waveCurve.length - 1];
    const startSec = last ? last.endSec : 0;
    stage.waveCurve.push({
      startSec,
      endSec: startSec + 60,
      targetCount: last ? Math.min(3000, Math.round(last.targetCount * 1.3)) : 200,
      spawnInterval: last ? Math.max(0.25, Number((last.spawnInterval * 0.9).toFixed(2))) : 0.6,
      batchSize: last ? Math.round(last.batchSize * 1.2) : 20,
      hpMult: last ? Number((last.hpMult + 0.5).toFixed(2)) : 1.0,
      speedMult: last ? Number((last.speedMult + 0.05).toFixed(2)) : 1.0,
      weights: [0.5, 0.3, 0.2],
    });
    renderRows();
  });

  renderRows();
  return wrap;
}
