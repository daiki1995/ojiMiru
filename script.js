/**
 * チラ見えおじさん (Peeking Ojisan) - マウス＆タッチ視線操作専用バージョン
 */
(() => {
  // ==========================================
  // 1. Web Audio API 効果音シンセサイザー
  // ==========================================
  class SoundFX {
    constructor() {
      this.ctx = null;
      this.enabled = true;
      this.lastTickTime = 0;
    }

    init() {
      if (!this.ctx) {
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        if (AudioContext) {
          this.ctx = new AudioContext();
        }
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume();
      }
    }

    toggle() {
      this.enabled = !this.enabled;
      return this.enabled;
    }

    // おじさんがチラッと顔を出したときの「ポコッ」音
    playPeek() {
      if (!this.enabled) return;
      this.init();
      if (!this.ctx) return;

      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(320, now);
      osc.frequency.exponentialRampToValueAtTime(580, now + 0.09);

      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.1);
    }

    // 視線が合ってゲージが溜まっている間のロックオン音
    playLockProgress(progress) {
      if (!this.enabled) return;
      this.init();
      if (!this.ctx) return;

      const now = this.ctx.currentTime;
      if (now - this.lastTickTime < 0.07) return;
      this.lastTickTime = now;

      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      const freq = 440 + progress * 540;
      osc.frequency.setValueAtTime(freq, now);

      gain.gain.setValueAtTime(0.07, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.06);
    }

    // 視認完了！「ピコーン！ギクッ！」音
    playSpotted(combo = 1) {
      if (!this.enabled) return;
      this.init();
      if (!this.ctx) return;

      const now = this.ctx.currentTime;
      const pitchBoost = Math.min(combo * 25, 300);

      const osc1 = this.ctx.createOscillator();
      const gain1 = this.ctx.createGain();
      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(660 + pitchBoost, now);
      osc1.frequency.setValueAtTime(990 + pitchBoost, now + 0.07);

      gain1.gain.setValueAtTime(0.18, now);
      gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.28);

      osc1.connect(gain1);
      gain1.connect(this.ctx.destination);
      osc1.start(now);
      osc1.stop(now + 0.28);
    }

    // ダミー（ネコ）を凝視してしまった時の「ブブー」音
    playDecoyError() {
      if (!this.enabled) return;
      this.init();
      if (!this.ctx) return;

      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(170, now);
      osc.frequency.linearRampToValueAtTime(120, now + 0.25);

      gain.gain.setValueAtTime(0.15, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.26);
    }

    // ゲーム終了ファンファーレ
    playFinish() {
      if (!this.enabled) return;
      this.init();
      if (!this.ctx) return;

      const now = this.ctx.currentTime;
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, i) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + i * 0.09);
        gain.gain.setValueAtTime(0.16, now + i * 0.09);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.09 + 0.35);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now + i * 0.09);
        osc.stop(now + i * 0.09 + 0.35);
      });
    }
  }

  const sfx = new SoundFX();

  // ==========================================
  // 2. ゲーム状態・定数・DOM参照
  // ==========================================
  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');
  const container = document.getElementById('game-container');

  const startScreen = document.getElementById('start-screen');
  const resultScreen = document.getElementById('result-screen');
  const hudOverlay = document.getElementById('hud-overlay');
  const hudScore = document.getElementById('hud-score');
  const hudCombo = document.getElementById('hud-combo');
  const hudComboBox = document.getElementById('hud-combo-box');
  const hudTime = document.getElementById('hud-time');
  const hudTimerBox = document.getElementById('hud-timer-box');
  const hudFeverBanner = document.getElementById('hud-fever-banner');
  const difficultySelect = document.getElementById('difficulty-select');
  const resultDifficulty = document.getElementById('result-difficulty');

  let width = window.innerWidth;
  let height = window.innerHeight;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);

  // ゲーム設定・状態
  const GAME_DURATION = 45.0;
  const DIFFICULTIES = {
    EASY: {
      label: '難易度：かんたん',
      spawnIntervalMultiplier: 1.4,
      simultaneousTargetAdjustment: -1,
      animationSpeed: 0.8,
      stayDurationMultiplier: 1.25,
      lockDurationMultiplier: 0.85
    },
    NORMAL: {
      label: '難易度：ふつう',
      spawnIntervalMultiplier: 1,
      simultaneousTargetAdjustment: 0,
      animationSpeed: 1,
      stayDurationMultiplier: 1,
      lockDurationMultiplier: 1
    },
    HARD: {
      label: '難易度：むずかしい',
      spawnIntervalMultiplier: 0.75,
      simultaneousTargetAdjustment: 1,
      animationSpeed: 1.25,
      stayDurationMultiplier: 0.7,
      lockDurationMultiplier: 1.15
    }
  };
  let selectedDifficulty = DIFFICULTIES.NORMAL;
  let gameState = 'TITLE'; // 'TITLE' | 'PLAYING' | 'RESULT'

  let score = 0;
  let combo = 0;
  let maxCombo = 0;
  let spottedCount = 0;
  let spottedBreakdown = { NORMAL: 0, FAST: 0, DISGUISE: 0 };
  let timeLeft = GAME_DURATION;
  let spawnTimer = 0;
  let lastFrameTime = 0;
  let screenShake = 0;

  // 視線（レティクル）座標と追従状態
  const gaze = {
    targetX: width / 2,
    targetY: height / 2,
    x: width / 2,
    y: height / 2,
    radius: 56,
    blinkTimer: 0,
    isLocking: false,
    lockProgress: 0
  };

  // 遮蔽物（スポット）・出現中のおじさん・エフェクト一覧
  let spots = [];
  let activeTargets = [];
  let floatingTexts = [];
  let particles = [];
  let clouds = [];

  // おじさんバリエーション定義
  const TARGET_TYPES = {
    NORMAL: {
      id: 'NORMAL',
      name: 'ふつうのおじさん',
      points: 100,
      lockDuration: 0.38,
      stayDuration: 2.5,
      hairColor: '#334155',
      skinColor: '#fed7aa',
      glasses: false,
      sunglasses: false,
      hat: false,
      quotes: ['ギクッ！', 'バレた！', '見つかっちゃった！', 'おっとっと！', '目があった！']
    },
    FAST: {
      id: 'FAST',
      name: 'せっかちおじさん',
      points: 250,
      lockDuration: 0.28,
      stayDuration: 1.4,
      hairColor: '#94a3b8',
      skinColor: '#fecaca',
      glasses: true,
      sunglasses: false,
      hat: false,
      quotes: ['はやっ！', 'チッ、バレたか！', 'すごい視力！', '一瞬だったのに！']
    },
    DISGUISE: {
      id: 'DISGUISE',
      name: '変装おじさん',
      points: 350,
      lockDuration: 0.60,
      stayDuration: 3.0,
      hairColor: '#1e293b',
      skinColor: '#fde68a',
      glasses: false,
      sunglasses: true,
      hat: true,
      quotes: ['変装が…！', 'なぜ分かった！？', '正体バレたー！', '千里眼か！']
    },
    DECOY: {
      id: 'DECOY',
      name: 'まちのネコ',
      points: -100,
      lockDuration: 0.52,
      stayDuration: 2.2,
      quotes: ['ニャー！（人違い）', 'ネコでした！', 'おじさんじゃないニャ！']
    }
  };

  // ==========================================
  // 4. レスポンシブ配置＆遮蔽物（ステージ）生成
  // ==========================================
  function resizeCanvas() {
    width = window.innerWidth;
    height = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // レティクル半径を画面サイズに応じて調整
    gaze.radius = Math.max(46, Math.min(68, Math.min(width, height) * 0.085));

    buildStageSpots();
  }

  // 街並み・公園の遮蔽物スポットを画面比率ベースで配置
  function buildStageSpots() {
    const isMobile = width < 640;
    const scale = isMobile ? 0.78 : 1.0;

    spots = [
      // 奥のビル窓（左・右）
      {
        id: 'win_left',
        type: 'WINDOW',
        x: width * 0.16,
        y: height * 0.30,
        w: 96 * scale,
        h: 110 * scale,
        peekDirs: ['UP', 'LEFT', 'RIGHT']
      },
      {
        id: 'win_right',
        type: 'WINDOW',
        x: width * 0.84,
        y: height * 0.28,
        w: 96 * scale,
        h: 110 * scale,
        peekDirs: ['UP', 'LEFT', 'RIGHT']
      },
      // 中景：自動販売機（左）
      {
        id: 'vending',
        type: 'VENDING',
        x: width * 0.20,
        y: height * 0.62,
        w: 115 * scale,
        h: 175 * scale,
        peekDirs: ['RIGHT', 'UP']
      },
      // 中景：公園の植え込み（中央やや左）
      {
        id: 'bush_center',
        type: 'BUSH',
        x: width * 0.48,
        y: height * 0.56,
        w: 170 * scale,
        h: 95 * scale,
        peekDirs: ['UP', 'LEFT', 'RIGHT']
      },
      // 中景：レンガ塀（右）
      {
        id: 'wall_right',
        type: 'WALL',
        x: width * 0.78,
        y: height * 0.60,
        w: 145 * scale,
        h: 120 * scale,
        peekDirs: ['UP', 'LEFT']
      },
      // 前景：段ボール箱（左下）
      {
        id: 'box_bottom_left',
        type: 'BOX',
        x: width * 0.33,
        y: height * 0.83,
        w: 115 * scale,
        h: 85 * scale,
        peekDirs: ['UP', 'LEFT', 'RIGHT']
      },
      // 前景：大きな植え込み（右下）
      {
        id: 'bush_bottom_right',
        type: 'BUSH',
        x: width * 0.68,
        y: height * 0.84,
        w: 185 * scale,
        h: 100 * scale,
        peekDirs: ['UP', 'LEFT', 'RIGHT']
      }
    ];

    if (clouds.length === 0) {
      for (let i = 0; i < 5; i++) {
        clouds.push({
          x: Math.random() * width,
          y: height * (0.08 + Math.random() * 0.2),
          speed: 10 + Math.random() * 14,
          size: 0.7 + Math.random() * 0.6
        });
      }
    }
  }

  // ==========================================
  // 5. おじさん出現＆視認ロジック
  // ==========================================
  function spawnTarget() {
    // すでにターゲットがいるスポットを除外
    const occupiedIds = new Set(activeTargets.map(t => t.spot.id));
    const availableSpots = spots.filter(s => !occupiedIds.has(s.id));
    if (availableSpots.length === 0) return;

    const spot = availableSpots[Math.floor(Math.random() * availableSpots.length)];
    const peekDir = spot.peekDirs[Math.floor(Math.random() * spot.peekDirs.length)];

    // 残り時間に応じたキャラクター抽選
    const isFever = timeLeft <= 10.0;
    const roll = Math.random();
    let typeDef = TARGET_TYPES.NORMAL;

    if (roll < 0.16) {
      typeDef = TARGET_TYPES.DECOY; // 16%でダミーネコ
    } else if (roll < (isFever ? 0.50 : 0.38)) {
      typeDef = TARGET_TYPES.FAST; // せっかちおじさん
    } else if (roll < (isFever ? 0.75 : 0.58)) {
      typeDef = TARGET_TYPES.DISGUISE; // 変装おじさん
    }

    const headRadius = Math.max(26, Math.min(36, spot.w * 0.28));

    activeTargets.push({
      id: Math.random().toString(36).slice(2),
      spot,
      peekDir,
      type: typeDef,
      headRadius,
      state: 'PEEKING_IN', // 'PEEKING_IN' | 'STAYING' | 'SPOTTED' | 'HIDING'
      animProgress: 0,     // 0(隠れ) -> 1(顔出し完了)
      stayTimer: 0,
      lockProgress: 0,     // 0 -> 1(視認完了)
      spottedTimer: 0,
      wobblePhase: Math.random() * Math.PI * 2,
      quote: typeDef.quotes[Math.floor(Math.random() * typeDef.quotes.length)]
    });

    sfx.playPeek();
  }

  // ターゲットの現在の中心座標を計算
  function getTargetHeadPosition(target) {
    const { spot, peekDir, animProgress, headRadius, wobblePhase } = target;
    const ease = 1 - Math.pow(1 - animProgress, 3); // easeOutCubic
    const wobble = Math.sin(wobblePhase) * 3 * ease;

    let hx = spot.x;
    let hy = spot.y;

    if (peekDir === 'UP') {
      const hiddenY = spot.y - spot.h * 0.25;
      const shownY = spot.y - spot.h * 0.5 - headRadius * 0.65;
      hx = spot.x + wobble;
      hy = hiddenY + (shownY - hiddenY) * ease;
    } else if (peekDir === 'LEFT') {
      const hiddenX = spot.x - spot.w * 0.25;
      const shownX = spot.x - spot.w * 0.5 - headRadius * 0.65;
      hx = hiddenX + (shownX - hiddenX) * ease;
      hy = spot.y - spot.h * 0.1 + wobble;
    } else if (peekDir === 'RIGHT') {
      const hiddenX = spot.x + spot.w * 0.25;
      const shownX = spot.x + spot.w * 0.5 + headRadius * 0.65;
      hx = hiddenX + (shownX - hiddenX) * ease;
      hy = spot.y - spot.h * 0.1 + wobble;
    }

    return { x: hx, y: hy };
  }

  // ==========================================
  // 6. ゲームループ更新処理
  // ==========================================
  function update(dt) {
    // 雲のアニメーション
    clouds.forEach(c => {
      c.x += c.speed * dt;
      if (c.x - 100 > width) c.x = -100;
    });

    // 画面揺れ減衰
    if (screenShake > 0) {
      screenShake = Math.max(0, screenShake - dt * 28);
    }

    // 視線レティクルの滑らかな追従（マウス・タッチ操作にダイレクトに反応）
    gaze.x += (gaze.targetX - gaze.x) * 0.55;
    gaze.y += (gaze.targetY - gaze.y) * 0.55;
    gaze.blinkTimer += dt * 3;

    // パーティクル更新
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 320 * dt;
      p.life -= dt;
      if (p.life <= 0) particles.splice(i, 1);
    }

    // フローティングテキスト更新
    for (let i = floatingTexts.length - 1; i >= 0; i--) {
      const ft = floatingTexts[i];
      ft.y -= 42 * dt;
      ft.life -= dt;
      if (ft.life <= 0) floatingTexts.splice(i, 1);
    }

    if (gameState !== 'PLAYING') return;

    // 残り時間カウントダウン
    timeLeft -= dt;
    if (timeLeft <= 0) {
      timeLeft = 0;
      finishGame();
      return;
    }

    // HUDタイマー更新
    hudTime.textContent = timeLeft.toFixed(1);
    const isFever = timeLeft <= 10.0;
    if (isFever) {
      hudFeverBanner.classList.remove('hidden');
      hudTimerBox.classList.replace('border-sky-500', 'border-rose-500');
      hudTime.classList.add('text-rose-600');
    } else {
      hudFeverBanner.classList.add('hidden');
      hudTimerBox.classList.replace('border-rose-500', 'border-sky-500');
      hudTime.classList.remove('text-rose-600');
    }

    // ターゲットスポーン制御（後半・フィーバー中は同時出現数増加）
    spawnTimer -= dt;
    const maxSimultaneous = Math.max(
      1,
      (isFever ? 4 : (timeLeft < 28 ? 3 : 2)) + selectedDifficulty.simultaneousTargetAdjustment
    );
    const spawnInterval = (isFever ? 0.55 : (timeLeft < 28 ? 0.95 : 1.25))
      * selectedDifficulty.spawnIntervalMultiplier;

    if (spawnTimer <= 0 && activeTargets.length < maxSimultaneous) {
      spawnTarget();
      spawnTimer = spawnInterval;
    }

    // 視線レティクルとの当たり判定＆各ターゲット更新
    let highestLock = 0;
    let lockingAny = false;

    for (let i = activeTargets.length - 1; i >= 0; i--) {
      const t = activeTargets[i];
      t.wobblePhase += dt * 6;

      if (t.state === 'PEEKING_IN') {
        t.animProgress = Math.min(1, t.animProgress + dt * 4.5 * selectedDifficulty.animationSpeed);
        if (t.animProgress >= 1) t.state = 'STAYING';
      } else if (t.state === 'STAYING') {
        t.stayTimer += dt;
        if (t.stayTimer >= t.type.stayDuration * selectedDifficulty.stayDurationMultiplier) {
          t.state = 'HIDING';
          // おじさんを見逃すとコンボリセット
          if (t.type.id !== 'DECOY' && combo > 0) {
            combo = 0;
            updateComboHUD();
          }
        }
      } else if (t.state === 'SPOTTED') {
        t.spottedTimer += dt;
        if (t.spottedTimer >= 0.65) {
          t.state = 'HIDING';
        }
      } else if (t.state === 'HIDING') {
        t.animProgress = Math.max(0, t.animProgress - dt * 5.0 * selectedDifficulty.animationSpeed);
        if (t.animProgress <= 0) {
          activeTargets.splice(i, 1);
          continue;
        }
      }

      // 視線ロックオン判定（顔出し中〜滞在中）
      if ((t.state === 'PEEKING_IN' || t.state === 'STAYING') && t.animProgress > 0.35) {
        const pos = getTargetHeadPosition(t);
        const dist = Math.hypot(gaze.x - pos.x, gaze.y - pos.y);
        const hitRadius = gaze.radius + t.headRadius * 0.85;

        if (dist <= hitRadius) {
          lockingAny = true;
          t.lockProgress = Math.min(
            1,
            t.lockProgress + dt / (t.type.lockDuration * selectedDifficulty.lockDurationMultiplier)
          );
          highestLock = Math.max(highestLock, t.lockProgress);
          sfx.playLockProgress(t.lockProgress);

          // 視認ゲージ 100% 達成！
          if (t.lockProgress >= 1) {
            handleTargetSpotted(t, pos);
          }
        } else {
          // 視線が外れるとゲージが少し戻る
          t.lockProgress = Math.max(0, t.lockProgress - dt * 1.4);
        }
      }
    }

    gaze.isLocking = lockingAny;
    gaze.lockProgress = highestLock;
  }

  // ターゲット視認完了時の処理
  function handleTargetSpotted(target, pos) {
    target.state = 'SPOTTED';
    target.spottedTimer = 0;

    if (target.type.id === 'DECOY') {
      // ダミー（ネコ）を凝視してしまった場合
      sfx.playDecoyError();
      combo = 0;
      score = Math.max(0, score + target.type.points);
      screenShake = 8;
      updateScoreHUD();
      updateComboHUD();

      spawnFloatingText(pos.x, pos.y - 35, `${target.quote} ${target.type.points}pt`, '#ef4444');
      spawnParticles(pos.x, pos.y, '#94a3b8', 10);
    } else {
      // おじさん視認成功！
      combo += 1;
      maxCombo = Math.max(maxCombo, combo);
      spottedCount += 1;
      if (spottedBreakdown[target.type.id] !== undefined) {
        spottedBreakdown[target.type.id] += 1;
      }

      const comboBonus = Math.floor(target.type.points * Math.min(combo - 1, 10) * 0.15);
      const gained = target.type.points + comboBonus;
      score += gained;

      sfx.playSpotted(combo);
      screenShake = 5;
      updateScoreHUD();
      updateComboHUD();

      spawnFloatingText(pos.x, pos.y - 42, `👁️ 視認完了！ +${gained}`, '#f59e0b');
      spawnParticles(pos.x, pos.y, '#fbbf24', 16);
    }
  }

  function spawnFloatingText(x, y, text, color) {
    floatingTexts.push({ x, y, text, color, life: 1.05, maxLife: 1.05 });
  }

  function spawnParticles(x, y, color, count) {
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const speed = 90 + Math.random() * 170;
      particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 80,
        color,
        size: 4 + Math.random() * 5,
        life: 0.55 + Math.random() * 0.25
      });
    }
  }

  function updateScoreHUD() {
    hudScore.textContent = score.toLocaleString();
  }

  function updateComboHUD() {
    hudCombo.textContent = combo;
    if (combo >= 2) {
      hudComboBox.classList.remove('scale-95', 'opacity-80');
      hudComboBox.classList.add('scale-105', 'opacity-100');
    } else {
      hudComboBox.classList.add('scale-95', 'opacity-80');
      hudComboBox.classList.remove('scale-105', 'opacity-100');
    }
  }

  // ==========================================
  // 7. 描画処理（背景・おじさん・遮蔽物・視線HUD）
  // ==========================================
  function draw() {
    ctx.save();
    if (screenShake > 0) {
      const sx = (Math.random() - 0.5) * screenShake;
      const sy = (Math.random() - 0.5) * screenShake;
      ctx.translate(sx, sy);
    }

    drawBackground();

    // 奥行き順（Y座標昇順）でスポットとそこに紐づくターゲットを描画
    const sortedSpots = [...spots].sort((a, b) => a.y - b.y);

    sortedSpots.forEach(spot => {
      // このスポットから顔を出しているターゲットを先に描画（遮蔽物の後ろから覗く表現）
      const target = activeTargets.find(t => t.spot.id === spot.id);
      if (target) {
        drawTargetCharacter(target);
      }
      // 遮蔽物本体を前面に描画
      drawSpotObstacle(spot);
      // 視認完了時の吹き出し・ロックゲージは遮蔽物より手前に描画
      if (target) {
        drawTargetOverlayUI(target);
      }
    });

    drawParticles();
    drawFloatingTexts();

    // プレイ中は視線レティクルを描画
    if (gameState === 'PLAYING') {
      drawGazeReticle();
    }

    ctx.restore();
  }

  // 昼間の明るい街・公園の背景描画
  function drawBackground() {
    // 空のグラデーション
    const skyGrad = ctx.createLinearGradient(0, 0, 0, height * 0.65);
    skyGrad.addColorStop(0, '#38bdf8');
    skyGrad.addColorStop(1, '#bae6fd');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, width, height);

    // 太陽
    ctx.fillStyle = 'rgba(254, 240, 138, 0.85)';
    ctx.beginPath();
    ctx.arc(width * 0.12, height * 0.13, 38, 0, Math.PI * 2);
    ctx.fill();

    // 流れる雲
    ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
    clouds.forEach(c => {
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.scale(c.size, c.size);
      ctx.beginPath();
      ctx.arc(0, 0, 26, 0, Math.PI * 2);
      ctx.arc(24, -6, 30, 0, Math.PI * 2);
      ctx.arc(52, 2, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });

    // 遠景のビル群シルエット
    const horizonY = height * 0.52;
    ctx.fillStyle = '#93c5fd';
    const bldgWidths = [0.14, 0.18, 0.15, 0.20, 0.16, 0.17];
    let bx = 0;
    bldgWidths.forEach((bwRatio, idx) => {
      const bw = width * bwRatio;
      const bh = height * (0.22 + (idx % 3) * 0.07);
      ctx.fillRect(bx, horizonY - bh, bw - 4, bh);
      bx += bw;
    });

    // 左右の窓付き建物（win_left / win_right の土台壁）
    drawBuildingWall(width * 0.16, height * 0.30, width * 0.22, height * 0.35, '#fed7aa', '#fb923c');
    drawBuildingWall(width * 0.84, height * 0.28, width * 0.22, height * 0.37, '#fde68a', '#f59e0b');

    // 公園の芝生＆歩道
    const groundGrad = ctx.createLinearGradient(0, horizonY, 0, height);
    groundGrad.addColorStop(0, '#86efac');
    groundGrad.addColorStop(0.45, '#4ade80');
    groundGrad.addColorStop(1, '#22c55e');
    ctx.fillStyle = groundGrad;
    ctx.fillRect(0, horizonY, width, height - horizonY);

    // 歩道タイルライン
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.moveTo(0, height * 0.72);
    ctx.lineTo(width, height * 0.72);
    ctx.lineTo(width, height);
    ctx.lineTo(0, height);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, height * 0.72);
    ctx.lineTo(width, height * 0.72);
    ctx.stroke();
  }

  function drawBuildingWall(cx, cy, w, h, fill, border) {
    ctx.fillStyle = fill;
    ctx.strokeStyle = border;
    ctx.lineWidth = 4;
    roundRect(ctx, cx - w / 2, cy - h * 0.35, w, h, 14);
    ctx.fill();
    ctx.stroke();
  }

  // 各遮蔽物（植え込み・自販機・塀・窓・段ボール）の描画
  function drawSpotObstacle(spot) {
    const { type, x, y, w, h } = spot;
    ctx.save();
    ctx.translate(x, y);

    if (type === 'BUSH') {
      // 茂み（植え込み）
      ctx.fillStyle = '#15803d';
      ctx.beginPath();
      ctx.arc(-w * 0.28, 4, h * 0.45, 0, Math.PI * 2);
      ctx.arc(w * 0.28, 4, h * 0.45, 0, Math.PI * 2);
      ctx.arc(0, -6, h * 0.54, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#22c55e';
      ctx.beginPath();
      ctx.arc(-w * 0.24, -2, h * 0.36, 0, Math.PI * 2);
      ctx.arc(w * 0.24, -2, h * 0.36, 0, Math.PI * 2);
      ctx.arc(0, -10, h * 0.44, 0, Math.PI * 2);
      ctx.fill();

      // 小さな花アクセント
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(-w * 0.2, -6, 5, 0, Math.PI * 2);
      ctx.arc(w * 0.18, 2, 5, 0, Math.PI * 2);
      ctx.fill();
    } else if (type === 'VENDING') {
      // 自動販売機
      ctx.fillStyle = '#ef4444';
      ctx.strokeStyle = '#991b1b';
      ctx.lineWidth = 3;
      roundRect(ctx, -w / 2, -h / 2, w, h, 10);
      ctx.fill();
      ctx.stroke();

      // ディスプレイ窓
      ctx.fillStyle = '#e0f2fe';
      roundRect(ctx, -w * 0.38, -h * 0.40, w * 0.76, h * 0.44, 6);
      ctx.fill();

      // 缶ジュースの並び
      const colors = ['#3b82f6', '#22c55e', '#f59e0b', '#ec4899'];
      for (let row = 0; row < 2; row++) {
        for (let col = 0; col < 4; col++) {
          ctx.fillStyle = colors[(row + col) % colors.length];
          ctx.fillRect(-w * 0.30 + col * (w * 0.16), -h * 0.33 + row * (h * 0.19), w * 0.10, h * 0.12);
        }
      }

      // 取り出し口
      ctx.fillStyle = '#1e293b';
      roundRect(ctx, -w * 0.34, h * 0.16, w * 0.68, h * 0.22, 5);
      ctx.fill();
    } else if (type === 'WALL') {
      // レンガ塀
      ctx.fillStyle = '#d97706';
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 3;
      roundRect(ctx, -w / 2, -h / 2, w, h, 8);
      ctx.fill();
      ctx.stroke();

      // レンガ目地
      ctx.strokeStyle = 'rgba(254, 243, 199, 0.45)';
      ctx.lineWidth = 2;
      for (let r = -1; r <= 1; r++) {
        ctx.beginPath();
        ctx.moveTo(-w * 0.46, r * (h * 0.25));
        ctx.lineTo(w * 0.46, r * (h * 0.25));
        ctx.stroke();
      }
    } else if (type === 'BOX') {
      // 段ボール箱
      ctx.fillStyle = '#d6a266';
      ctx.strokeStyle = '#92400e';
      ctx.lineWidth = 3;
      roundRect(ctx, -w / 2, -h / 2, w, h, 6);
      ctx.fill();
      ctx.stroke();

      // ガムテープ
      ctx.fillStyle = '#fef3c7';
      ctx.fillRect(-w * 0.48, -h * 0.08, w * 0.96, h * 0.16);
    } else if (type === 'WINDOW') {
      // 窓枠（下半分が壁・枠で手前に見える）
      ctx.strokeStyle = '#7c2d12';
      ctx.lineWidth = 6;
      roundRect(ctx, -w / 2, -h / 2, w, h, 8);
      ctx.stroke();

      // 窓の手すり・プランター
      ctx.fillStyle = '#9a3412';
      roundRect(ctx, -w * 0.56, h * 0.22, w * 1.12, h * 0.32, 6);
      ctx.fill();
    }

    ctx.restore();
  }

  // おじさん（＆ダミーネコ）イラストの描画
  function drawTargetCharacter(target) {
    const pos = getTargetHeadPosition(target);
    const r = target.headRadius;
    const isSpotted = target.state === 'SPOTTED';

    ctx.save();
    ctx.translate(pos.x, pos.y);

    // 視認完了時はビクッと跳ねるアニメーション
    if (isSpotted) {
      const bounce = Math.sin(target.spottedTimer * 28) * 4;
      ctx.translate(0, bounce - 5);
    }

    // ダミー（かわいいネコ）の場合
    if (target.type.id === 'DECOY') {
      // 耳
      ctx.fillStyle = '#475569';
      ctx.beginPath();
      ctx.moveTo(-r * 0.85, -r * 0.3);
      ctx.lineTo(-r * 0.55, -r * 1.15);
      ctx.lineTo(-r * 0.15, -r * 0.65);
      ctx.moveTo(r * 0.85, -r * 0.3);
      ctx.lineTo(r * 0.55, -r * 1.15);
      ctx.lineTo(r * 0.15, -r * 0.65);
      ctx.fill();

      // 顔
      ctx.fillStyle = '#64748b';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.92, 0, Math.PI * 2);
      ctx.fill();

      // 目
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(-r * 0.32, -r * 0.1, r * 0.18, 0, Math.PI * 2);
      ctx.arc(r * 0.32, -r * 0.1, r * 0.18, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(-r * 0.32, -r * 0.1, r * 0.08, 0, Math.PI * 2);
      ctx.arc(r * 0.32, -r * 0.1, r * 0.08, 0, Math.PI * 2);
      ctx.fill();

      // 鼻・ヒゲ
      ctx.fillStyle = '#fda4af';
      ctx.beginPath();
      ctx.arc(0, r * 0.12, r * 0.1, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
      return;
    }

    // --- おじさんの描画 ---
    // 1. 顔の輪郭
    ctx.fillStyle = target.type.skinColor;
    ctx.strokeStyle = '#7c2d12';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // 2. ほっぺたの赤み
    ctx.fillStyle = 'rgba(244, 63, 94, 0.28)';
    ctx.beginPath();
    ctx.arc(-r * 0.55, r * 0.18, r * 0.22, 0, Math.PI * 2);
    ctx.arc(r * 0.55, r * 0.18, r * 0.22, 0, Math.PI * 2);
    ctx.fill();

    // 3. 髪の毛（愛嬌のあるバーコード・サイドヘア）
    ctx.fillStyle = target.type.hairColor;
    ctx.beginPath();
    ctx.arc(-r * 0.88, -r * 0.15, r * 0.28, 0, Math.PI * 2);
    ctx.arc(r * 0.88, -r * 0.15, r * 0.28, 0, Math.PI * 2);
    ctx.fill();

    // てっぺんのチョロ毛
    ctx.strokeStyle = target.type.hairColor;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-r * 0.2, -r * 0.95);
    ctx.quadraticCurveTo(0, -r * 1.25, r * 0.25, -r * 0.92);
    ctx.stroke();

    // 変装ハット
    if (target.type.hat) {
      ctx.fillStyle = '#312e81';
      ctx.beginPath();
      ctx.ellipse(0, -r * 0.78, r * 1.25, r * 0.24, 0, 0, Math.PI * 2);
      ctx.fill();
      roundRect(ctx, -r * 0.72, -r * 1.38, r * 1.44, r * 0.62, 8);
      ctx.fill();
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(-r * 0.72, -r * 0.95, r * 1.44, r * 0.14);
    }

    // 4. 目・眉毛・メガネ
    if (isSpotted) {
      // 視認された時の「ギクッ！（＞＜ / びっくり目）」
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(-r * 0.34, -r * 0.12, r * 0.24, 0, Math.PI * 2);
      ctx.arc(r * 0.34, -r * 0.12, r * 0.24, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(-r * 0.34, -r * 0.12, r * 0.08, 0, Math.PI * 2);
      ctx.arc(r * 0.34, -r * 0.12, r * 0.08, 0, Math.PI * 2);
      ctx.fill();

      // 飛び散る汗しずく
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(-r * 1.15, -r * 0.45, 5, 0, Math.PI * 2);
      ctx.arc(r * 1.18, -r * 0.35, 6, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // チラ見している黒目
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(-r * 0.34, -r * 0.12, r * 0.20, 0, Math.PI * 2);
      ctx.arc(r * 0.34, -r * 0.12, r * 0.20, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(-r * 0.32, -r * 0.12, r * 0.11, 0, Math.PI * 2);
      ctx.arc(r * 0.36, -r * 0.12, r * 0.11, 0, Math.PI * 2);
      ctx.fill();

      // サングラス（変装おじさん）
      if (target.type.sunglasses) {
        ctx.fillStyle = '#0f172a';
        roundRect(ctx, -r * 0.68, -r * 0.30, r * 0.58, r * 0.34, 5);
        roundRect(ctx, r * 0.10, -r * 0.30, r * 0.58, r * 0.34, 5);
        ctx.fill();
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(-r * 0.12, -r * 0.16);
        ctx.lineTo(r * 0.12, -r * 0.16);
        ctx.stroke();
      } else if (target.type.glasses) {
        // 丸メガネ（せっかちおじさん）
        ctx.strokeStyle = '#475569';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(-r * 0.34, -r * 0.12, r * 0.24, 0, Math.PI * 2);
        ctx.arc(r * 0.34, -r * 0.12, r * 0.24, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // 5. おじさんヒゲ＆口
    ctx.fillStyle = target.type.hairColor;
    roundRect(ctx, -r * 0.32, r * 0.16, r * 0.64, r * 0.16, 4);
    ctx.fill();

    if (isSpotted) {
      // 驚きの口
      ctx.fillStyle = '#be123c';
      ctx.beginPath();
      ctx.ellipse(0, r * 0.52, r * 0.22, r * 0.26, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // ニヤリ口
      ctx.strokeStyle = '#7c2d12';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, r * 0.38, r * 0.22, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();
    }

    ctx.restore();
  }

  // ターゲットのロックオン進捗リング＆セリフ吹き出し
  function drawTargetOverlayUI(target) {
    const pos = getTargetHeadPosition(target);
    const r = target.headRadius;

    // ロックオン中の円形プログレスバー
    if (target.lockProgress > 0 && target.state !== 'SPOTTED') {
      ctx.save();
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, r + 10, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * target.lockProgress);
      ctx.strokeStyle = target.type.id === 'DECOY' ? '#ef4444' : '#f59e0b';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.restore();
    }

    // 視認完了時のセリフ吹き出し
    if (target.state === 'SPOTTED') {
      ctx.save();
      const bx = pos.x;
      const by = pos.y - r - 24;
      ctx.font = '900 14px "M PLUS Rounded 1c", sans-serif';
      const textWidth = ctx.measureText(target.quote).width;
      const padX = 12;

      ctx.fillStyle = target.type.id === 'DECOY' ? '#fee2e2' : '#ffffff';
      ctx.strokeStyle = target.type.id === 'DECOY' ? '#ef4444' : '#f59e0b';
      ctx.lineWidth = 3;
      roundRect(ctx, bx - textWidth / 2 - padX, by - 16, textWidth + padX * 2, 28, 12);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = target.type.id === 'DECOY' ? '#b91c1c' : '#1e293b';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(target.quote, bx, by - 1);
      ctx.restore();
    }
  }

  // 視線（アイ・レティクル）の描画
  function drawGazeReticle() {
    const { x, y, radius, isLocking, lockProgress } = gaze;

    ctx.save();
    ctx.translate(x, y);

    // ロックオン中の集中線エフェクト
    if (isLocking && lockProgress > 0.1) {
      const lines = 8;
      ctx.save();
      ctx.rotate(gaze.blinkTimer * 0.8);
      ctx.strokeStyle = `rgba(245, 158, 11, ${0.35 + lockProgress * 0.5})`;
      ctx.lineWidth = 2.5;
      for (let i = 0; i < lines; i++) {
        const angle = (Math.PI * 2 * i) / lines;
        const innerR = radius + 6 - lockProgress * 8;
        const outerR = radius + 18 - lockProgress * 4;
        ctx.beginPath();
        ctx.moveTo(Math.cos(angle) * innerR, Math.sin(angle) * innerR);
        ctx.lineTo(Math.cos(angle) * outerR, Math.sin(angle) * outerR);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 外周のスキャンリング
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.strokeStyle = isLocking ? 'rgba(245, 158, 11, 0.95)' : 'rgba(255, 255, 255, 0.88)';
    ctx.lineWidth = isLocking ? 4 : 2.5;
    ctx.setLineDash([10, 6]);
    ctx.rotate(gaze.blinkTimer * 0.4);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.rotate(-gaze.blinkTimer * 0.4);

    // 視認ロック進捗ゲージ（レティクル側にも表示）
    if (lockProgress > 0) {
      ctx.beginPath();
      ctx.arc(0, 0, radius - 6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * lockProgress);
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 5;
      ctx.stroke();
    }

    // 中央の瞳（アイ）アイコン
    const eyeScale = isLocking ? 1.15 : 1.0;
    ctx.scale(eyeScale, eyeScale);

    // 白目（アーモンド形）
    ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
    ctx.strokeStyle = isLocking ? '#f59e0b' : '#0284c7';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-18, 0);
    ctx.quadraticCurveTo(0, -13, 18, 0);
    ctx.quadraticCurveTo(0, 13, -18, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 黒目（瞳孔）
    ctx.fillStyle = isLocking ? '#ef4444' : '#0f172a';
    ctx.beginPath();
    ctx.arc(0, 0, 6.5, 0, Math.PI * 2);
    ctx.fill();

    // ハイライト
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(-2, -2, 2.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function drawParticles() {
    particles.forEach(p => {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
  }

  function drawFloatingTexts() {
    floatingTexts.forEach(ft => {
      ctx.save();
      ctx.globalAlpha = Math.max(0, ft.life / ft.maxLife);
      ctx.font = '900 18px "M PLUS Rounded 1c", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#ffffff';
      ctx.strokeText(ft.text, ft.x, ft.y);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    });
  }

  // 角丸矩形ヘルパー
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // ==========================================
  // 8. ゲーム進行制御＆UIイベント
  // ==========================================
  function startGame() {
    sfx.init();

    score = 0;
    combo = 0;
    maxCombo = 0;
    spottedCount = 0;
    spottedBreakdown = { NORMAL: 0, FAST: 0, DISGUISE: 0 };
    timeLeft = GAME_DURATION;
    activeTargets = [];
    floatingTexts = [];
    particles = [];
    spawnTimer = 0.2;

    updateScoreHUD();
    updateComboHUD();
    hudTime.textContent = GAME_DURATION.toFixed(1);

    startScreen.classList.add('hidden');
    resultScreen.classList.add('hidden');
    hudOverlay.classList.remove('hidden');
    container.classList.remove('show-cursor');

    gameState = 'PLAYING';
  }

  function finishGame() {
    gameState = 'RESULT';
    sfx.playFinish();
    hudOverlay.classList.add('hidden');
    container.classList.add('show-cursor');

    // S / A / B / C ランク評価ロジック
    let rankLetter = 'C';
    let rankTitle = '見習いウォッチャー';
    let rankDesc = 'おじさんたちの素早い動きに翻弄された！';
    let rankBadgeBg = 'from-slate-400 to-slate-600';

    if (score >= 10000) {
      rankLetter = 'S';
      rankTitle = 'おじさんハンター神';
      rankDesc = 'すべてのチラ見えを完璧に見抜く伝説の眼力！';
      rankBadgeBg = 'from-amber-400 via-orange-500 to-rose-500';
    } else if (score >= 5000) {
      rankLetter = 'A';
      rankTitle = '千里眼マスター';
      rankDesc = '変装も高速移動もお見通し！驚異の動体視力！';
      rankBadgeBg = 'from-sky-400 to-indigo-600';
    } else if (score >= 2000) {
      rankLetter = 'B';
      rankTitle = '街の鋭い観察者';
      rankDesc = '物陰の気配を逃さないナイスな視線ワーク！';
      rankBadgeBg = 'from-emerald-400 to-teal-600';
    }

    const rankLetterEl = document.getElementById('result-rank-letter');
    rankLetterEl.textContent = rankLetter;
    rankLetterEl.className = `w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-gradient-to-br ${rankBadgeBg} text-white font-black text-3xl sm:text-4xl flex items-center justify-center shadow-md border-2 border-white`;

    document.getElementById('result-rank-title').textContent = rankTitle;
    document.getElementById('result-rank-desc').textContent = rankDesc;
    document.getElementById('result-score').textContent = score.toLocaleString();
    document.getElementById('result-spotted').textContent = spottedCount;
    document.getElementById('result-max-combo').textContent = maxCombo;
    resultDifficulty.textContent = selectedDifficulty.label;

    document.getElementById('breakdown-normal').textContent = spottedBreakdown.NORMAL;
    document.getElementById('breakdown-fast').textContent = spottedBreakdown.FAST;
    document.getElementById('breakdown-disguise').textContent = spottedBreakdown.DISGUISE;

    resultScreen.classList.remove('hidden');
  }

  function backToTitle() {
    gameState = 'TITLE';
    hudOverlay.classList.add('hidden');
    resultScreen.classList.add('hidden');
    startScreen.classList.remove('hidden');
    container.classList.add('show-cursor');
    activeTargets = [];
  }

  // ポインター（マウス＆タッチ）移動イベントで視線座標をダイレクト更新
  function handlePointerMove(clientX, clientY) {
    gaze.targetX = clientX;
    gaze.targetY = clientY;
  }

  window.addEventListener('mousemove', e => handlePointerMove(e.clientX, e.clientY));
  window.addEventListener('touchstart', e => {
    if (e.touches.length > 0) {
      handlePointerMove(e.touches[0].clientX, e.touches[0].clientY);
    }
  }, { passive: true });
  window.addEventListener('touchmove', e => {
    if (e.touches.length > 0) {
      handlePointerMove(e.touches[0].clientX, e.touches[0].clientY);
    }
  }, { passive: true });

  // ボタンイベント紐付け
  difficultySelect.addEventListener('change', () => {
    selectedDifficulty = DIFFICULTIES[difficultySelect.value];
  });
  document.getElementById('btn-start-game').addEventListener('click', startGame);
  document.getElementById('btn-retry-game').addEventListener('click', startGame);
  document.getElementById('btn-back-title').addEventListener('click', backToTitle);
  document.getElementById('btn-quit-game').addEventListener('click', backToTitle);

  document.getElementById('btn-sound-toggle').addEventListener('click', () => {
    const enabled = sfx.toggle();
    document.getElementById('sound-icon').textContent = enabled ? '🔊' : '🔇';
  });

  window.addEventListener('resize', resizeCanvas);

  // メインアニメーションループ
  function loop(timestamp) {
    if (!lastFrameTime) lastFrameTime = timestamp;
    const dt = Math.min((timestamp - lastFrameTime) / 1000, 0.1);
    lastFrameTime = timestamp;

    update(dt);
    draw();

    requestAnimationFrame(loop);
  }

  // 初期化実行
  resizeCanvas();
  requestAnimationFrame(loop);
})();
