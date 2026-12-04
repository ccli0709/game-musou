import { MapConfig, MapObstacle } from '../data/types.ts';

/**
 * Interactive Canvas2D map obstacle placer.
 * Left-click blank to place, drag existing to move, right-click to delete.
 */
export function createMapCanvasEditor(
  map: MapConfig,
  onMutate: () => void,
): HTMLElement {
  const wrap = document.createElement('div');
  wrap.style.marginTop = '12px';
  wrap.style.paddingTop = '10px';
  wrap.style.borderTop = '1px solid rgba(255,255,255,0.08)';

  let activeKind: 'pillar' | 'pit' = 'pillar';
  let activeRadius = 36;
  let draggingIdx = -1;

  // Toolbar
  const bar = document.createElement('div');
  bar.style.display = 'flex';
  bar.style.flexWrap = 'wrap';
  bar.style.gap = '8px';
  bar.style.alignItems = 'center';
  bar.style.marginBottom = '8px';

  const kindSel = document.createElement('select');
  kindSel.innerHTML = `
    <option value="pillar">石柱 (擋人 + 擋子彈)</option>
    <option value="pit">水池 (僅擋人，子彈可過)</option>
  `;
  kindSel.addEventListener('change', () => {
    activeKind = kindSel.value === 'pit' ? 'pit' : 'pillar';
  });

  const radLabel = document.createElement('span');
  radLabel.style.fontSize = '12px';
  radLabel.style.color = '#9ca3af';
  radLabel.textContent = '半徑:';

  const radInput = document.createElement('input');
  radInput.type = 'number';
  radInput.min = '16';
  radInput.max = '96';
  radInput.value = String(activeRadius);
  radInput.style.width = '64px';
  radInput.addEventListener('input', () => {
    activeRadius = Math.max(16, Math.min(96, Number(radInput.value) || 36));
  });

  const clearBtn = document.createElement('button');
  clearBtn.className = 'btn danger';
  clearBtn.style.padding = '4px 10px';
  clearBtn.textContent = '清空障礙物';
  clearBtn.addEventListener('click', () => {
    map.obstacles = [];
    draw();
    onMutate();
  });

  const hint = document.createElement('span');
  hint.style.fontSize = '11px';
  hint.style.color = '#6b7280';
  hint.textContent = '左鍵空白新增 / 拖曳移動 / 右鍵刪除';

  bar.append(kindSel, radLabel, radInput, clearBtn, hint);
  wrap.appendChild(bar);

  const canvas = document.createElement('canvas');
  canvas.width = 560;
  canvas.height = 360;
  canvas.style.width = '100%';
  canvas.style.maxWidth = '560px';
  canvas.style.borderRadius = '8px';
  canvas.style.border = '1px solid rgba(255,255,255,0.16)';
  canvas.style.cursor = 'crosshair';
  canvas.style.display = 'block';
  wrap.appendChild(canvas);

  const ctx = canvas.getContext('2d')!;

  const getBounds = () => ({
    halfW: map.arenaBounds?.halfW ?? 1600,
    halfH: map.arenaBounds?.halfH ?? 1200,
  });

  const worldToCanvas = (wx: number, wy: number) => {
    const { halfW, halfH } = getBounds();
    const pad = 20;
    const scale = Math.min(
      (canvas.width - pad * 2) / (halfW * 2),
      (canvas.height - pad * 2) / (halfH * 2),
    );
    return {
      cx: canvas.width * 0.5 + wx * scale,
      cy: canvas.height * 0.5 + wy * scale,
      scale,
    };
  };

  const canvasToWorld = (clientX: number, clientY: number) => {
    const rect = canvas.getBoundingClientRect();
    const sx = ((clientX - rect.left) / rect.width) * canvas.width;
    const sy = ((clientY - rect.top) / rect.height) * canvas.height;
    const { scale } = worldToCanvas(0, 0);
    return {
      wx: Math.round((sx - canvas.width * 0.5) / scale),
      wy: Math.round((sy - canvas.height * 0.5) / scale),
    };
  };

  const findObstacleAt = (wx: number, wy: number): number => {
    for (let i = map.obstacles.length - 1; i >= 0; i--) {
      const obs = map.obstacles[i];
      if (Math.hypot(wx - obs.x, wy - obs.y) <= Math.max(obs.radius, 24)) {
        return i;
      }
    }
    return -1;
  };

  const draw = () => {
    const { halfW, halfH } = getBounds();
    const { scale } = worldToCanvas(0, 0);

    ctx.fillStyle = map.ambientColor || '#111418';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Arena boundary
    const bw = halfW * 2 * scale;
    const bh = halfH * 2 * scale;
    const bx = canvas.width * 0.5 - bw * 0.5;
    const by = canvas.height * 0.5 - bh * 0.5;
    ctx.strokeStyle = map.arenaBounds ? '#ef4444' : 'rgba(148,163,184,0.35)';
    ctx.lineWidth = 2;
    ctx.setLineDash(map.arenaBounds ? [] : [6, 4]);
    ctx.strokeRect(bx, by, bw, bh);
    ctx.setLineDash([]);

    // Player spawn safe circle at (0,0)
    const center = worldToCanvas(0, 0);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.5)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(center.cx, center.cy, 120 * scale, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(center.cx, center.cy, 4, 0, Math.PI * 2);
    ctx.fill();

    // Obstacles
    for (const obs of map.obstacles) {
      const p = worldToCanvas(obs.x, obs.y);
      const r = Math.max(4, obs.radius * scale);
      const isPit = obs.kind === 'pit';
      ctx.fillStyle = isPit ? 'rgba(3, 105, 161, 0.65)' : '#64748b';
      ctx.strokeStyle = isPit ? '#38bdf8' : '#cbd5e1';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(p.cx, p.cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  };

  canvas.addEventListener('mousedown', (e) => {
    const { wx, wy } = canvasToWorld(e.clientX, e.clientY);
    if (e.button === 2) return;
    const hit = findObstacleAt(wx, wy);
    if (hit !== -1) {
      draggingIdx = hit;
    } else {
      const obs: MapObstacle = {
        x: wx,
        y: wy,
        radius: activeRadius,
        kind: activeKind,
        blocksProjectiles: activeKind === 'pillar',
      };
      map.obstacles.push(obs);
      draggingIdx = map.obstacles.length - 1;
      draw();
      onMutate();
    }
  });

  window.addEventListener('mousemove', (e) => {
    if (draggingIdx === -1) return;
    const obs = map.obstacles[draggingIdx];
    if (!obs) return;
    const { wx, wy } = canvasToWorld(e.clientX, e.clientY);
    obs.x = wx;
    obs.y = wy;
    draw();
  });

  window.addEventListener('mouseup', () => {
    if (draggingIdx !== -1) {
      draggingIdx = -1;
      onMutate();
    }
  });

  canvas.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    const { wx, wy } = canvasToWorld(e.clientX, e.clientY);
    const hit = findObstacleAt(wx, wy);
    if (hit !== -1) {
      map.obstacles.splice(hit, 1);
      draw();
      onMutate();
    }
  });

  draw();
  return wrap;
}
