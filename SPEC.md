# Web 2.5D 割草遊戲 — 技術開發規格書 (SPEC)

> **Status**: `COMPLETED (M1–M9 Implemented)` | **Last Updated**: 2026-12-04  
> **Target**: Web 2.5D Survivors-like 割草遊戲（支援 1,500–3,000 實體同屏 @ 60 FPS）

---

## 1. 決策紀錄 (Decision Log)

| ID | 類別 | 決策項目 | 狀態 | 結論與工程意義 |
| :--- | :--- | :--- | :--- | :--- |
| D-01 | 視覺架構 | 2.5D 渲染模式 | `LOCKED` | **純 2D 偽 2.5D**：斜俯視角 (`PERSPECTIVE_Y_SCALE = 0.75`) + Fake-Z (`z >= 0`) + Y-Sort + 獨立地面陰影層 |
| D-02 | 核心玩法 | 戰鬥與操作模型 | `LOCKED` | **Survivors-like**：純移動走位 + 全自動武器循環 + 經驗拾取升級 |
| D-03 | 效能目標 | 同屏實體規模 | `LOCKED` | **1,500 – 3,000 怪同屏**：嚴格 Zero-GC SoA (`TypedArray`) + Swap-and-Pop |
| D-04 | 技術棧 | 渲染引擎與工具鏈 | `LOCKED` | **TypeScript + Vite + PixiJS v8** |
| D-05 | 空間查詢 | 碰撞與尋路演算法 | `LOCKED` | **Flat Int32Array Spatial Hash Grid** + 直接朝向玩家向量 + 軟性分離推擠 |
| D-06 | 地圖世界 | 場地與地形模式 | `LOCKED` | **無限平鋪草原/荒野**：TilingSprite 無限滾動背景，無硬障礙物 |
| D-07 | 渲染批次 | 3k 實體 Y-Sort | `LOCKED` | **PixiJS v8 `ParticleContainer` + O(N) Y-Bucket Counting Sort**（單 Atlas 低 Draw Call） |
| D-08 | UI 框架 | HUD 與選單層 | `LOCKED` | **原生 HTML/CSS Overlay + 輕量狀態訂閱**，與 Canvas 迴圈完全解耦 |
| D-09 | 美術策略 | 初期資源管線 | `LOCKED` | **程式化生成佔位 Atlas (Graybox)**，驗證手感與 3k 怪效能後替換 |
| G-01 | 局內節奏 | 單局時長 | `LOCKED` | **短局快節奏 3–5 分鐘**：高密度刷怪與快速數值膨脹，3 分鐘精英潮、5 分鐘 Boss 決戰 |
| G-02 | 構築系統 | 武器與被動槽位 | `LOCKED` | **6 武器 + 6 被動 + 超武合成 (Evolution)**，全資料驅動 (Data-Driven Configs) |
| G-03 | 2.5D 物理 | Fake-Z 戰鬥互動 | `LOCKED` | **Z 軸支援擊飛、彈跳、拋物線投射物與地面陰影**；命中判定仍在 XY 平面 + Z 高度容差 |
| A-01 | 後台儲存 | CMS 資料同步架構 | `LOCKED` | **Vite Dev Middleware 本地寫檔** (`public/data/*.json`)：零外部 DB、改完即生效、支援 Git 版控 |
| A-02 | 闖關成長 | 局外進度與難度模型 | `LOCKED` | **關卡解鎖 + 局外天賦強化 (魂晶/金幣) + 三階難度**（普通 1.0x / 困難 1.6x / 煉獄 2.5x） |
| A-03 | 地圖劇情 | 場景互動與敘事系統 | `LOCKED` | **多主題地圖（邊界/障礙物/濾鏡）+ 事件驅動對話劇情**（開戰/波次/Boss/通關觸發） |
| A-04 | 後台入口 | Admin UI 隔離方式 | `LOCKED` | **Vite Multi-Page (`/admin.html`)**：與遊戲主 Bundle 隔離，含關卡時間軸預覽與關聯校驗 |

---

## 2. 系統架構與模擬迴圈

### 2.1 目錄結構
```text
src/
├── main.ts                 # 啟動入口、Pixi Application 初始化、Loop 綁定
├── core/
│   ├── GameLoop.ts         # Fixed Timestep (60Hz, dt=1/60) + Accumulator + Max Frame Skip
│   ├── InputManager.ts     # 鍵盤 (WASD/Arrows) + 虛擬搖桿 (Touch/Mouse Drag) 統一正規化向量
│   ├── PRNG.ts             # Mulberry32 確定性亂數生成器（利於壓測與重現）
│   └── GameState.ts        # 全局狀態機 (TITLE / PLAYING / LEVEL_UP / PAUSED / GAME_OVER)
├── ecs/
│   ├── EnemyPool.ts        # SoA TypedArrays (MAX_ENEMIES = 4096)
│   ├── ProjectilePool.ts   # SoA TypedArrays (MAX_PROJECTILES = 2048)
│   ├── PickupPool.ts       # SoA TypedArrays (MAX_PICKUPS = 4096)
│   └── DamageTextPool.ts   # SoA TypedArrays (MAX_TEXTS = 512)
├── spatial/
│   └── SpatialHashGrid.ts  # Zero-GC Flat Int32Array Linked-List Grid
├── systems/
│   ├── MovementSystem.ts   # 玩家移動、怪物追擊 + 軟性推擠、Fake-Z 重力/彈跳整合
│   ├── WeaponSystem.ts     # 6 武器冷卻計時、自動索敵 (Spatial Grid)、投射物生成
│   ├── CollisionSystem.ts  # 投射物 vs 怪物、怪物 vs 玩家 (i-frames)、拾取半徑吸取
│   ├── WaveSpawner.ts      # 0:00~5:00 時間軸刷怪曲線、螢幕外環形生成、精英/Boss 事件
│   └── UpgradeSystem.ts    # 經驗計算、3 選 1 池抽樣、超武合成檢定
├── render/
│   ├── AtlasGenerator.ts   # M1 用 Canvas 2D 程式化生成單張 Sprite Atlas (含純白閃白幀)
│   ├── WorldRenderer.ts    # TilingSprite 地面 + 攝影機跟隨 (Lerp + Screen Shake)
│   ├── BatchRenderer.ts    # 陰影層 / 掉落物層 / 實體層 (O(N) Y-Bucket Sort) / 投射物層
│   └── DamageTextRenderer.ts # BitmapText Pool 渲染
├── data/
│   ├── weapons.ts          # 武器 & 超武靜態數值表
│   ├── passives.ts         # 被動道具數值表
│   ├── enemies.ts          # 怪物類型 (體型、血量、速度、經驗值、抗擊飛係數)
│   └── waves.ts            # 3–5 分鐘快節奏波次表
└── ui/
    ├── HudOverlay.ts       # 血條、經驗條、計時器、擊殺數、武器/被動圖示欄、FPS/Entity Debug
    └── LevelUpModal.ts     # 3 選 1 升級卡片、超武提示
```

### 2.2 Fixed Timestep 迴圈規範
- **邏輯更新 (`fixedUpdate`)**：固定 `FIXED_DT = 1 / 60` 秒（`16.666ms`）。
- **Spiral of Death 防護**：單幀 `frameDt` 上限鉗制為 `0.1s`（最多追趕 6 次 fixed step）。
- **Zero-GC 鐵律**：`fixedUpdate` 內嚴禁 `new`、`[]` 字面量分配、`Map/Set` 動態寫入、`Array.prototype.map/filter/sort`。所有暫存結果寫入模組級預配置緩衝區（如 `scratchIds = new Int32Array(256)`）。

---

## 3. 2.5D 空間座標與 Fake-Z 物理模型

### 3.1 座標系統與螢幕投影
- 世界邏輯座標為 `(x, y, z)`：
  - `(x, y)`：地面平面座標（用於所有移動、距離、Spatial Grid 碰撞）。
  - `z >= 0`：離地高度（正值向上）。
- **投影常數**：`PERSPECTIVE_Y_SCALE = 0.75`（模擬約 48° 斜俯視角，壓縮縱軸距離感）。
- **攝影機變換**：
  $$\text{groundScreenX} = (x - \text{camX}) + \text{halfW}$$
  $$\text{groundScreenY} = (y - \text{camY}) \times 0.75 + \text{halfH}$$
  $$\text{bodyScreenY} = \text{groundScreenY} - z$$

### 3.2 地面陰影表現
- 陰影固定渲染於 `(groundScreenX, groundScreenY)`。
- 隨高度 `z` 動態衰減（無需每幀配置物件，直接在寫入 `ShadowLayer` Particle 時計算）：
  - `shadowScale = Math.max(0.35, 1.0 - z * 0.004)`
  - `shadowAlpha = Math.max(0.15, 0.55 - z * 0.003)`

### 3.3 Fake-Z 物理積分 (每 `fixedUpdate`)
```ts
// 適用於被擊飛的怪物與拋物線投射物
vz[i] -= GRAVITY * dt; // GRAVITY ≈ 1400 px/s²
z[i] += vz[i] * dt;
if (z[i] <= 0) {
  z[i] = 0;
  if (vz[i] < -BOUNCE_THRESHOLD) {
    vz[i] = -vz[i] * restitution; // 彈跳衰減 (怪物 ~0.25, 彈跳炸彈 ~0.65)
  } else {
    vz[i] = 0;
  }
}
```
- **Z 軸命中容差**：地面武器僅判定 `z[enemy] < 60`（避免飛太高打不到）；對空/爆炸/AOE 武器忽略 Z 軸或使用球體距離。

---

## 4. SoA 記憶體佈局 (Structure of Arrays)

所有動態實體池採用 **Dense Array + Swap-and-Pop** 刪除機制：`count` 代表當前活躍數量，活躍索引永遠佔據 `[0, count - 1]`，系統遍歷時為連續記憶體掃描（Cache-friendly）。

### 4.1 `EnemyPool` (`MAX_ENEMIES = 4096`)
| 欄位 | TypedArray | 單位 / 用途 |
| :--- | :--- | :--- |
| `x, y, z` | `Float32Array` | 世界座標 |
| `vx, vy, vz` | `Float32Array` | 速度向量（含擊退殘餘速度與 Z 軸擊飛） |
| `hp, maxHp` | `Float32Array` | 血量 |
| `speed` | `Float32Array` | 基礎移動速度 |
| `radius` | `Float32Array` | 碰撞/分離半徑 |
| `flashTimer` | `Float32Array` | 受擊閃白剩餘時間 (>0 時切換為白化幀或 Tint) |
| `knockbackResist` | `Float32Array` | 抗擊退係數 (`0.0` ~ `1.0`, Boss 可設 `0.95`) |
| `typeId` | `Uint16Array` | 對應 `enemies.ts` 靜態表索引 |
| `animTime` | `Float32Array` | 行走動畫計時器 |
| `flags` | `Uint8Array` | Bitmask: `isElite(1)`, `isBoss(2)`, `facingLeft(4)` |

### 4.2 `ProjectilePool` (`MAX_PROJECTILES = 2048`)
| 欄位 | TypedArray | 用途 |
| :--- | :--- | :--- |
| `x, y, z` | `Float32Array` | 世界座標 |
| `vx, vy, vz` | `Float32Array` | 速度（拋物線型投射物受 `GRAVITY` 影響） |
| `damage` | `Float32Array` | 傷害值 |
| `radius` | `Float32Array` | 命中半徑 |
| `ttl` | `Float32Array` | 剩餘存活秒數 |
| `pierce` | `Int16Array` | 剩餘穿透次數 (`-1` 為無限穿透如光環/迴旋鏢) |
| `weaponId` | `Uint16Array` | 來源武器（用於擊殺/DPS 統計與特殊行為分派） |
| `hitCooldown` | `Float32Array` | 持續型/穿透型武器之單體再命中冷卻 |

### 4.3 `PickupPool` (`MAX_PICKUPS = 4096`)
- 經驗寶石、磁鐵、回血道具。
- **防爆池機制 (Gem Merging)**：當 `count > 3500` 時，新掉落的經驗值直接累加到距離最近的一顆現有寶石上並升級其 `tier`（藍 -> 綠 -> 紅），保證永遠不溢出 `MAX_PICKUPS`。

---

## 5. 空間索引：Flat Spatial Hash Grid

用於「怪物間軟性分離」與「武器自動索敵 / 投射物命中判定」，時間複雜度均攤 $O(1)$ 查詢。

### 5.1 結構設計 (Zero-GC Linked List)
- **Cell 大小**：`CELL_SIZE = 64` px（涵蓋多數小怪直徑的 1.5~2 倍）。
- **Grid 維度**：採用空間雜湊（Hash Table）覆蓋無限地圖，無需限制世界邊界：
  - `HASH_BUCKETS = 8192`（2 的冪次，可用 `& 8191` 取代 `%`）。
  - `bucketHead = new Int32Array(HASH_BUCKETS)`（每幀開頭 `.fill(-1)`）。
  - `nextInBucket = new Int32Array(MAX_ENEMIES)`（儲存同桶下一個敵人 index）。
- **雜湊函式**：
  ```ts
  const cx = Math.floor(x * INV_CELL_SIZE);
  const cy = Math.floor(y * INV_CELL_SIZE);
  const hash = ((cx * 73856093) ^ (cy * 19349663)) & 8191;
  ```

### 5.2 怪物軟性分離 (Soft Separation)
- 為了效能與割草「怪海推擠感」，**不需要精確剛體碰撞**。
- 每隻怪僅檢查自身所在 Cell 與相鄰 8 個 Cell（共 9 格），且最多取樣前 `K = 8` 隻鄰居計算斥力向量：
  - 若 `distSq < (rA + rB)²`，施加推開位移 `push = (minDist - dist) * 0.35`。
  - 確保 3,000 隻怪在螢幕內不會完全重疊成一團，同時 CPU 耗時壓在 `< 1.5ms/frame`。

---

## 6. 渲染管線 (PixiJS v8)

### 6.1 圖層順序 (Scene Graph)
```text
Stage (Container)
├── WorldGround (TilingSprite)       // 隨攝影機捲動之地面紋理
├── ShadowLayer (ParticleContainer)  // 所有實體地面橢圓陰影 (1 Draw Call)
├── PickupLayer (ParticleContainer)  // 經驗寶石與道具 (1 Draw Call)
├── EntityLayer (ParticleContainer)  // 玩家 + 3,000 怪物 (經 Y-Bucket Sort, 1 Draw Call)
├── ProjectileLayer (ParticleContainer) // 投射物與地面刀光/AOE (1 Draw Call)
└── DamageTextLayer (Container)      // BitmapText Pool (受限於 MAX_TEXTS=512 避免文字過載)
```
> **總 Draw Call 目標**：全場景控制在 **6 ~ 10 Draw Calls** 以內。

### 6.2 $O(N)$ Y-Bucket Counting Sort (解決 2.5D 遮擋)
`ParticleContainer` 不自動做 Y-sort。在每幀渲染同步階段執行 Counting Sort：
1. 僅對「攝影機視口內 + 緩衝區 (Padding 128px)」的實體進行渲染（Frustum Culling）。
2. 將螢幕 `groundScreenY` 量化為 `NUM_BUCKETS = 256` 個水平條帶（每條帶約 4~5px 高度，人眼無法察覺同條帶內的 Z-fighting）。
3. 兩次線性掃描（計數 -> 前綴和 -> 填入排序索引 `sortedIndices`），將排序後的 `Particle` 屬性寫入 `EntityLayer` buffer。
4. **複雜度**：$O(N + 256)$，完全無 JS `Array.sort` 回呼開銷。

### 6.3 受擊閃白實作
- 在單張 Sprite Atlas 生成時，為每個角色幀旁邊自動烘焙一張「純白剪影幀」（或使用 `Particle.color` tint 配合高亮度底圖）。
- 當 `flashTimer[i] > 0` 時，直接將該 `Particle` 的 `texture` 指向對應的純白幀（零 Shader 切換，維持 1 Draw Call）。

---

## 7. 核心玩法與 3–5 分鐘快節奏設計

### 7.1 武器與超武系統 (6 + 6)
- **武器類型涵蓋 2.5D 特性**：
  1. **直擊投射物**（如飛刀/魔法彈）：直線貫穿，受朝向或最近敵人引導。
  2. **拋物線爆破**（如聖水/炸彈）：利用 `Fake-Z` 拋出弧線，落地產生 XY 範圍傷害與**Z 軸擊飛 (`vz > 0`)**。
  3. **環繞/軌道**（如旋轉書本/飛輪）：繞玩家旋轉，自帶擊退。
  4. **近戰扇形/橫掃**（如大劍/鞭子）：高傷害大範圍，強擊退與明顯 2.5D 刀光。
- **超武合成條件**：主武器 Lv.MAX (Lv.5) + 對應被動 Lv.1 以上 -> 下次升級或精英怪掉落寶箱直接進化。

### 7.2 3–5 分鐘波次節奏 (`waves.ts`)
| 時間區間 | 刷怪密度 (目標同屏) | 怪物組成與事件 |
| :--- | :--- | :--- |
| `0:00 – 1:00` | 30 → 150 | 基礎史萊姆/哥布林，快速讓玩家升至 Lv.4 拿到 2–3 把武器 |
| `1:00 – 2:30` | 200 → 800 | 混入高移速衝鋒怪、高血量盾兵（高 `knockbackResist`） |
| `2:30 – 3:00` | 800 → 1,500 | **小高潮**：第一隻精英怪 + 圍城圓環怪潮 (Ring Spawn) |
| `3:00 – 4:30` | 1,500 → 2,800 | **割草巔峰**：大量脆皮群怪 + 精英小隊，測試超武清場與 3k 幀率 |
| `4:30 – 5:00` | 1,000 + Boss | **終局 Boss 降臨**：Boss 具備跳躍砸地 (`Fake-Z`) 與召喚怪海技能 |

---

## 8. 開發里程碑 (Milestones)

- **M1：核心骨架與 3k 怪效能壓測 (Graybox)** `[COMPLETED]`
  - Vite + TS + PixiJS v8 初始化、Fixed Timestep Loop (`src/core/GameLoop.ts`)。
  - `AtlasGenerator` (`src/render/AtlasGenerator.ts`) 產出幾何色塊 + 陰影 + 白幀。
  - `EnemyPool` (`src/ecs/EnemyPool.ts`) + `SpatialHashGrid` (`src/spatial/SpatialHashGrid.ts`) + `BatchRenderer` (`src/render/BatchRenderer.ts`) (Y-Bucket Sort)。
  - **驗收**：`tsc --noEmit && vite build` 通過；預設生成 1,500 隻、支援即時 `+500` / `+3000` 壓測與 Sim/Render 耗時監控。
- **M2：玩家操控、Fake-Z 物理與首把武器** `[COMPLETED]`
  - WASD/搖桿移動、攝影機平滑跟隨 + Tiling 地面、玩家受擊 i-frames 與閃爍回饋。
  - 實作 `ProjectilePool` (`src/ecs/ProjectilePool.ts`)、`WeaponSystem` (`src/systems/WeaponSystem.ts`)、`CollisionSystem` (`src/systems/CollisionSystem.ts`)。
  - 自動索敵扇形飛刀 + Fake-Z 拋物線爆破炸彈（AOE 擊飛 + 地面陰影縮放 + 爆破光環 VFX + 受擊閃白）。
  - 實作 `DamageTextPool` (`src/ecs/DamageTextPool.ts`) 與 `DamageTextRenderer` (`src/render/DamageTextRenderer.ts`)。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M13：戰術暫停情報面板 (`Q` 鍵) 與戰後武器 DPS 儀表板** `[COMPLETED]`
  - **戰時 `Q` 鍵暫停面板** ([PauseModal.ts](file:///d:/Repositories/game-musou/src/ui/PauseModal.ts))：暫停模擬並顯示主角目前武器（等級/EVO、單擊預估傷害、累計傷害/DPS）、本地圖怪物實時縮放數值與 AI 類型、以及地圖地形障礙物統計與效果。
  - **武器累計傷害與結算 DPS 儀表板**：`ProjectilePool` 新增 `sourceId`、`PlayerBuild` 新增 `damageStats` (`Float64Array`)，`WeaponSystem` / `CollisionSystem` / `HazardSystem` 零 GC 累加各武器與無雙技總傷害，通關或戰敗時渲染總傷害、DPS 與佔比長條圖。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M12：多角色職業系統 (`characters.json` + CMS 分頁 + 魂晶解鎖)** `[COMPLETED]`
  - 新增 `public/data/characters.json` 定義 4 位差異化角色（劍豪、爆破手、雷法師、影刃遊俠）與專屬機制（衝刺劍氣 `dashSlash`、炸藥桶 `2.5x` 增傷、經驗 `+25%` 等）。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 支援大廳切換、魂晶解鎖與角色色調渲染 (`BatchRenderer`)。
  - CMS (`/admin.html`) 與 `vite-plugin-cms.ts` 新增「角色職業」分頁 CRUD、武器 ID 引用校驗與隨機生成。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M13：戰術暫停情報面板 (`Q` 鍵) 與戰後武器 DPS 儀表板** `[COMPLETED]`
  - **戰時 `Q` 鍵暫停面板** ([PauseModal.ts](file:///d:/Repositories/game-musou/src/ui/PauseModal.ts))：暫停模擬並顯示主角目前武器（等級/EVO、單擊預估傷害、累計傷害/DPS）、本地圖怪物實時縮放數值與 AI 類型、以及地圖地形障礙物統計與效果。
  - **武器累計傷害與結算 DPS 儀表板**：`ProjectilePool` 新增 `sourceId`、`PlayerBuild` 新增 `damageStats` (`Float64Array`)，`WeaponSystem` / `CollisionSystem` / `HazardSystem` 零 GC 累加各武器與無雙技總傷害，通關或戰敗時渲染總傷害、DPS 與佔比長條圖。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M11：無雙主動技（Dash / 無雙亂舞）與進階怪物 AI（衝鋒怪 / 遠程法師）** `[COMPLETED]`
  - **無雙亂舞 (`E` 鍵)**：擊殺累積無雙槽（未滿 100% 前每秒隨時間遞減 `2.5`，達 100% 後不遞減；滿槽時主角呈現微紅脈動並於頭頂顯示 `💢` 生氣符號），施放 `0.42s` 慢動作 + `540px` 全屏斬擊傷害 + 強制 Fake-Z 擊飛 (`480 vz`) + 強震動 + **依角色專武觸發專屬狂暴發動動畫**（8向劍氣/8連拋物線爆彈/14道天雷柱/24向千刃齊射等）。
  - **主動閃避衝刺 (`Space` / `Shift`)**：`1.4s` CD，`0.22s` 高速衝刺 + `0.25s` 無敵幀 + 風紋殘影；衝刺期間免疫毒沼/尖刺並撞飛小怪，衝刺後恢復期顯示喘氣霧氣與汗珠符號。
  - **衝鋒怪 (Charger)**：`EnemyPool` 新增 `aiKind/aiState/aiTimer`；進入 `260px` 蓄力 `0.8s`（地面紅線預警）後高速直線衝撞，撞石柱暈眩 `1.6s`、撞炸藥桶直接引爆。
  - **遠程法師 (Ranged)**：`ProjectilePool` 新增 `isEnemy` 旗標；保持 `210–340px` 距離發射慢速敵彈，可被石柱與炸藥桶攔截。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M13：戰術暫停情報面板 (`Q` 鍵) 與戰後武器 DPS 儀表板** `[COMPLETED]`
  - **戰時 `Q` 鍵暫停面板** ([PauseModal.ts](file:///d:/Repositories/game-musou/src/ui/PauseModal.ts))：暫停模擬並顯示主角目前武器（等級/EVO、單擊預估傷害、累計傷害/DPS）、本地圖怪物實時縮放數值與 AI 類型、以及地圖地形障礙物統計與效果。
  - **武器累計傷害與結算 DPS 儀表板**：`ProjectilePool` 新增 `sourceId`、`PlayerBuild` 新增 `damageStats` (`Float64Array`)，`WeaponSystem` / `CollisionSystem` / `HazardSystem` 零 GC 累加各武器與無雙技總傷害，通關或戰敗時渲染總傷害、DPS 與佔比長條圖。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M12：多角色職業系統 (`characters.json` + CMS 分頁 + 魂晶解鎖)** `[COMPLETED]`
  - 新增 `public/data/characters.json` 定義 4 位差異化角色（劍豪、爆破手、雷法師、影刃遊俠）與專屬機制（衝刺劍氣 `dashSlash`、炸藥桶 `2.5x` 增傷、經驗 `+25%` 等）。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 支援大廳切換、魂晶解鎖與角色色調渲染 (`BatchRenderer`)。
  - CMS (`/admin.html`) 與 `vite-plugin-cms.ts` 新增「角色職業」分頁 CRUD、武器 ID 引用校驗與隨機生成。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M13：戰術暫停情報面板 (`Q` 鍵) 與戰後武器 DPS 儀表板** `[COMPLETED]`
  - **戰時 `Q` 鍵暫停面板** ([PauseModal.ts](file:///d:/Repositories/game-musou/src/ui/PauseModal.ts))：暫停模擬並顯示主角目前武器（等級/EVO、單擊預估傷害、累計傷害/DPS）、本地圖怪物實時縮放數值與 AI 類型、以及地圖地形障礙物統計與效果。
  - **武器累計傷害與結算 DPS 儀表板**：`ProjectilePool` 新增 `sourceId`、`PlayerBuild` 新增 `damageStats` (`Float64Array`)，`WeaponSystem` / `CollisionSystem` / `HazardSystem` 零 GC 累加各武器與無雙技總傷害，通關或戰敗時渲染總傷害、DPS 與佔比長條圖。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M3：經驗系統、升級三選一與 HTML HUD** `[COMPLETED]`
  - `PickupPool` (`src/ecs/PickupPool.ts`) 實作經驗寶石、磁鐵、回血肉塊與 `>= 3500` Gem Merging 防溢池合併。
  - `PickupSystem` (`src/systems/PickupSystem.ts`) 實作掉落 Fake-Z 彈跳與磁吸收集。
  - `GameState` (`src/core/GameState.ts`) 與 `UpgradeSystem` (`src/systems/UpgradeSystem.ts`) 實作等級曲線與動態 3 選 1 構築池。
  - `HudOverlay` (`src/ui/HudOverlay.ts`)、`LevelUpModal` (`src/ui/LevelUpModal.ts`，支援滑鼠與 `1/2/3` 鍵快選) 與 `Game Over` 重來迴圈。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M13：戰術暫停情報面板 (`Q` 鍵) 與戰後武器 DPS 儀表板** `[COMPLETED]`
  - **戰時 `Q` 鍵暫停面板** ([PauseModal.ts](file:///d:/Repositories/game-musou/src/ui/PauseModal.ts))：暫停模擬並顯示主角目前武器（等級/EVO、單擊預估傷害、累計傷害/DPS）、本地圖怪物實時縮放數值與 AI 類型、以及地圖地形障礙物統計與效果。
  - **武器累計傷害與結算 DPS 儀表板**：`ProjectilePool` 新增 `sourceId`、`PlayerBuild` 新增 `damageStats` (`Float64Array`)，`WeaponSystem` / `CollisionSystem` / `HazardSystem` 零 GC 累加各武器與無雙技總傷害，通關或戰敗時渲染總傷害、DPS 與佔比長條圖。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M12：多角色職業系統 (`characters.json` + CMS 分頁 + 魂晶解鎖)** `[COMPLETED]`
  - 新增 `public/data/characters.json` 定義 4 位差異化角色（劍豪、爆破手、雷法師、影刃遊俠）與專屬機制（衝刺劍氣 `dashSlash`、炸藥桶 `2.5x` 增傷、經驗 `+25%` 等）。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 支援大廳切換、魂晶解鎖與角色色調渲染 (`BatchRenderer`)。
  - CMS (`/admin.html`) 與 `vite-plugin-cms.ts` 新增「角色職業」分頁 CRUD、武器 ID 引用校驗與隨機生成。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M13：戰術暫停情報面板 (`Q` 鍵) 與戰後武器 DPS 儀表板** `[COMPLETED]`
  - **戰時 `Q` 鍵暫停面板** ([PauseModal.ts](file:///d:/Repositories/game-musou/src/ui/PauseModal.ts))：暫停模擬並顯示主角目前武器（等級/EVO、單擊預估傷害、累計傷害/DPS）、本地圖怪物實時縮放數值與 AI 類型、以及地圖地形障礙物統計與效果。
  - **武器累計傷害與結算 DPS 儀表板**：`ProjectilePool` 新增 `sourceId`、`PlayerBuild` 新增 `damageStats` (`Float64Array`)，`WeaponSystem` / `CollisionSystem` / `HazardSystem` 零 GC 累加各武器與無雙技總傷害，通關或戰敗時渲染總傷害、DPS 與佔比長條圖。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M11：無雙主動技（Dash / 無雙亂舞）與進階怪物 AI（衝鋒怪 / 遠程法師）** `[COMPLETED]`
  - **無雙亂舞 (`E` 鍵)**：擊殺累積無雙槽（未滿 100% 前每秒隨時間遞減 `2.5`，達 100% 後不遞減；滿槽時主角呈現微紅脈動並於頭頂顯示 `💢` 生氣符號），施放 `0.42s` 慢動作 + `540px` 全屏斬擊傷害 + 強制 Fake-Z 擊飛 (`480 vz`) + 強震動 + **依角色專武觸發專屬狂暴發動動畫**（8向劍氣/8連拋物線爆彈/14道天雷柱/24向千刃齊射等）。
  - **主動閃避衝刺 (`Space` / `Shift`)**：`1.4s` CD，`0.22s` 高速衝刺 + `0.25s` 無敵幀 + 風紋殘影；衝刺期間免疫毒沼/尖刺並撞飛小怪，衝刺後恢復期顯示喘氣霧氣與汗珠符號。
  - **衝鋒怪 (Charger)**：`EnemyPool` 新增 `aiKind/aiState/aiTimer`；進入 `260px` 蓄力 `0.8s`（地面紅線預警）後高速直線衝撞，撞石柱暈眩 `1.6s`、撞炸藥桶直接引爆。
  - **遠程法師 (Ranged)**：`ProjectilePool` 新增 `isEnemy` 旗標；保持 `210–340px` 距離發射慢速敵彈，可被石柱與炸藥桶攔截。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M13：戰術暫停情報面板 (`Q` 鍵) 與戰後武器 DPS 儀表板** `[COMPLETED]`
  - **戰時 `Q` 鍵暫停面板** ([PauseModal.ts](file:///d:/Repositories/game-musou/src/ui/PauseModal.ts))：暫停模擬並顯示主角目前武器（等級/EVO、單擊預估傷害、累計傷害/DPS）、本地圖怪物實時縮放數值與 AI 類型、以及地圖地形障礙物統計與效果。
  - **武器累計傷害與結算 DPS 儀表板**：`ProjectilePool` 新增 `sourceId`、`PlayerBuild` 新增 `damageStats` (`Float64Array`)，`WeaponSystem` / `CollisionSystem` / `HazardSystem` 零 GC 累加各武器與無雙技總傷害，通關或戰敗時渲染總傷害、DPS 與佔比長條圖。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M12：多角色職業系統 (`characters.json` + CMS 分頁 + 魂晶解鎖)** `[COMPLETED]`
  - 新增 `public/data/characters.json` 定義 4 位差異化角色（劍豪、爆破手、雷法師、影刃遊俠）與專屬機制（衝刺劍氣 `dashSlash`、炸藥桶 `2.5x` 增傷、經驗 `+25%` 等）。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 支援大廳切換、魂晶解鎖與角色色調渲染 (`BatchRenderer`)。
  - CMS (`/admin.html`) 與 `vite-plugin-cms.ts` 新增「角色職業」分頁 CRUD、武器 ID 引用校驗與隨機生成。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M13：戰術暫停情報面板 (`Q` 鍵) 與戰後武器 DPS 儀表板** `[COMPLETED]`
  - **戰時 `Q` 鍵暫停面板** ([PauseModal.ts](file:///d:/Repositories/game-musou/src/ui/PauseModal.ts))：暫停模擬並顯示主角目前武器（等級/EVO、單擊預估傷害、累計傷害/DPS）、本地圖怪物實時縮放數值與 AI 類型、以及地圖地形障礙物統計與效果。
  - **武器累計傷害與結算 DPS 儀表板**：`ProjectilePool` 新增 `sourceId`、`PlayerBuild` 新增 `damageStats` (`Float64Array`)，`WeaponSystem` / `CollisionSystem` / `HazardSystem` 零 GC 累加各武器與無雙技總傷害，通關或戰敗時渲染總傷害、DPS 與佔比長條圖。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M4：6 武器 + 6 被動 + 超武合成 + 5 分鐘波次** `[COMPLETED]`
  - 資料驅動表：[weapons.ts](file:///d:/Repositories/game-musou/src/data/weapons.ts)、[passives.ts](file:///d:/Repositories/game-musou/src/data/passives.ts)、[waves.ts](file:///d:/Repositories/game-musou/src/data/waves.ts)。
  - `WeaponSystem` (`src/systems/WeaponSystem.ts`) 與 `CollisionSystem` (`src/systems/CollisionSystem.ts`) 支援 6 武器（飛刀、拋物線爆彈、護體飛輪、裂空重鞭、召雷術、迴旋戰斧）與 Lv.6 超武進化（含吸血、多連爆、常駐輪舞等）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 實作 5 分鐘波次曲線、1:30/2:30/3:30 精英圍城與 4:30 Fake-Z 跳躍砸地 Boss 戰、Boss 血條與 Victory 結算。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M13：戰術暫停情報面板 (`Q` 鍵) 與戰後武器 DPS 儀表板** `[COMPLETED]`
  - **戰時 `Q` 鍵暫停面板** ([PauseModal.ts](file:///d:/Repositories/game-musou/src/ui/PauseModal.ts))：暫停模擬並顯示主角目前武器（等級/EVO、單擊預估傷害、累計傷害/DPS）、本地圖怪物實時縮放數值與 AI 類型、以及地圖地形障礙物統計與效果。
  - **武器累計傷害與結算 DPS 儀表板**：`ProjectilePool` 新增 `sourceId`、`PlayerBuild` 新增 `damageStats` (`Float64Array`)，`WeaponSystem` / `CollisionSystem` / `HazardSystem` 零 GC 累加各武器與無雙技總傷害，通關或戰敗時渲染總傷害、DPS 與佔比長條圖。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M12：多角色職業系統 (`characters.json` + CMS 分頁 + 魂晶解鎖)** `[COMPLETED]`
  - 新增 `public/data/characters.json` 定義 4 位差異化角色（劍豪、爆破手、雷法師、影刃遊俠）與專屬機制（衝刺劍氣 `dashSlash`、炸藥桶 `2.5x` 增傷、經驗 `+25%` 等）。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 支援大廳切換、魂晶解鎖與角色色調渲染 (`BatchRenderer`)。
  - CMS (`/admin.html`) 與 `vite-plugin-cms.ts` 新增「角色職業」分頁 CRUD、武器 ID 引用校驗與隨機生成。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M13：戰術暫停情報面板 (`Q` 鍵) 與戰後武器 DPS 儀表板** `[COMPLETED]`
  - **戰時 `Q` 鍵暫停面板** ([PauseModal.ts](file:///d:/Repositories/game-musou/src/ui/PauseModal.ts))：暫停模擬並顯示主角目前武器（等級/EVO、單擊預估傷害、累計傷害/DPS）、本地圖怪物實時縮放數值與 AI 類型、以及地圖地形障礙物統計與效果。
  - **武器累計傷害與結算 DPS 儀表板**：`ProjectilePool` 新增 `sourceId`、`PlayerBuild` 新增 `damageStats` (`Float64Array`)，`WeaponSystem` / `CollisionSystem` / `HazardSystem` 零 GC 累加各武器與無雙技總傷害，通關或戰敗時渲染總傷害、DPS 與佔比長條圖。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M11：無雙主動技（Dash / 無雙亂舞）與進階怪物 AI（衝鋒怪 / 遠程法師）** `[COMPLETED]`
  - **無雙亂舞 (`E` 鍵)**：擊殺累積無雙槽（未滿 100% 前每秒隨時間遞減 `2.5`，達 100% 後不遞減；滿槽時主角呈現微紅脈動並於頭頂顯示 `💢` 生氣符號），施放 `0.42s` 慢動作 + `540px` 全屏斬擊傷害 + 強制 Fake-Z 擊飛 (`480 vz`) + 強震動 + **依角色專武觸發專屬狂暴發動動畫**（8向劍氣/8連拋物線爆彈/14道天雷柱/24向千刃齊射等）。
  - **主動閃避衝刺 (`Space` / `Shift`)**：`1.4s` CD，`0.22s` 高速衝刺 + `0.25s` 無敵幀 + 風紋殘影；衝刺期間免疫毒沼/尖刺並撞飛小怪，衝刺後恢復期顯示喘氣霧氣與汗珠符號。
  - **衝鋒怪 (Charger)**：`EnemyPool` 新增 `aiKind/aiState/aiTimer`；進入 `260px` 蓄力 `0.8s`（地面紅線預警）後高速直線衝撞，撞石柱暈眩 `1.6s`、撞炸藥桶直接引爆。
  - **遠程法師 (Ranged)**：`ProjectilePool` 新增 `isEnemy` 旗標；保持 `210–340px` 距離發射慢速敵彈，可被石柱與炸藥桶攔截。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M13：戰術暫停情報面板 (`Q` 鍵) 與戰後武器 DPS 儀表板** `[COMPLETED]`
  - **戰時 `Q` 鍵暫停面板** ([PauseModal.ts](file:///d:/Repositories/game-musou/src/ui/PauseModal.ts))：暫停模擬並顯示主角目前武器（等級/EVO、單擊預估傷害、累計傷害/DPS）、本地圖怪物實時縮放數值與 AI 類型、以及地圖地形障礙物統計與效果。
  - **武器累計傷害與結算 DPS 儀表板**：`ProjectilePool` 新增 `sourceId`、`PlayerBuild` 新增 `damageStats` (`Float64Array`)，`WeaponSystem` / `CollisionSystem` / `HazardSystem` 零 GC 累加各武器與無雙技總傷害，通關或戰敗時渲染總傷害、DPS 與佔比長條圖。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M12：多角色職業系統 (`characters.json` + CMS 分頁 + 魂晶解鎖)** `[COMPLETED]`
  - 新增 `public/data/characters.json` 定義 4 位差異化角色（劍豪、爆破手、雷法師、影刃遊俠）與專屬機制（衝刺劍氣 `dashSlash`、炸藥桶 `2.5x` 增傷、經驗 `+25%` 等）。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 支援大廳切換、魂晶解鎖與角色色調渲染 (`BatchRenderer`)。
  - CMS (`/admin.html`) 與 `vite-plugin-cms.ts` 新增「角色職業」分頁 CRUD、武器 ID 引用校驗與隨機生成。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M13：戰術暫停情報面板 (`Q` 鍵) 與戰後武器 DPS 儀表板** `[COMPLETED]`
  - **戰時 `Q` 鍵暫停面板** ([PauseModal.ts](file:///d:/Repositories/game-musou/src/ui/PauseModal.ts))：暫停模擬並顯示主角目前武器（等級/EVO、單擊預估傷害、累計傷害/DPS）、本地圖怪物實時縮放數值與 AI 類型、以及地圖地形障礙物統計與效果。
  - **武器累計傷害與結算 DPS 儀表板**：`ProjectilePool` 新增 `sourceId`、`PlayerBuild` 新增 `damageStats` (`Float64Array`)，`WeaponSystem` / `CollisionSystem` / `HazardSystem` 零 GC 累加各武器與無雙技總傷害，通關或戰敗時渲染總傷害、DPS 與佔比長條圖。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M5：打擊感調優與美術替換接口** `[COMPLETED]`
  - `SoundBank` (`src/audio/SoundBank.ts`)：Web Audio API 程式合成音效池，具分通道節流冷卻（`hit`, `explosion`, `lightning`, `gem`, `levelUp`, `playerHit`, `bossSlam`）防爆音與 `M` 鍵 / HUD 靜音切換。
  - Screen Shake 攝影機震動（爆彈、Boss 砸地、玩家受擊觸發，渲染端衰減不影響模擬座標）。
  - `AtlasLoader` (`src/render/AtlasLoader.ts`)：外部 PixiJS JSON Sprite Sheet 載入接口，支援逐幀 fallback 至 `createGrayboxAtlas()`。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M13：戰術暫停情報面板 (`Q` 鍵) 與戰後武器 DPS 儀表板** `[COMPLETED]`
  - **戰時 `Q` 鍵暫停面板** ([PauseModal.ts](file:///d:/Repositories/game-musou/src/ui/PauseModal.ts))：暫停模擬並顯示主角目前武器（等級/EVO、單擊預估傷害、累計傷害/DPS）、本地圖怪物實時縮放數值與 AI 類型、以及地圖地形障礙物統計與效果。
  - **武器累計傷害與結算 DPS 儀表板**：`ProjectilePool` 新增 `sourceId`、`PlayerBuild` 新增 `damageStats` (`Float64Array`)，`WeaponSystem` / `CollisionSystem` / `HazardSystem` 零 GC 累加各武器與無雙技總傷害，通關或戰敗時渲染總傷害、DPS 與佔比長條圖。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M12：多角色職業系統 (`characters.json` + CMS 分頁 + 魂晶解鎖)** `[COMPLETED]`
  - 新增 `public/data/characters.json` 定義 4 位差異化角色（劍豪、爆破手、雷法師、影刃遊俠）與專屬機制（衝刺劍氣 `dashSlash`、炸藥桶 `2.5x` 增傷、經驗 `+25%` 等）。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 支援大廳切換、魂晶解鎖與角色色調渲染 (`BatchRenderer`)。
  - CMS (`/admin.html`) 與 `vite-plugin-cms.ts` 新增「角色職業」分頁 CRUD、武器 ID 引用校驗與隨機生成。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M13：戰術暫停情報面板 (`Q` 鍵) 與戰後武器 DPS 儀表板** `[COMPLETED]`
  - **戰時 `Q` 鍵暫停面板** ([PauseModal.ts](file:///d:/Repositories/game-musou/src/ui/PauseModal.ts))：暫停模擬並顯示主角目前武器（等級/EVO、單擊預估傷害、累計傷害/DPS）、本地圖怪物實時縮放數值與 AI 類型、以及地圖地形障礙物統計與效果。
  - **武器累計傷害與結算 DPS 儀表板**：`ProjectilePool` 新增 `sourceId`、`PlayerBuild` 新增 `damageStats` (`Float64Array`)，`WeaponSystem` / `CollisionSystem` / `HazardSystem` 零 GC 累加各武器與無雙技總傷害，通關或戰敗時渲染總傷害、DPS 與佔比長條圖。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M11：無雙主動技（Dash / 無雙亂舞）與進階怪物 AI（衝鋒怪 / 遠程法師）** `[COMPLETED]`
  - **無雙亂舞 (`E` 鍵)**：擊殺累積無雙槽（未滿 100% 前每秒隨時間遞減 `2.5`，達 100% 後不遞減；滿槽時主角呈現微紅脈動並於頭頂顯示 `💢` 生氣符號），施放 `0.42s` 慢動作 + `540px` 全屏斬擊傷害 + 強制 Fake-Z 擊飛 (`480 vz`) + 強震動 + **依角色專武觸發專屬狂暴發動動畫**（8向劍氣/8連拋物線爆彈/14道天雷柱/24向千刃齊射等）。
  - **主動閃避衝刺 (`Space` / `Shift`)**：`1.4s` CD，`0.22s` 高速衝刺 + `0.25s` 無敵幀 + 風紋殘影；衝刺期間免疫毒沼/尖刺並撞飛小怪，衝刺後恢復期顯示喘氣霧氣與汗珠符號。
  - **衝鋒怪 (Charger)**：`EnemyPool` 新增 `aiKind/aiState/aiTimer`；進入 `260px` 蓄力 `0.8s`（地面紅線預警）後高速直線衝撞，撞石柱暈眩 `1.6s`、撞炸藥桶直接引爆。
  - **遠程法師 (Ranged)**：`ProjectilePool` 新增 `isEnemy` 旗標；保持 `210–340px` 距離發射慢速敵彈，可被石柱與炸藥桶攔截。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M13：戰術暫停情報面板 (`Q` 鍵) 與戰後武器 DPS 儀表板** `[COMPLETED]`
  - **戰時 `Q` 鍵暫停面板** ([PauseModal.ts](file:///d:/Repositories/game-musou/src/ui/PauseModal.ts))：暫停模擬並顯示主角目前武器（等級/EVO、單擊預估傷害、累計傷害/DPS）、本地圖怪物實時縮放數值與 AI 類型、以及地圖地形障礙物統計與效果。
  - **武器累計傷害與結算 DPS 儀表板**：`ProjectilePool` 新增 `sourceId`、`PlayerBuild` 新增 `damageStats` (`Float64Array`)，`WeaponSystem` / `CollisionSystem` / `HazardSystem` 零 GC 累加各武器與無雙技總傷害，通關或戰敗時渲染總傷害、DPS 與佔比長條圖。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M12：多角色職業系統 (`characters.json` + CMS 分頁 + 魂晶解鎖)** `[COMPLETED]`
  - 新增 `public/data/characters.json` 定義 4 位差異化角色（劍豪、爆破手、雷法師、影刃遊俠）與專屬機制（衝刺劍氣 `dashSlash`、炸藥桶 `2.5x` 增傷、經驗 `+25%` 等）。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 支援大廳切換、魂晶解鎖與角色色調渲染 (`BatchRenderer`)。
  - CMS (`/admin.html`) 與 `vite-plugin-cms.ts` 新增「角色職業」分頁 CRUD、武器 ID 引用校驗與隨機生成。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M13：戰術暫停情報面板 (`Q` 鍵) 與戰後武器 DPS 儀表板** `[COMPLETED]`
  - **戰時 `Q` 鍵暫停面板** ([PauseModal.ts](file:///d:/Repositories/game-musou/src/ui/PauseModal.ts))：暫停模擬並顯示主角目前武器（等級/EVO、單擊預估傷害、累計傷害/DPS）、本地圖怪物實時縮放數值與 AI 類型、以及地圖地形障礙物統計與效果。
  - **武器累計傷害與結算 DPS 儀表板**：`ProjectilePool` 新增 `sourceId`、`PlayerBuild` 新增 `damageStats` (`Float64Array`)，`WeaponSystem` / `CollisionSystem` / `HazardSystem` 零 GC 累加各武器與無雙技總傷害，通關或戰敗時渲染總傷害、DPS 與佔比長條圖。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。

### 外部美術替換規範 (`AtlasLoader`)
傳入 `loadGameAtlas('/assets/atlas.json')` 即可替換以下 Frame 名稱（缺漏幀自動保留 Graybox 佔位圖）：
- 場景與陰影：`ground_tile`, `shadow`
- 角色與怪物：`player_0..1`, `enemy_normal_0..1`, `enemy_flash`, `enemy_fast_0..1`, `enemy_tank_0..1`, `enemy_boss_0..1`
- 投射物與 VFX：`proj_knife`, `proj_bomb`, `proj_orbit`, `proj_boomerang`, `vfx_explosion`, `vfx_slash`, `vfx_lightning`
- 掉落物：`gem_0..2`, `pickup_magnet`, `pickup_heal`

---

## 9. 闖關模型與 CMS 後台擴充規格 (Phase 2: M6–M9)

### 9.1 資料驅動內容庫 (`public/data/*.json`)
將原本寫死在 `src/data/*.ts` 的設定全面外移為可由後台編輯的 JSON 集合，透過唯一 `id` 進行關聯檢查：

```text
public/data/
├── enemies.json    # 怪物原型：id, name, baseHp, baseSpeed, radius, kbResist, spriteKey, tint, flags
├── weapons.json    # 武器與超武數值：id, name, evoName, evoPassiveId, levels[1..6] (cd, dmg, count, pierce, area)
├── passives.json   # 被動數值：id, name, statKey, perLevelDelta, maxLevel
├── maps.json       # 地圖主題：id, name, groundTileKey, ambientTint, arenaBounds(nullable), obstacles[]
├── events.json     # 戰場事件：id, name, triggerType, triggerValue, actionType, payload (圍城/精英/補給/天候)
├── stories.json    # 劇情對話腳本：id, title, lines[{ speaker, portraitKey, text, side }]
└── stages.json     # 關卡總表：id, order, name, mapId, waveCurve[], eventIds[], bossId, storyHooks{}, rewards
```

### 9.2 闖關難度與局外成長 (Campaign & Meta-Progression)
- **三階難度倍率**：
  - `NORMAL`：`hpMult = 1.0`, `speedMult = 1.0`, `rewardMult = 1.0`
  - `HARD`：`hpMult = 1.6`, `speedMult = 1.12`, `rewardMult = 1.6`（需先通關該關卡 `NORMAL` 解鎖）
  - `HELL`：`hpMult = 2.5`, `speedMult = 1.25`, `rewardMult = 2.5`（需先通關該關卡 `HARD` 解鎖）
- **局外存檔 (`localStorage: musou_save_v1`)**：
  - 紀錄：`unlockedStageOrder`、各關卡已通關最高難度、`souls`（魂晶貨幣）、`talents`（局外永久天賦等級：基礎攻擊、最大生命、移動速度、經驗倍率、復活次數）。
  - 進入關卡時將 `talents` 加成注入 `PlayerState` 與 `PlayerBuild` 初始值。

### 9.3 多主題地圖與事件/劇情引擎
- **地圖邊界、地板裝飾與障礙物 (`MapConfig`)**：
  - `floorStyle` (`grass | sand | badlands | old_tile`) + `floorVariant` (`-1` = 6 種變體混搭鋪滿，`0..5` = 指定單一樣式) + `floorSeed`：透過 `FloorGenerator` (`src/render/FloorGenerator.ts`) 合成 `512x512` (8x8) 無縫多樣態地面貼圖供 `TilingSprite` 使用（維持 1 Draw Call 且連續擺放不單調）。
  - `arenaBounds`：若為 `null` 維持無限平鋪；若設定 `{ halfW, halfH }` 則在 `MovementSystem` 中將玩家與怪物位置鉗制於邊界內並繪製邊界警戒線。
  - `obstacles`：靜態/互動圓形地形物件陣列 `{ x, y, radius, kind, blocksMovement, blocksProjectiles }`，共支援 **9 種類型**（除 `barrel` 外皆常駐，負面效果採**敵我皆生效**雙刃劍機制）：
    1. `pillar`（石柱）：擋移動 + 擋低空投射物。
    2. `pit`（深水池）：可通過；敵我移速降至 `1/3`，主角無雙隨時間衰減變為 `3 倍`（若已滿 100% 則立即降至 `80%` 被迫冷靜）。
    3. `barrel`（炸藥桶）：擋移動 + 擋投射物；具獨立血量 (`60 HP`)，受擊歸零後點燃引線 (`1.2s` 閃爍跳火預警) → 持續 `1.0s` 猛烈爆破（每 `0.2s` 對 `165px` 敵我造成大量 AOE 傷害與 Fake-Z 擊飛）→ `8.0s` 後自動重生。
    4. `poison_swamp`（毒沼澤）：可通過；移速 `-30%`，每 `0.5s` 中毒扣血（敵我皆傷）。
    5. `spikes`（尖刺地）：可通過；每 `0.4s` 造成穿刺傷害與微幅擊退閃白（敵我皆傷）。
    6. `ice`（滑行冰面）：可通過；移速 `+35%`，玩家附帶低摩擦慣性滑行。
    7. `lava`（間歇熔岩）：可通過；平時隨時冒泡與冒出少量火星，每 `4.0s` 週期噴發（`3.0s` 閃爍蓄熱 / `1.0s` 大噴發高傷 + Fake-Z 擊飛，敵我皆傷）。
    8. `heal_zone`（靈脈回復陣）：可通過；玩家站立其中每秒回復 `8 HP`。
    9. `wind_boost`（加速風場）：可通過；踩入獲得 `1.5s` `+60%` 移速加成。
- **事件與劇情排程 (`EventRunner` & `StoryOverlay`)**：
  - 觸發時機：`ON_START`、`ON_TIME(sec)`、`ON_KILLS(n)`、`ON_BOSS_SPAWN`、`ON_VICTORY`。
  - 觸發劇情時暫停模擬迴圈 (`phase = 'STORY'`)，顯示對話框（支援打字機跳過與空白鍵推進），結束後自動恢復或執行對應戰場事件（如刷出伏兵或空投磁鐵）。

### 9.4 Vite 本地 CMS 後台 (`/admin.html`)
- **Vite Multi-Page 設定**：`vite.config.ts` 新增 `rollupOptions.input: { game: 'index.html', admin: 'admin.html' }`，確保遊戲本體不載入任何後台 UI 程式碼。
- **Dev Server Middleware (`vite-plugin-cms.ts`)**：
  - `GET /api/cms/all`：一次讀取 `public/data/*.json` 回傳。
  - `PUT /api/cms/:collection`：接收 JSON payload，執行**型別與引用完整性校驗**（例如檢查 `stages.json` 引用的 `mapId` / `bossId` / `eventIds` 是否存在），通過後寫回 `public/data/<collection>.json`。
- **後台管理模組**：
  1. **怪物庫**：CRUD + 數值/抗擊退/旗標設定。
  2. **武器與被動庫**：6 階數值曲線編輯 + 超武配方綁定。
  3. **地圖編輯器**：主題配色、邊界大小設定、Canvas 點擊擺放/刪除障礙物。
  4. **事件與劇情編輯器**：對話腳本順序編輯、觸發條件與事件動作設定。
  5. **關卡編排器**：視覺化波次時間軸（0:00–5:00 曲線預覽）+ 關聯事件/劇情掛載 + 一鍵「跳轉測試該關卡」按鈕。

### 9.5 擴充里程碑 (M6–M9)
- **M6：資料層抽離與關卡選擇 / 局外天賦系統** `[COMPLETED]`
  - 建立 `public/data/*.json`（`enemies`, `weapons`, `passives`, `maps`, `events`, `stories`, `stages`）與執行期 `ContentLoader` (`src/data/ContentLoader.ts`)。
  - 實作 `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`)：支援 3 個漸進關卡、Normal/Hard/Hell 難度倍率與解鎖、5 種局外魂晶天賦強化與 URL `?stage=&diff=` 直連啟動。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M13：戰術暫停情報面板 (`Q` 鍵) 與戰後武器 DPS 儀表板** `[COMPLETED]`
  - **戰時 `Q` 鍵暫停面板** ([PauseModal.ts](file:///d:/Repositories/game-musou/src/ui/PauseModal.ts))：暫停模擬並顯示主角目前武器（等級/EVO、單擊預估傷害、累計傷害/DPS）、本地圖怪物實時縮放數值與 AI 類型、以及地圖地形障礙物統計與效果。
  - **武器累計傷害與結算 DPS 儀表板**：`ProjectilePool` 新增 `sourceId`、`PlayerBuild` 新增 `damageStats` (`Float64Array`)，`WeaponSystem` / `CollisionSystem` / `HazardSystem` 零 GC 累加各武器與無雙技總傷害，通關或戰敗時渲染總傷害、DPS 與佔比長條圖。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M12：多角色職業系統 (`characters.json` + CMS 分頁 + 魂晶解鎖)** `[COMPLETED]`
  - 新增 `public/data/characters.json` 定義 4 位差異化角色（劍豪、爆破手、雷法師、影刃遊俠）與專屬機制（衝刺劍氣 `dashSlash`、炸藥桶 `2.5x` 增傷、經驗 `+25%` 等）。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 支援大廳切換、魂晶解鎖與角色色調渲染 (`BatchRenderer`)。
  - CMS (`/admin.html`) 與 `vite-plugin-cms.ts` 新增「角色職業」分頁 CRUD、武器 ID 引用校驗與隨機生成。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M13：戰術暫停情報面板 (`Q` 鍵) 與戰後武器 DPS 儀表板** `[COMPLETED]`
  - **戰時 `Q` 鍵暫停面板** ([PauseModal.ts](file:///d:/Repositories/game-musou/src/ui/PauseModal.ts))：暫停模擬並顯示主角目前武器（等級/EVO、單擊預估傷害、累計傷害/DPS）、本地圖怪物實時縮放數值與 AI 類型、以及地圖地形障礙物統計與效果。
  - **武器累計傷害與結算 DPS 儀表板**：`ProjectilePool` 新增 `sourceId`、`PlayerBuild` 新增 `damageStats` (`Float64Array`)，`WeaponSystem` / `CollisionSystem` / `HazardSystem` 零 GC 累加各武器與無雙技總傷害，通關或戰敗時渲染總傷害、DPS 與佔比長條圖。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M11：無雙主動技（Dash / 無雙亂舞）與進階怪物 AI（衝鋒怪 / 遠程法師）** `[COMPLETED]`
  - **無雙亂舞 (`E` 鍵)**：擊殺累積無雙槽（未滿 100% 前每秒隨時間遞減 `2.5`，達 100% 後不遞減；滿槽時主角呈現微紅脈動並於頭頂顯示 `💢` 生氣符號），施放 `0.42s` 慢動作 + `540px` 全屏斬擊傷害 + 強制 Fake-Z 擊飛 (`480 vz`) + 強震動 + **依角色專武觸發專屬狂暴發動動畫**（8向劍氣/8連拋物線爆彈/14道天雷柱/24向千刃齊射等）。
  - **主動閃避衝刺 (`Space` / `Shift`)**：`1.4s` CD，`0.22s` 高速衝刺 + `0.25s` 無敵幀 + 風紋殘影；衝刺期間免疫毒沼/尖刺並撞飛小怪，衝刺後恢復期顯示喘氣霧氣與汗珠符號。
  - **衝鋒怪 (Charger)**：`EnemyPool` 新增 `aiKind/aiState/aiTimer`；進入 `260px` 蓄力 `0.8s`（地面紅線預警）後高速直線衝撞，撞石柱暈眩 `1.6s`、撞炸藥桶直接引爆。
  - **遠程法師 (Ranged)**：`ProjectilePool` 新增 `isEnemy` 旗標；保持 `210–340px` 距離發射慢速敵彈，可被石柱與炸藥桶攔截。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M13：戰術暫停情報面板 (`Q` 鍵) 與戰後武器 DPS 儀表板** `[COMPLETED]`
  - **戰時 `Q` 鍵暫停面板** ([PauseModal.ts](file:///d:/Repositories/game-musou/src/ui/PauseModal.ts))：暫停模擬並顯示主角目前武器（等級/EVO、單擊預估傷害、累計傷害/DPS）、本地圖怪物實時縮放數值與 AI 類型、以及地圖地形障礙物統計與效果。
  - **武器累計傷害與結算 DPS 儀表板**：`ProjectilePool` 新增 `sourceId`、`PlayerBuild` 新增 `damageStats` (`Float64Array`)，`WeaponSystem` / `CollisionSystem` / `HazardSystem` 零 GC 累加各武器與無雙技總傷害，通關或戰敗時渲染總傷害、DPS 與佔比長條圖。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M12：多角色職業系統 (`characters.json` + CMS 分頁 + 魂晶解鎖)** `[COMPLETED]`
  - 新增 `public/data/characters.json` 定義 4 位差異化角色（劍豪、爆破手、雷法師、影刃遊俠）與專屬機制（衝刺劍氣 `dashSlash`、炸藥桶 `2.5x` 增傷、經驗 `+25%` 等）。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 支援大廳切換、魂晶解鎖與角色色調渲染 (`BatchRenderer`)。
  - CMS (`/admin.html`) 與 `vite-plugin-cms.ts` 新增「角色職業」分頁 CRUD、武器 ID 引用校驗與隨機生成。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M13：戰術暫停情報面板 (`Q` 鍵) 與戰後武器 DPS 儀表板** `[COMPLETED]`
  - **戰時 `Q` 鍵暫停面板** ([PauseModal.ts](file:///d:/Repositories/game-musou/src/ui/PauseModal.ts))：暫停模擬並顯示主角目前武器（等級/EVO、單擊預估傷害、累計傷害/DPS）、本地圖怪物實時縮放數值與 AI 類型、以及地圖地形障礙物統計與效果。
  - **武器累計傷害與結算 DPS 儀表板**：`ProjectilePool` 新增 `sourceId`、`PlayerBuild` 新增 `damageStats` (`Float64Array`)，`WeaponSystem` / `CollisionSystem` / `HazardSystem` 零 GC 累加各武器與無雙技總傷害，通關或戰敗時渲染總傷害、DPS 與佔比長條圖。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M7：多主題地圖、障礙物碰撞與事件/劇情引擎** `[COMPLETED]`
  - `MovementSystem` (`src/systems/MovementSystem.ts`) 支援競技場邊界鉗制與靜態圓形障礙物 $O(K_{obs})$ 推擠。
  - `BatchRenderer` (`src/render/BatchRenderer.ts`) 實作 `setMap()`：主題地面色調、紅色邊界警戒線與 2.5D 石柱障礙物渲染。
  - `EventRunner` (`src/systems/EventRunner.ts`) 與 `StoryOverlay` (`src/ui/StoryOverlay.ts`) 實現資料驅動戰場事件橫幅與開戰/Boss/通關對話腳本（支援 `Space` 推進 / `Esc` 跳過）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M13：戰術暫停情報面板 (`Q` 鍵) 與戰後武器 DPS 儀表板** `[COMPLETED]`
  - **戰時 `Q` 鍵暫停面板** ([PauseModal.ts](file:///d:/Repositories/game-musou/src/ui/PauseModal.ts))：暫停模擬並顯示主角目前武器（等級/EVO、單擊預估傷害、累計傷害/DPS）、本地圖怪物實時縮放數值與 AI 類型、以及地圖地形障礙物統計與效果。
  - **武器累計傷害與結算 DPS 儀表板**：`ProjectilePool` 新增 `sourceId`、`PlayerBuild` 新增 `damageStats` (`Float64Array`)，`WeaponSystem` / `CollisionSystem` / `HazardSystem` 零 GC 累加各武器與無雙技總傷害，通關或戰敗時渲染總傷害、DPS 與佔比長條圖。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M12：多角色職業系統 (`characters.json` + CMS 分頁 + 魂晶解鎖)** `[COMPLETED]`
  - 新增 `public/data/characters.json` 定義 4 位差異化角色（劍豪、爆破手、雷法師、影刃遊俠）與專屬機制（衝刺劍氣 `dashSlash`、炸藥桶 `2.5x` 增傷、經驗 `+25%` 等）。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 支援大廳切換、魂晶解鎖與角色色調渲染 (`BatchRenderer`)。
  - CMS (`/admin.html`) 與 `vite-plugin-cms.ts` 新增「角色職業」分頁 CRUD、武器 ID 引用校驗與隨機生成。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M13：戰術暫停情報面板 (`Q` 鍵) 與戰後武器 DPS 儀表板** `[COMPLETED]`
  - **戰時 `Q` 鍵暫停面板** ([PauseModal.ts](file:///d:/Repositories/game-musou/src/ui/PauseModal.ts))：暫停模擬並顯示主角目前武器（等級/EVO、單擊預估傷害、累計傷害/DPS）、本地圖怪物實時縮放數值與 AI 類型、以及地圖地形障礙物統計與效果。
  - **武器累計傷害與結算 DPS 儀表板**：`ProjectilePool` 新增 `sourceId`、`PlayerBuild` 新增 `damageStats` (`Float64Array`)，`WeaponSystem` / `CollisionSystem` / `HazardSystem` 零 GC 累加各武器與無雙技總傷害，通關或戰敗時渲染總傷害、DPS 與佔比長條圖。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M11：無雙主動技（Dash / 無雙亂舞）與進階怪物 AI（衝鋒怪 / 遠程法師）** `[COMPLETED]`
  - **無雙亂舞 (`E` 鍵)**：擊殺累積無雙槽（未滿 100% 前每秒隨時間遞減 `2.5`，達 100% 後不遞減；滿槽時主角呈現微紅脈動並於頭頂顯示 `💢` 生氣符號），施放 `0.42s` 慢動作 + `540px` 全屏斬擊傷害 + 強制 Fake-Z 擊飛 (`480 vz`) + 強震動 + **依角色專武觸發專屬狂暴發動動畫**（8向劍氣/8連拋物線爆彈/14道天雷柱/24向千刃齊射等）。
  - **主動閃避衝刺 (`Space` / `Shift`)**：`1.4s` CD，`0.22s` 高速衝刺 + `0.25s` 無敵幀 + 風紋殘影；衝刺期間免疫毒沼/尖刺並撞飛小怪，衝刺後恢復期顯示喘氣霧氣與汗珠符號。
  - **衝鋒怪 (Charger)**：`EnemyPool` 新增 `aiKind/aiState/aiTimer`；進入 `260px` 蓄力 `0.8s`（地面紅線預警）後高速直線衝撞，撞石柱暈眩 `1.6s`、撞炸藥桶直接引爆。
  - **遠程法師 (Ranged)**：`ProjectilePool` 新增 `isEnemy` 旗標；保持 `210–340px` 距離發射慢速敵彈，可被石柱與炸藥桶攔截。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M13：戰術暫停情報面板 (`Q` 鍵) 與戰後武器 DPS 儀表板** `[COMPLETED]`
  - **戰時 `Q` 鍵暫停面板** ([PauseModal.ts](file:///d:/Repositories/game-musou/src/ui/PauseModal.ts))：暫停模擬並顯示主角目前武器（等級/EVO、單擊預估傷害、累計傷害/DPS）、本地圖怪物實時縮放數值與 AI 類型、以及地圖地形障礙物統計與效果。
  - **武器累計傷害與結算 DPS 儀表板**：`ProjectilePool` 新增 `sourceId`、`PlayerBuild` 新增 `damageStats` (`Float64Array`)，`WeaponSystem` / `CollisionSystem` / `HazardSystem` 零 GC 累加各武器與無雙技總傷害，通關或戰敗時渲染總傷害、DPS 與佔比長條圖。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M12：多角色職業系統 (`characters.json` + CMS 分頁 + 魂晶解鎖)** `[COMPLETED]`
  - 新增 `public/data/characters.json` 定義 4 位差異化角色（劍豪、爆破手、雷法師、影刃遊俠）與專屬機制（衝刺劍氣 `dashSlash`、炸藥桶 `2.5x` 增傷、經驗 `+25%` 等）。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 支援大廳切換、魂晶解鎖與角色色調渲染 (`BatchRenderer`)。
  - CMS (`/admin.html`) 與 `vite-plugin-cms.ts` 新增「角色職業」分頁 CRUD、武器 ID 引用校驗與隨機生成。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M13：戰術暫停情報面板 (`Q` 鍵) 與戰後武器 DPS 儀表板** `[COMPLETED]`
  - **戰時 `Q` 鍵暫停面板** ([PauseModal.ts](file:///d:/Repositories/game-musou/src/ui/PauseModal.ts))：暫停模擬並顯示主角目前武器（等級/EVO、單擊預估傷害、累計傷害/DPS）、本地圖怪物實時縮放數值與 AI 類型、以及地圖地形障礙物統計與效果。
  - **武器累計傷害與結算 DPS 儀表板**：`ProjectilePool` 新增 `sourceId`、`PlayerBuild` 新增 `damageStats` (`Float64Array`)，`WeaponSystem` / `CollisionSystem` / `HazardSystem` 零 GC 累加各武器與無雙技總傷害，通關或戰敗時渲染總傷害、DPS 與佔比長條圖。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M8：Vite CMS Middleware 與 `/admin.html` 基礎 CRUD** `[COMPLETED]`
  - 實作 `vite-plugin-cms.ts` (`GET /api/cms/all`, `PUT /api/cms/:collection`) 含跨表引用完整性校驗（檢查武器被動、關卡地圖/Boss/事件/劇情 ID）。
  - `vite.config.ts` 設定 Multi-Page 隔離打包（`dist/admin.html` 與 `dist/index.html` 完全分離）。
  - 建立 `admin.html`、`src/admin/cmsClient.ts`、`src/admin/adminMain.ts` 與 `src/admin/randomGenerator.ts` 實現 7 大分頁 CRUD、測試跳轉與「一鍵合理難度梯度隨機重新生成」（可自訂生成數量，含引用關聯與防重疊障礙物生成）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M13：戰術暫停情報面板 (`Q` 鍵) 與戰後武器 DPS 儀表板** `[COMPLETED]`
  - **戰時 `Q` 鍵暫停面板** ([PauseModal.ts](file:///d:/Repositories/game-musou/src/ui/PauseModal.ts))：暫停模擬並顯示主角目前武器（等級/EVO、單擊預估傷害、累計傷害/DPS）、本地圖怪物實時縮放數值與 AI 類型、以及地圖地形障礙物統計與效果。
  - **武器累計傷害與結算 DPS 儀表板**：`ProjectilePool` 新增 `sourceId`、`PlayerBuild` 新增 `damageStats` (`Float64Array`)，`WeaponSystem` / `CollisionSystem` / `HazardSystem` 零 GC 累加各武器與無雙技總傷害，通關或戰敗時渲染總傷害、DPS 與佔比長條圖。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M12：多角色職業系統 (`characters.json` + CMS 分頁 + 魂晶解鎖)** `[COMPLETED]`
  - 新增 `public/data/characters.json` 定義 4 位差異化角色（劍豪、爆破手、雷法師、影刃遊俠）與專屬機制（衝刺劍氣 `dashSlash`、炸藥桶 `2.5x` 增傷、經驗 `+25%` 等）。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 支援大廳切換、魂晶解鎖與角色色調渲染 (`BatchRenderer`)。
  - CMS (`/admin.html`) 與 `vite-plugin-cms.ts` 新增「角色職業」分頁 CRUD、武器 ID 引用校驗與隨機生成。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M13：戰術暫停情報面板 (`Q` 鍵) 與戰後武器 DPS 儀表板** `[COMPLETED]`
  - **戰時 `Q` 鍵暫停面板** ([PauseModal.ts](file:///d:/Repositories/game-musou/src/ui/PauseModal.ts))：暫停模擬並顯示主角目前武器（等級/EVO、單擊預估傷害、累計傷害/DPS）、本地圖怪物實時縮放數值與 AI 類型、以及地圖地形障礙物統計與效果。
  - **武器累計傷害與結算 DPS 儀表板**：`ProjectilePool` 新增 `sourceId`、`PlayerBuild` 新增 `damageStats` (`Float64Array`)，`WeaponSystem` / `CollisionSystem` / `HazardSystem` 零 GC 累加各武器與無雙技總傷害，通關或戰敗時渲染總傷害、DPS 與佔比長條圖。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M11：無雙主動技（Dash / 無雙亂舞）與進階怪物 AI（衝鋒怪 / 遠程法師）** `[COMPLETED]`
  - **無雙亂舞 (`E` 鍵)**：擊殺累積無雙槽（未滿 100% 前每秒隨時間遞減 `2.5`，達 100% 後不遞減；滿槽時主角呈現微紅脈動並於頭頂顯示 `💢` 生氣符號），施放 `0.42s` 慢動作 + `540px` 全屏斬擊傷害 + 強制 Fake-Z 擊飛 (`480 vz`) + 強震動 + **依角色專武觸發專屬狂暴發動動畫**（8向劍氣/8連拋物線爆彈/14道天雷柱/24向千刃齊射等）。
  - **主動閃避衝刺 (`Space` / `Shift`)**：`1.4s` CD，`0.22s` 高速衝刺 + `0.25s` 無敵幀 + 風紋殘影；衝刺期間免疫毒沼/尖刺並撞飛小怪，衝刺後恢復期顯示喘氣霧氣與汗珠符號。
  - **衝鋒怪 (Charger)**：`EnemyPool` 新增 `aiKind/aiState/aiTimer`；進入 `260px` 蓄力 `0.8s`（地面紅線預警）後高速直線衝撞，撞石柱暈眩 `1.6s`、撞炸藥桶直接引爆。
  - **遠程法師 (Ranged)**：`ProjectilePool` 新增 `isEnemy` 旗標；保持 `210–340px` 距離發射慢速敵彈，可被石柱與炸藥桶攔截。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M13：戰術暫停情報面板 (`Q` 鍵) 與戰後武器 DPS 儀表板** `[COMPLETED]`
  - **戰時 `Q` 鍵暫停面板** ([PauseModal.ts](file:///d:/Repositories/game-musou/src/ui/PauseModal.ts))：暫停模擬並顯示主角目前武器（等級/EVO、單擊預估傷害、累計傷害/DPS）、本地圖怪物實時縮放數值與 AI 類型、以及地圖地形障礙物統計與效果。
  - **武器累計傷害與結算 DPS 儀表板**：`ProjectilePool` 新增 `sourceId`、`PlayerBuild` 新增 `damageStats` (`Float64Array`)，`WeaponSystem` / `CollisionSystem` / `HazardSystem` 零 GC 累加各武器與無雙技總傷害，通關或戰敗時渲染總傷害、DPS 與佔比長條圖。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M12：多角色職業系統 (`characters.json` + CMS 分頁 + 魂晶解鎖)** `[COMPLETED]`
  - 新增 `public/data/characters.json` 定義 4 位差異化角色（劍豪、爆破手、雷法師、影刃遊俠）與專屬機制（衝刺劍氣 `dashSlash`、炸藥桶 `2.5x` 增傷、經驗 `+25%` 等）。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 支援大廳切換、魂晶解鎖與角色色調渲染 (`BatchRenderer`)。
  - CMS (`/admin.html`) 與 `vite-plugin-cms.ts` 新增「角色職業」分頁 CRUD、武器 ID 引用校驗與隨機生成。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M13：戰術暫停情報面板 (`Q` 鍵) 與戰後武器 DPS 儀表板** `[COMPLETED]`
  - **戰時 `Q` 鍵暫停面板** ([PauseModal.ts](file:///d:/Repositories/game-musou/src/ui/PauseModal.ts))：暫停模擬並顯示主角目前武器（等級/EVO、單擊預估傷害、累計傷害/DPS）、本地圖怪物實時縮放數值與 AI 類型、以及地圖地形障礙物統計與效果。
  - **武器累計傷害與結算 DPS 儀表板**：`ProjectilePool` 新增 `sourceId`、`PlayerBuild` 新增 `damageStats` (`Float64Array`)，`WeaponSystem` / `CollisionSystem` / `HazardSystem` 零 GC 累加各武器與無雙技總傷害，通關或戰敗時渲染總傷害、DPS 與佔比長條圖。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M9：視覺化地圖擺設與關卡波次編排器** `[COMPLETED]`
  - `MapCanvasEditor` (`src/admin/MapCanvasEditor.ts`)：互動式 Canvas 擺放器（左鍵新增/拖曳石柱與水池、右鍵刪除、顯示競技場邊界與出生點安全區）。
  - `WaveTimelineEditor` (`src/admin/WaveTimelineEditor.ts`)：波次時間軸曲線預覽圖（顯示同屏目標數柱狀、HP 倍率折線、Boss 紅線與事件黃點）+ 波次區間編輯 + 帶難度參數一鍵啟動試玩 (`/index.html?stage=<id>&diff=<tier>`)。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M13：戰術暫停情報面板 (`Q` 鍵) 與戰後武器 DPS 儀表板** `[COMPLETED]`
  - **戰時 `Q` 鍵暫停面板** ([PauseModal.ts](file:///d:/Repositories/game-musou/src/ui/PauseModal.ts))：暫停模擬並顯示主角目前武器（等級/EVO、單擊預估傷害、累計傷害/DPS）、本地圖怪物實時縮放數值與 AI 類型、以及地圖地形障礙物統計與效果。
  - **武器累計傷害與結算 DPS 儀表板**：`ProjectilePool` 新增 `sourceId`、`PlayerBuild` 新增 `damageStats` (`Float64Array`)，`WeaponSystem` / `CollisionSystem` / `HazardSystem` 零 GC 累加各武器與無雙技總傷害，通關或戰敗時渲染總傷害、DPS 與佔比長條圖。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M12：多角色職業系統 (`characters.json` + CMS 分頁 + 魂晶解鎖)** `[COMPLETED]`
  - 新增 `public/data/characters.json` 定義 4 位差異化角色（劍豪、爆破手、雷法師、影刃遊俠）與專屬機制（衝刺劍氣 `dashSlash`、炸藥桶 `2.5x` 增傷、經驗 `+25%` 等）。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 支援大廳切換、魂晶解鎖與角色色調渲染 (`BatchRenderer`)。
  - CMS (`/admin.html`) 與 `vite-plugin-cms.ts` 新增「角色職業」分頁 CRUD、武器 ID 引用校驗與隨機生成。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M13：戰術暫停情報面板 (`Q` 鍵) 與戰後武器 DPS 儀表板** `[COMPLETED]`
  - **戰時 `Q` 鍵暫停面板** ([PauseModal.ts](file:///d:/Repositories/game-musou/src/ui/PauseModal.ts))：暫停模擬並顯示主角目前武器（等級/EVO、單擊預估傷害、累計傷害/DPS）、本地圖怪物實時縮放數值與 AI 類型、以及地圖地形障礙物統計與效果。
  - **武器累計傷害與結算 DPS 儀表板**：`ProjectilePool` 新增 `sourceId`、`PlayerBuild` 新增 `damageStats` (`Float64Array`)，`WeaponSystem` / `CollisionSystem` / `HazardSystem` 零 GC 累加各武器與無雙技總傷害，通關或戰敗時渲染總傷害、DPS 與佔比長條圖。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M11：無雙主動技（Dash / 無雙亂舞）與進階怪物 AI（衝鋒怪 / 遠程法師）** `[COMPLETED]`
  - **無雙亂舞 (`E` 鍵)**：擊殺累積無雙槽（未滿 100% 前每秒隨時間遞減 `2.5`，達 100% 後不遞減；滿槽時主角呈現微紅脈動並於頭頂顯示 `💢` 生氣符號），施放 `0.42s` 慢動作 + `540px` 全屏斬擊傷害 + 強制 Fake-Z 擊飛 (`480 vz`) + 強震動 + **依角色專武觸發專屬狂暴發動動畫**（8向劍氣/8連拋物線爆彈/14道天雷柱/24向千刃齊射等）。
  - **主動閃避衝刺 (`Space` / `Shift`)**：`1.4s` CD，`0.22s` 高速衝刺 + `0.25s` 無敵幀 + 風紋殘影；衝刺期間免疫毒沼/尖刺並撞飛小怪，衝刺後恢復期顯示喘氣霧氣與汗珠符號。
  - **衝鋒怪 (Charger)**：`EnemyPool` 新增 `aiKind/aiState/aiTimer`；進入 `260px` 蓄力 `0.8s`（地面紅線預警）後高速直線衝撞，撞石柱暈眩 `1.6s`、撞炸藥桶直接引爆。
  - **遠程法師 (Ranged)**：`ProjectilePool` 新增 `isEnemy` 旗標；保持 `210–340px` 距離發射慢速敵彈，可被石柱與炸藥桶攔截。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M13：戰術暫停情報面板 (`Q` 鍵) 與戰後武器 DPS 儀表板** `[COMPLETED]`
  - **戰時 `Q` 鍵暫停面板** ([PauseModal.ts](file:///d:/Repositories/game-musou/src/ui/PauseModal.ts))：暫停模擬並顯示主角目前武器（等級/EVO、單擊預估傷害、累計傷害/DPS）、本地圖怪物實時縮放數值與 AI 類型、以及地圖地形障礙物統計與效果。
  - **武器累計傷害與結算 DPS 儀表板**：`ProjectilePool` 新增 `sourceId`、`PlayerBuild` 新增 `damageStats` (`Float64Array`)，`WeaponSystem` / `CollisionSystem` / `HazardSystem` 零 GC 累加各武器與無雙技總傷害，通關或戰敗時渲染總傷害、DPS 與佔比長條圖。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M12：多角色職業系統 (`characters.json` + CMS 分頁 + 魂晶解鎖)** `[COMPLETED]`
  - 新增 `public/data/characters.json` 定義 4 位差異化角色（劍豪、爆破手、雷法師、影刃遊俠）與專屬機制（衝刺劍氣 `dashSlash`、炸藥桶 `2.5x` 增傷、經驗 `+25%` 等）。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 支援大廳切換、魂晶解鎖與角色色調渲染 (`BatchRenderer`)。
  - CMS (`/admin.html`) 與 `vite-plugin-cms.ts` 新增「角色職業」分頁 CRUD、武器 ID 引用校驗與隨機生成。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M13：戰術暫停情報面板 (`Q` 鍵) 與戰後武器 DPS 儀表板** `[COMPLETED]`
  - **戰時 `Q` 鍵暫停面板** ([PauseModal.ts](file:///d:/Repositories/game-musou/src/ui/PauseModal.ts))：暫停模擬並顯示主角目前武器（等級/EVO、單擊預估傷害、累計傷害/DPS）、本地圖怪物實時縮放數值與 AI 類型、以及地圖地形障礙物統計與效果。
  - **武器累計傷害與結算 DPS 儀表板**：`ProjectilePool` 新增 `sourceId`、`PlayerBuild` 新增 `damageStats` (`Float64Array`)，`WeaponSystem` / `CollisionSystem` / `HazardSystem` 零 GC 累加各武器與無雙技總傷害，通關或戰敗時渲染總傷害、DPS 與佔比長條圖。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M10：互動式功能地形與可破壞障礙物系統** `[COMPLETED]`
  - 擴充 `MapObstacleKind` (`src/data/types.ts`) 支援 9 種類型（`pillar`, `pit`, `barrel`, `poison_swamp`, `spikes`, `ice`, `lava`, `heal_zone`, `wind_boost`）。
  - 實作 `HazardSystem` (`src/systems/HazardSystem.ts`)：Zero-GC `SpatialHashGrid` 週期掃描結算敵我皆傷、熔岩 4s 噴發 Fake-Z 擊飛、冰面慣性滑行、炸藥桶受擊引爆 AOE。
  - 擴充 `BatchRenderer` (`src/render/BatchRenderer.ts`) 動態渲染熔岩蓄熱/噴發與炸藥桶，並新增 `VfxParticlePool` (`src/ecs/VfxParticlePool.ts`) + `vfxLayer` 渲染中毒綠泡泡、受傷噴血、回復綠十字、疾風紋與火星粒子特效。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M13：戰術暫停情報面板 (`Q` 鍵) 與戰後武器 DPS 儀表板** `[COMPLETED]`
  - **戰時 `Q` 鍵暫停面板** ([PauseModal.ts](file:///d:/Repositories/game-musou/src/ui/PauseModal.ts))：暫停模擬並顯示主角目前武器（等級/EVO、單擊預估傷害、累計傷害/DPS）、本地圖怪物實時縮放數值與 AI 類型、以及地圖地形障礙物統計與效果。
  - **武器累計傷害與結算 DPS 儀表板**：`ProjectilePool` 新增 `sourceId`、`PlayerBuild` 新增 `damageStats` (`Float64Array`)，`WeaponSystem` / `CollisionSystem` / `HazardSystem` 零 GC 累加各武器與無雙技總傷害，通關或戰敗時渲染總傷害、DPS 與佔比長條圖。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M12：多角色職業系統 (`characters.json` + CMS 分頁 + 魂晶解鎖)** `[COMPLETED]`
  - 新增 `public/data/characters.json` 定義 4 位差異化角色（劍豪、爆破手、雷法師、影刃遊俠）與專屬機制（衝刺劍氣 `dashSlash`、炸藥桶 `2.5x` 增傷、經驗 `+25%` 等）。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 支援大廳切換、魂晶解鎖與角色色調渲染 (`BatchRenderer`)。
  - CMS (`/admin.html`) 與 `vite-plugin-cms.ts` 新增「角色職業」分頁 CRUD、武器 ID 引用校驗與隨機生成。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M13：戰術暫停情報面板 (`Q` 鍵) 與戰後武器 DPS 儀表板** `[COMPLETED]`
  - **戰時 `Q` 鍵暫停面板** ([PauseModal.ts](file:///d:/Repositories/game-musou/src/ui/PauseModal.ts))：暫停模擬並顯示主角目前武器（等級/EVO、單擊預估傷害、累計傷害/DPS）、本地圖怪物實時縮放數值與 AI 類型、以及地圖地形障礙物統計與效果。
  - **武器累計傷害與結算 DPS 儀表板**：`ProjectilePool` 新增 `sourceId`、`PlayerBuild` 新增 `damageStats` (`Float64Array`)，`WeaponSystem` / `CollisionSystem` / `HazardSystem` 零 GC 累加各武器與無雙技總傷害，通關或戰敗時渲染總傷害、DPS 與佔比長條圖。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M11：無雙主動技（Dash / 無雙亂舞）與進階怪物 AI（衝鋒怪 / 遠程法師）** `[COMPLETED]`
  - **無雙亂舞 (`E` 鍵)**：擊殺累積無雙槽（未滿 100% 前每秒隨時間遞減 `2.5`，達 100% 後不遞減；滿槽時主角呈現微紅脈動並於頭頂顯示 `💢` 生氣符號），施放 `0.42s` 慢動作 + `540px` 全屏斬擊傷害 + 強制 Fake-Z 擊飛 (`480 vz`) + 強震動 + **依角色專武觸發專屬狂暴發動動畫**（8向劍氣/8連拋物線爆彈/14道天雷柱/24向千刃齊射等）。
  - **主動閃避衝刺 (`Space` / `Shift`)**：`1.4s` CD，`0.22s` 高速衝刺 + `0.25s` 無敵幀 + 風紋殘影；衝刺期間免疫毒沼/尖刺並撞飛小怪，衝刺後恢復期顯示喘氣霧氣與汗珠符號。
  - **衝鋒怪 (Charger)**：`EnemyPool` 新增 `aiKind/aiState/aiTimer`；進入 `260px` 蓄力 `0.8s`（地面紅線預警）後高速直線衝撞，撞石柱暈眩 `1.6s`、撞炸藥桶直接引爆。
  - **遠程法師 (Ranged)**：`ProjectilePool` 新增 `isEnemy` 旗標；保持 `210–340px` 距離發射慢速敵彈，可被石柱與炸藥桶攔截。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M13：戰術暫停情報面板 (`Q` 鍵) 與戰後武器 DPS 儀表板** `[COMPLETED]`
  - **戰時 `Q` 鍵暫停面板** ([PauseModal.ts](file:///d:/Repositories/game-musou/src/ui/PauseModal.ts))：暫停模擬並顯示主角目前武器（等級/EVO、單擊預估傷害、累計傷害/DPS）、本地圖怪物實時縮放數值與 AI 類型、以及地圖地形障礙物統計與效果。
  - **武器累計傷害與結算 DPS 儀表板**：`ProjectilePool` 新增 `sourceId`、`PlayerBuild` 新增 `damageStats` (`Float64Array`)，`WeaponSystem` / `CollisionSystem` / `HazardSystem` 零 GC 累加各武器與無雙技總傷害，通關或戰敗時渲染總傷害、DPS 與佔比長條圖。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M12：多角色職業系統 (`characters.json` + CMS 分頁 + 魂晶解鎖)** `[COMPLETED]`
  - 新增 `public/data/characters.json` 定義 4 位差異化角色（劍豪、爆破手、雷法師、影刃遊俠）與專屬機制（衝刺劍氣 `dashSlash`、炸藥桶 `2.5x` 增傷、經驗 `+25%` 等）。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 支援大廳切換、魂晶解鎖與角色色調渲染 (`BatchRenderer`)。
  - CMS (`/admin.html`) 與 `vite-plugin-cms.ts` 新增「角色職業」分頁 CRUD、武器 ID 引用校驗與隨機生成。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M13：戰術暫停情報面板 (`Q` 鍵) 與戰後武器 DPS 儀表板** `[COMPLETED]`
  - **戰時 `Q` 鍵暫停面板** ([PauseModal.ts](file:///d:/Repositories/game-musou/src/ui/PauseModal.ts))：暫停模擬並顯示主角目前武器（等級/EVO、單擊預估傷害、累計傷害/DPS）、本地圖怪物實時縮放數值與 AI 類型、以及地圖地形障礙物統計與效果。
  - **武器累計傷害與結算 DPS 儀表板**：`ProjectilePool` 新增 `sourceId`、`PlayerBuild` 新增 `damageStats` (`Float64Array`)，`WeaponSystem` / `CollisionSystem` / `HazardSystem` 零 GC 累加各武器與無雙技總傷害，通關或戰敗時渲染總傷害、DPS 與佔比長條圖。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M14：無盡模式 (Endless Mode) 與最高擊殺榜** `[COMPLETED]`
  - 擊敗關底 Boss 後，勝利結算面板提供「進入無盡深淵」選項（先結算通關獎勵與解鎖，再回復 50% HP 並保留構築無縫續戰）。
  - `WaveSpawner` (`src/systems/WaveSpawner.ts`) 在無盡模式下每分鐘敵人血量以 `1.45^min` 指數上升、移速與刷怪上限遞增，且每 60 秒降臨強化版 Boss。
  - `MetaSave` (`src/core/MetaSave.ts`) 與 `LobbyModal` (`src/ui/LobbyModal.ts`) 記錄並顯示 Top 5 最高擊殺榜（擊殺數、存活時間、使用角色、關卡）。
  - **驗收**：`tsc --noEmit && vite build` 通過。
- **M15：中後期經驗曲線調優、自動升級模式 (`C` 鍵) 與專武無雙動畫** `[COMPLETED]`
  - **經驗曲線調優** ([UpgradeSystem.ts](file:///d:/Repositories/game-musou/src/systems/UpgradeSystem.ts))：`Lv.1–6` 維持快節奏，超過 `Lv.6` 後採高階多項式成長 (`235 + over*88 + over^1.88 * 26`) 防止中後期連升過快。
  - **自動升級與 `C` 鍵設定** ([LevelUpModal.ts](file:///d:/Repositories/game-musou/src/ui/LevelUpModal.ts)、[main.ts](file:///d:/Repositories/game-musou/src/main.ts))：支援「完全隨機」與「專武優先（專武進化/專武/超武被動）＋最低等級優先」兩種自動升級選項，勾選後不再彈窗；按 `C` 鍵可隨時開啟升級設定視窗切換模式。
  - **專武無雙狂暴動畫** ([CollisionSystem.ts](file:///d:/Repositories/game-musou/src/systems/CollisionSystem.ts))：`triggerMusouBurst` 依 `startWeapon` 同步發射專屬狂暴彈幕（8向巨劍氣 / 8連爆彈 / 14道天雷 / 24向千刃 / 12向死鐮）。
  - **驗收**：`tsc --noEmit && vite build` 通過。

- **M16：GitHub Pages 靜態部署支援** `[COMPLETED]`
  - 新增 [.github/workflows/deploy.yml](file:///d:/Repositories/game-musou/.github/workflows/deploy.yml)：於 push `main` / `master` 或手動觸發時執行 `npm ci && npm run build`，並透過 `actions/deploy-pages@v4` 自動發佈 `./dist`。
  - 相對路徑子目錄相容：[vite.config.ts](file:///d:/Repositories/game-musou/vite.config.ts) 設定 `base: './'`、[ContentLoader.ts](file:///d:/Repositories/game-musou/src/data/ContentLoader.ts) 改以 `./data/*.json` 載入、[index.html](file:///d:/Repositories/game-musou/index.html) / [admin.html](file:///d:/Repositories/game-musou/admin.html) / [adminMain.ts](file:///d:/Repositories/game-musou/src/admin/adminMain.ts) 改用 `./` 相對連結。
  - **驗收**：`tsc --noEmit && vite build` 通過。
