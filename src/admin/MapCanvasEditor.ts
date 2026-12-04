import { FloorStyleId, MapConfig, MapObstacle } from '../data/types.ts';
import {
  createFloorTextureCanvas,
  drawFloorTileVariant,
  FLOOR_STYLE_DEFS,
} from '../render/FloorGenerator.ts';

/**
 * Interactive Canvas2D map editor:
 * - Decorative floor style selector (6 variants per theme) + 1-click fill
 * - Left-click blank to place obstacle, drag existing to move, right-click to delete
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

  if (!map.floorStyle) map.floorStyle = 'grass';
  if (map.floorVariant === undefined) map.floorVariant = -1;
  if (map.floorSeed === undefined) map.floorSeed = 1024;

  // --- Floor Style Bar ---
  const floorBar = document.createElement('div');
  floorBar.style.display = 'flex';
  floorBar.style.flexWrap = 'wrap';
  floorBar.style.gap = '8px';
  floorBar.style.alignItems = 'center';
  floorBar.style.marginBottom = '8px';

  const floorLabel = document.createElement('span');
  floorLabel.style.fontSize = '12px';
  floorLabel.style.color = '#7dd3fc';
  floorLabel.style.fontWeight = '700';
  floorLabel.textContent = '地板裝飾:';

  const styleSel = document.createElement('select');
  for (const s of FLOOR_STYLE_DEFS) {
    const opt = document.createElement('option');
    opt.value = s.id;
    opt.textContent = s.label;
    if (s.id === map.floorStyle) opt.selected = true;
    styleSel.appendChild(opt);
  }

  const varSel = document.createElement('select');
  const rebuildVarOpts = () => {
    varSel.innerHTML = '';
    const mixOpt = document.createElement('option');
    mixOpt.value = '-1';
    mixOpt.textContent = '隨機混搭 (6種防單調)';
    if ((map.floorVariant ?? -1) === -1) mixOpt.selected = true;
    varSel.appendChild(mixOpt);
    for (let v = 0; v < 6; v++) {
      const o = document.createElement('option');
      o.value = String(v);
      o.textContent = `指定樣式 #${v + 1}`;
      if (map.floorVariant === v) o.selected = true;
      varSel.appendChild(o);
    }
  };
  rebuildVarOpts();

  const fillBtn = document.createElement('button');
  fillBtn.className = 'btn primary';
  fillBtn.style.padding = '4px 10px';
  fillBtn.textContent = '一鍵鋪滿';

  floorBar.append(floorLabel, styleSel, varSel, fillBtn);
  wrap.appendChild(floorBar);

  // 6 Variant Swatches Row
  const swatchRow = document.createElement('div');
  swatchRow.style.display = 'flex';
  swatchRow.style.gap = '6px';
  swatchRow.style.alignItems = 'center';
  swatchRow.style.marginBottom = '10px';
  wrap.appendChild(swatchRow);

  let floorPatternCanvas = createFloorTextureCanvas(
    map.floorStyle,
    map.floorVariant,
    map.floorSeed,
  );

  const rebuildFloorPreview = () => {
    floorPatternCanvas = createFloorTextureCanvas(
      map.floorStyle ?? 'grass',
      map.floorVariant ?? -1,
      map.floorSeed ?? 1024,
    );
    renderSwatches();
    draw();
  };

  const renderSwatches = () => {
    swatchRow.innerHTML = '';
    const hint = document.createElement('span');
    hint.style.fontSize = '11px';
    hint.style.color = '#9ca3af';
    hint.textContent = '6種樣式預覽(點擊指定):';
    swatchRow.appendChild(hint);

    for (let v = 0; v < 6; v++) {
      const sc = document.createElement('canvas');
      sc.width = 40;
      sc.height = 40;
      sc.title = `樣式 #${v + 1}`;
      sc.style.borderRadius = '4px';
      sc.style.cursor = 'pointer';
      const isSelected = map.floorVariant === v;
      sc.style.border = isSelected
        ? '2px solid #38bdf8'
        : '1px solid rgba(255,255,255,0.2)';
      const sctx = sc.getContext('2d')!;
      sctx.scale(40 / 64, 40 / 64);
      drawFloorTileVariant(sctx, map.floorStyle ?? 'grass', v, 0, 0, 64);
      sc.addEventListener('click', () => {
        map.floorVariant = map.floorVariant === v ? -1 : v;
        rebuildVarOpts();
        rebuildFloorPreview();
        onMutate();
      });
      swatchRow.appendChild(sc);
    }
  };

  styleSel.addEventListener('change', () => {
    map.floorStyle = styleSel.value as FloorStyleId;
    rebuildFloorPreview();
    onMutate();
  });

  varSel.addEventListener('change', () => {
    map.floorVariant = Number(varSel.value);
    rebuildFloorPreview();
    onMutate();
  });

  fillBtn.addEventListener('click', () => {
    map.floorSeed = Math.floor(Math.random() * 999999) + 1;
    rebuildFloorPreview();
    onMutate();
  });

  // --- Obstacle Toolbar ---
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

    // Tile decorative floor pattern across canvas
    const pat = ctx.createPattern(floorPatternCanvas, 'repeat');
    if (pat) {
      ctx.save();
      ctx.scale(0.32, 0.32);
      ctx.fillStyle = pat;
      ctx.fillRect(0, 0, canvas.width / 0.32, canvas.height / 0.32);
      ctx.restore();
    } else {
      ctx.fillStyle = map.ambientColor || '#111418';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }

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
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
    ctx.lineWidth = 1.5;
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
      ctx.fillStyle = isPit ? 'rgba(3, 105, 161, 0.72)' : '#64748b';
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

  renderSwatches();
  draw();
  return wrap;
}
