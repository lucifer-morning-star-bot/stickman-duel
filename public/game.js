(() => {
  // --- ZERO-FILE WEB AUDIO SYNTHESIZER ---
  const SFX = (() => {
    let ctx = null;
    let enabled = true;

    function init() {
      if (!ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) ctx = new AudioCtx();
      }
      if (ctx && ctx.state === 'suspended') ctx.resume();
    }

    function playShoot(isSpear) {
      if (!enabled) return;
      init();
      if (!ctx) return;
      const now = ctx.currentTime;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = isSpear ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(isSpear ? 180 : 320, now);
      osc.frequency.exponentialRampToValueAtTime(isSpear ? 65 : 95, now + 0.16);
      gain.gain.setValueAtTime(0.2, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.18);

      const bufSize = ctx.sampleRate * 0.14;
      const buffer = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufSize; i++) data[i] = Math.random() * 2 - 1;

      const noise = ctx.createBufferSource();
      noise.buffer = buffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(isSpear ? 700 : 1200, now);

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.13, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      noise.connect(filter).connect(nGain).connect(ctx.destination);
      noise.start(now);
    }

    function playHit(isHeadshot) {
      if (!enabled) return;
      init();
      if (!ctx) return;
      const now = ctx.currentTime;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(140, now);
      osc.frequency.exponentialRampToValueAtTime(42, now + 0.15);
      gain.gain.setValueAtTime(0.28, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.17);

      if (isHeadshot) {
        const bell = ctx.createOscillator();
        const bGain = ctx.createGain();
        bell.type = 'sine';
        bell.frequency.setValueAtTime(1046.5, now);
        bell.frequency.setValueAtTime(1318.5, now + 0.06);
        bGain.gain.setValueAtTime(0.22, now);
        bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
        bell.connect(bGain).connect(ctx.destination);
        bell.start(now);
        bell.stop(now + 0.36);
      }
    }

    function playEnd(won) {
      if (!enabled) return;
      init();
      if (!ctx) return;
      const notes = won ? [523.25, 659.25, 783.99] : [330, 277.18, 220];
      notes.forEach((freq, idx) => {
        const t = ctx.currentTime + idx * 0.11;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.18, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
        osc.connect(gain).connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.26);
      });
    }

    return {
      playShoot, playHit, playEnd,
      toggle() { enabled = !enabled; return enabled; }
    };
  })();

  // --- DOM ELEMENTS ---
  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');

  const hud = document.getElementById('hud');
  const dodgeControls = document.getElementById('dodge-controls');
  const menuScreen = document.getElementById('menu-screen');
  const soloSetupScreen = document.getElementById('solo-setup-screen');
  const friendScreen = document.getElementById('friend-screen');
  const quickScreen = document.getElementById('quick-screen');
  const gameoverScreen = document.getElementById('gameover-screen');

  const connStatus = document.getElementById('conn-status');
  const matchBadge = document.getElementById('match-badge');
  const windIndicator = document.getElementById('wind-indicator');
  const p1Label = document.getElementById('p1-label');
  const p2Label = document.getElementById('p2-label');
  const p1HpBar = document.getElementById('p1-hp');
  const p2HpBar = document.getElementById('p2-hp');
  const p1HpText = document.getElementById('p1-hp-text');
  const p2HpText = document.getElementById('p2-hp-text');

  const btnBow = document.getElementById('btn-bow');
  const btnSpear = document.getElementById('btn-spear');
  const btnSound = document.getElementById('btn-sound');

  // --- CONSTANTS & 6-PLAYER ARENA SLOTS ---
  const W = 1000;
  const H = 560;
  const GRAVITY = 0.36;
  const MAX_PULL = 140;

  // 6 tiered spawn positions (3 Left side: slots 0,2,4 | 3 Right side: slots 1,3,5)
  const SLOT_CONFIGS = [
    { side: 'L', baseX: 190, minX: 60,  maxX: 370, yOffset: 0 },    // Slot 0 (Left Lower)
    { side: 'R', baseX: 810, minX: 630, maxX: 940, yOffset: 0 },    // Slot 1 (Right Lower)
    { side: 'L', baseX: 130, minX: 45,  maxX: 320, yOffset: -125 }, // Slot 2 (Left Mid Tier)
    { side: 'R', baseX: 870, minX: 680, maxX: 955, yOffset: -125 }, // Slot 3 (Right Mid Tier)
    { side: 'L', baseX: 250, minX: 90,  maxX: 375, yOffset: -235 }, // Slot 4 (Left High Tier)
    { side: 'R', baseX: 750, minX: 625, maxX: 910, yOffset: -235 }  // Slot 5 (Right High Tier)
  ];

  const FFA_COLORS = ['#58a6ff', '#ff7b72', '#3fb950', '#d2a8ff', '#ffa657', '#79c0ff'];

  const WEAPONS = {
    bow:   { name: 'Bow',   speedScale: 0.185, bodyDmg: 22, headDmg: 45, reloadMs: 550, length: 34 },
    spear: { name: 'Spear', speedScale: 0.155, bodyDmg: 35, headDmg: 65, reloadMs: 900, length: 52 }
  };

  const DIFFICULTIES = {
    easy:   { baseSpread: 0.26, minSpread: 0.09,  delayBase: 2.7, dodgeChance: 0.18 },
    normal: { baseSpread: 0.17, minSpread: 0.045, delayBase: 2.1, dodgeChance: 0.35 },
    hard:   { baseSpread: 0.09, minSpread: 0.015, delayBase: 1.5, dodgeChance: 0.55 }
  };

  // --- GAME STATE ---
  let ws = null;
  let myClientId = null;
  let mode = 'menu';      // 'menu' | 'solo' | 'online'
  let roomGameMode = 'ffa'; // 'ffa' | 'teams'
  let soloDifficulty = 'easy';
  let soloLevel = 1;
  let mySlot = 0;
  let weaponType = 'bow';
  let matchActive = false;

  let arena = { wind: 0, leftY: 420, rightY: 420, pillarHeight: 110, floaterY: null };
  let fighters = [];
  let projectiles = [];
  let particles = [];
  let floatingTexts = [];
  let stats = { shots: 0, hits: 0, headshots: 0 };

  let drag = { active: false, startX: 0, startY: 0, currX: 0, currY: 0, angle: 0, power: 0 };
  let lastSyncTime = 0;

  let aiTimer = 0;
  let aiNextShotDelay = 2.2;
  let aiAimAngle = Math.PI * 0.75;
  let aiPullRatio = 0;

  function getPlayerName() {
    const val = document.getElementById('input-player-name').value.trim();
    return val || 'Archer';
  }
  // --- WEBSOCKET & 6-PLAYER LOBBY SYNC ---
  function connectWS() {
    const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    ws = new WebSocket(`${protocol}//${location.host}`);

    ws.onopen = () => {
      connStatus.textContent = '● Online & ready for 6-Player Rooms / Quick Match';
      connStatus.style.color = '#3fb950';
    };

    ws.onclose = () => {
      connStatus.textContent = '○ Offline (Solo mode works — reconnecting...)';
      connStatus.style.color = '#f85149';
      setTimeout(connectWS, 2000);
    };

    ws.onmessage = (event) => handleServerMessage(JSON.parse(event.data));
  }

  function sendWS(payload) {
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(payload));
  }

  function handleServerMessage(data) {
    switch (data.type) {
      case 'welcome':
        myClientId = data.clientId;
        break;

      case 'lobby_update':
        renderLobby(data);
        break;

      case 'error':
        document.getElementById('friend-error').textContent = data.message;
        break;

      case 'waiting_quick_match':
        showOverlay(quickScreen);
        break;

      case 'match_start':
        mode = 'online';
        roomGameMode = data.gameMode || 'ffa';
        mySlot = data.mySlot;
        arena = data.arena;
        startMatch(`ROOM ${data.roomCode} • ${roomGameMode.toUpperCase()}`, data.players);
        break;

      case 'sync_state': {
        const opp = fighters[data.slot];
        if (!opp || !opp.alive) break;
        opp.targetX = data.x;
        opp.aimAngle = data.aimAngle;
        opp.pullRatio = data.pullRatio;
        opp.weapon = data.weapon || 'bow';
        break;
      }

      case 'shoot':
        spawnProjectile(data.x, data.y, data.vx, data.vy, data.owner, data.weapon);
        break;

      case 'hit': {
        const victim = fighters[data.targetSlot];
        if (!victim || !victim.alive || !matchActive) break;
        applyDamage(victim, data.damage, data.isHeadshot, data.hitX, data.hitY);
        break;
      }

      case 'rematch_update':
        document.getElementById('rematch-status').textContent = `Rematch votes: ${data.votes}/${data.needed}`;
        break;

      case 'player_left': {
        const leaver = fighters[data.slot];
        if (leaver && leaver.alive) {
          leaver.hp = 0;
          leaver.alive = false;
          floatingTexts.push({ x: leaver.x, y: leaver.y - 70, text: `${leaver.name} LEFT`, color: '#8b949e', life: 1.4 });
          checkMatchEnd();
        }
        break;
      }
            case 'lobby_chat': {
        const feed = document.getElementById('lobby-chat-feed');
        if (!feed) break;
        const line = document.createElement('div');
        line.innerHTML = `<strong>${data.sender}:</strong> ${data.text}`;
        feed.appendChild(line);
        feed.scrollTop = feed.scrollHeight;
        break;
      }

    }
  }

  function renderLobby(data) {
    document.getElementById('friend-error').textContent = '';
    document.getElementById('room-choice-view').classList.add('hidden');
    document.getElementById('room-waiting-view').classList.remove('hidden');
    document.getElementById('display-room-code').textContent = data.roomCode;

    const isHost = data.hostId === myClientId;
    const hostModeBox = document.getElementById('host-mode-box');
    const hostStartBtn = document.getElementById('btn-host-start');
    const guestLabel = document.getElementById('guest-mode-label');
    const waitMsg = document.getElementById('lobby-wait-msg');

    hostModeBox.classList.toggle('hidden', !isHost);
    hostStartBtn.classList.toggle('hidden', !isHost);
    guestLabel.classList.toggle('hidden', isHost);
    waitMsg.classList.toggle('hidden', isHost);

    document.getElementById('btn-mode-ffa').classList.toggle('active', data.gameMode === 'ffa');
    document.getElementById('btn-mode-teams').classList.toggle('active', data.gameMode === 'teams');
    guestLabel.textContent = `Mode: ${data.gameMode === 'teams' ? '🛡️ Team Duel (Blue vs Red)' : '⚔️ Free-For-All'}`;

    hostStartBtn.disabled = data.players.length < 2;
    hostStartBtn.textContent = data.players.length < 2
      ? 'Need at least 2 Players...'
      : `Start Match (${data.players.length}/6 Players)`;

    const list = document.getElementById('lobby-player-list');
    list.innerHTML = '';
    data.players.forEach(p => {
      const li = document.createElement('li');
      li.className = 'roster-item';
      const badgeClass = data.gameMode === 'teams' ? p.team : 'ffa';
      const badgeText = data.gameMode === 'teams' ? p.team : `#${p.slot + 1}`;
      li.innerHTML = `
        <span>${p.name} ${p.isHost ? '👑' : ''}</span>
        <span class="team-pill ${badgeClass}">${badgeText}</span>
      `;
      list.appendChild(li);
    });
  }

  // --- MATCH & 6-SLOT ARENA INITIALIZATION ---
  function createFighter(slot, info) {
    const cfg = SLOT_CONFIGS[slot];
    const basePlatY = cfg.side === 'L' ? arena.leftY : arena.rightY;
    const platY = Math.max(140, basePlatY + cfg.yOffset);
    const team = info.team || (roomGameMode === 'teams' ? (slot % 2 === 0 ? 'blue' : 'red') : `ffa-${slot}`);

    let color = FFA_COLORS[slot % FFA_COLORS.length];
    if (roomGameMode === 'teams') color = team === 'blue' ? '#58a6ff' : '#ff7b72';

    return {
      slot,
      name: info.name || `Player ${slot + 1}`,
      team,
      color,
      side: cfg.side,
      x: cfg.baseX,
      targetX: cfg.baseX,
      minX: cfg.minX,
      maxX: cfg.maxX,
      y: platY,
      hp: 100,
      alive: true,
      aimAngle: cfg.side === 'L' ? -0.45 : Math.PI + 0.45,
      pullRatio: 0,
      weapon: weaponType,
      lastShotTime: 0,
      hitFlash: 0
    };
  }

  function generateSoloArena(level) {
    const windScale = Math.min(0.20, 0.02 + level * 0.015);
    return {
      wind: Number(((Math.random() * 2 - 1) * windScale).toFixed(3)),
      leftY: 405 + Math.floor(Math.random() * 45),
      rightY: 390 + Math.floor(Math.random() * 60),
      pillarHeight: Math.min(195, 75 + level * 10 + Math.floor(Math.random() * 30)),
      floaterY: level >= 2 ? (150 + Math.floor(Math.random() * 90)) : null
    };
  }

  function startMatch(badgeText, roster = null) {
    hideAllOverlays();
    hud.classList.remove('hidden');
    dodgeControls.classList.remove('hidden');
    document.getElementById('btn-next-rematch').classList.remove('hidden');

    projectiles = [];
    particles = [];
    floatingTexts = [];
    stats = { shots: 0, hits: 0, headshots: 0 };
    drag.active = false;
    matchActive = true;

    if (mode === 'solo') {
      roomGameMode = 'ffa';
      fighters = [
        createFighter(0, { name: getPlayerName(), team: 'blue' }),
        createFighter(1, { name: `CPU (${soloDifficulty.toUpperCase()})`, team: 'red' })
      ];
    } else {
      fighters = roster.map(p => createFighter(p.slot, p));
    }

    matchBadge.textContent = badgeText;
    const windVal = Math.round(arena.wind * 100);
    windIndicator.textContent = windVal === 0 ? 'WIND: CALM' : `WIND: ${Math.abs(windVal)} ${windVal > 0 ? '→' : '←'}`;
    updateHudStats();

    const diffSpec = DIFFICULTIES[soloDifficulty];
    aiTimer = 0;
    aiNextShotDelay = Math.max(0.95, diffSpec.delayBase - soloLevel * 0.08);
    aiPullRatio = 0;
  }

  function updateHudStats() {
    const me = fighters[mySlot];
    if (!me) return;
    const myHp = Math.max(0, Math.ceil(me.hp));
    p1Label.textContent = me.name.toUpperCase();
    p1HpBar.style.width = `${myHp}%`;
    p1HpText.textContent = myHp;

    const enemiesAlive = fighters.filter(f => f.alive && f.team !== me.team);
    if (fighters.length === 2 && enemiesAlive.length <= 1) {
      const opp = fighters[1 - mySlot];
      const oppHp = opp ? Math.max(0, Math.ceil(opp.hp)) : 0;
      p2Label.textContent = opp ? opp.name.toUpperCase() : 'OPP';
      p2HpBar.style.width = `${oppHp}%`;
      p2HpText.textContent = oppHp;
    } else {
      const totalEnemies = fighters.filter(f => f.team !== me.team).length;
      p2Label.textContent = 'ENEMIES';
      p2HpBar.style.width = totalEnemies > 0 ? `${(enemiesAlive.length / totalEnemies) * 100}%` : '0%';
      p2HpText.textContent = `${enemiesAlive.length}/${totalEnemies}`;
    }
  }

  // --- INPUT, DODGE & AI ---
  function getCanvasCoords(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return { x: ((clientX - rect.left) / rect.width) * W, y: ((clientY - rect.top) / rect.height) * H };
  }

  function onPointerDown(e) {
    const me = fighters[mySlot];
    if (!matchActive || !me || !me.alive) return;
    const pt = e.touches ? e.touches[0] : e;
    const pos = getCanvasCoords(pt.clientX, pt.clientY);
    drag.active = true;
    drag.startX = pos.x; drag.startY = pos.y;
    drag.currX = pos.x; drag.currY = pos.y;
    drag.power = 0;
  }

  function onPointerMove(e) {
    const me = fighters[mySlot];
    if (!drag.active || !matchActive || !me || !me.alive) return;
    const pt = e.touches ? e.touches[0] : e;
    const pos = getCanvasCoords(pt.clientX, pt.clientY);
    drag.currX = pos.x; drag.currY = pos.y;

    const dx = drag.startX - drag.currX;
    const dy = drag.startY - drag.currY;
    const dist = Math.hypot(dx, dy);

    if (dist > 8) {
      drag.angle = Math.atan2(dy, dx);
      drag.power = Math.min(MAX_PULL, dist);
      me.aimAngle = drag.angle;
      me.pullRatio = drag.power / MAX_PULL;
      broadcastState();
    }
  }

  function onPointerUp() {
    if (!drag.active) return;
    drag.active = false;
    const me = fighters[mySlot];
    if (!me || !me.alive) return;

    if (matchActive && drag.power > 18) tryFireWeapon(me, drag.angle, drag.power / MAX_PULL);
    me.pullRatio = 0;
    drag.power = 0;
    broadcastState(true);
  }

  canvas.addEventListener('mousedown', onPointerDown);
  window.addEventListener('mousemove', onPointerMove);
  window.addEventListener('mouseup', onPointerUp);
  canvas.addEventListener('touchstart', (e) => { e.preventDefault(); onPointerDown(e); }, { passive: false });
  window.addEventListener('touchmove', (e) => { if (drag.active) e.preventDefault(); onPointerMove(e); }, { passive: false });
  window.addEventListener('touchend', onPointerUp);

  function dodge(dir) {
    const me = fighters[mySlot];
    if (!matchActive || !me || !me.alive) return;
    me.targetX = Math.max(me.minX, Math.min(me.maxX, me.targetX + dir * 55));
    broadcastState(true);
  }

  document.getElementById('btn-dodge-left').addEventListener('click', () => dodge(-1));
  document.getElementById('btn-dodge-right').addEventListener('click', () => dodge(1));
  window.addEventListener('keydown', (e) => {
    if (!matchActive) return;
    if (e.key === 'a' || e.key === 'A' || e.key === 'ArrowLeft') dodge(-1);
    if (e.key === 'd' || e.key === 'D' || e.key === 'ArrowRight') dodge(1);
  });

  function broadcastState(force = false) {
    if (mode !== 'online') return;
    const now = performance.now();
    if (!force && now - lastSyncTime < 45) return;
    lastSyncTime = now;

    const me = fighters[mySlot];
    if (!me) return;
    sendWS({ type: 'sync_state', slot: mySlot, x: me.targetX, aimAngle: me.aimAngle, pullRatio: me.pullRatio, weapon: me.weapon });
  }

  function tryFireWeapon(shooter, angle, pullRatio) {
    const wSpec = WEAPONS[shooter.weapon];
    const now = performance.now();
    if (now - shooter.lastShotTime < wSpec.reloadMs) return;

    shooter.lastShotTime = now;
    const speed = (0.35 + pullRatio * 0.65) * MAX_PULL * wSpec.speedScale;
    const startX = shooter.x + Math.cos(angle) * 26;
    const startY = shooter.y - 46 + Math.sin(angle) * 26;
    const vx = Math.cos(angle) * speed;
    const vy = Math.sin(angle) * speed;

    if (shooter.slot === mySlot) stats.shots++;
    spawnProjectile(startX, startY, vx, vy, shooter.slot, shooter.weapon);

    if (mode === 'online' && shooter.slot === mySlot) {
      sendWS({ type: 'shoot', x: startX, y: startY, vx, vy, owner: shooter.slot, weapon: shooter.weapon });
    }
  }

  function spawnProjectile(x, y, vx, vy, owner, weapon) {
    SFX.playShoot(weapon === 'spear');
    projectiles.push({ x, y, vx, vy, owner, weapon, angle: Math.atan2(vy, vx), active: true });
  }

  function updateAI(dt) {
    if (mode !== 'solo' || !matchActive) return;
    const cpu = fighters[1], player = fighters[0];
    const diffSpec = DIFFICULTIES[soloDifficulty];
    aiTimer += dt;

    if (Math.random() < dt * (diffSpec.dodgeChance + soloLevel * 0.03)) {
      const step = (Math.random() < 0.5 ? -1 : 1) * 48;
      cpu.targetX = Math.max(cpu.minX, Math.min(cpu.maxX, cpu.targetX + step));
    }

    const windupStart = aiNextShotDelay - 0.7;
    if (aiTimer >= windupStart && cpu.pullRatio === 0) {
      cpu.weapon = (soloDifficulty !== 'easy' && soloLevel >= 3 && Math.random() < 0.35) ? 'spear' : 'bow';
      const wSpec = WEAPONS[cpu.weapon];
      const dx = player.x - cpu.x, dy = (player.y - 42) - (cpu.y - 46);
      const flightFrames = Math.max(30, Math.min(62, Math.abs(dx) / 13));
      const reqVx = (dx / flightFrames) - 0.5 * arena.wind * flightFrames;
      const reqVy = (dy / flightFrames) - 0.5 * GRAVITY * flightFrames;

      const spread = Math.max(diffSpec.minSpread, diffSpec.baseSpread - (soloLevel - 1) * 0.015);
      const angleError = (Math.random() * 2 - 1) * spread;
      const powerError = 1 + (Math.random() * 2 - 1) * (spread * 0.65);

      aiAimAngle = Math.atan2(reqVy, reqVx) + angleError;
      const reqSpeed = Math.hypot(reqVx, reqVy) * powerError;
      const maxSpeed = MAX_PULL * wSpec.speedScale;
      aiPullRatio = Math.min(1, Math.max(0.3, (reqSpeed / maxSpeed - 0.35) / 0.65));
    }

    if (aiTimer >= windupStart) {
      cpu.aimAngle = aiAimAngle;
      cpu.pullRatio = Math.min(1, (aiTimer - windupStart) / 0.7) * aiPullRatio;
    }

    if (aiTimer >= aiNextShotDelay) {
      tryFireWeapon(cpu, aiAimAngle, aiPullRatio);
      cpu.pullRatio = 0; aiTimer = 0;
      aiNextShotDelay = Math.max(1.0, diffSpec.delayBase - soloLevel * 0.08 + Math.random() * 0.5);
    }
  }
  // --- PHYSICS & 6-PLAYER HIT DETECTION ---
  function updatePhysics(dt) {
    for (const f of fighters) {
      if (!f.alive) continue;
      f.x += (f.targetX - f.x) * Math.min(1, dt * 14);
      if (f.hitFlash > 0) f.hitFlash = Math.max(0, f.hitFlash - dt * 4);
    }

    const pillarW = 36, pillarX = W / 2 - pillarW / 2, pillarY = H - arena.pillarHeight;
    const fltW = 90, fltH = 18, fltX = W / 2 - fltW / 2, fltY = arena.floaterY;

    for (const p of projectiles) {
      if (!p.active) continue;
      p.vx += arena.wind; p.vy += GRAVITY; p.x += p.vx; p.y += p.vy;
      p.angle = Math.atan2(p.vy, p.vx);

      if (p.x < -50 || p.x > W + 50 || p.y > H) {
        p.active = false; spawnSparks(p.x, Math.min(p.y, H - 4), '#8b949e', 6); continue;
      }
      if (p.x > pillarX && p.x < pillarX + pillarW && p.y > pillarY) {
        p.active = false; spawnSparks(p.x, p.y, '#d29922', 10); continue;
      }
      if (fltY && p.x > fltX && p.x < fltX + fltW && p.y > fltY && p.y < fltY + fltH) {
        p.active = false; spawnSparks(p.x, p.y, '#58a6ff', 10); continue;
      }
      // Main ground platforms stop arrows; upper FFA ledges allow vertical cross-fire
      if ((p.x < 390 && p.y >= arena.leftY) || (p.x > 610 && p.y >= arena.rightY)) {
        p.active = false;
        spawnSparks(p.x, p.y, '#8b949e', 7);
        continue;
      }

      const isAuthority = mode === 'solo' || p.owner === mySlot;
      if (!isAuthority) continue;

      const shooter = fighters[p.owner];
      for (const target of fighters) {
        if (!target.alive || target.slot === p.owner) continue;
        if (roomGameMode === 'teams' && shooter && target.team === shooter.team) continue;

        const distHead = Math.hypot(p.x - target.x, p.y - (target.y - 84));
        const inBody = Math.abs(p.x - target.x) < 18 && p.y >= target.y - 68 && p.y <= target.y - 14;

        if (distHead <= 17 || inBody) {
          p.active = false;
          const isHeadshot = distHead <= 17;

          const wSpec = WEAPONS[p.weapon];
          const damage = isHeadshot ? wSpec.headDmg : wSpec.bodyDmg;

          if (p.owner === mySlot) {
            stats.hits++;
            if (isHeadshot) stats.headshots++;
          }
          applyDamage(target, damage, isHeadshot, p.x, p.y);
          if (mode === 'online') {
            sendWS({ type: 'hit', targetSlot: target.slot, damage, isHeadshot, hitX: p.x, hitY: p.y });
          }
          break;
        }
      }
    }

    projectiles = projectiles.filter(p => p.active);
    for (const pt of particles) { pt.x += pt.vx; pt.y += pt.vy; pt.vy += 0.15; pt.life -= dt * 2.2; }
    particles = particles.filter(pt => pt.life > 0);
    for (const ft of floatingTexts) { ft.y -= dt * 35; ft.life -= dt * 1.4; }
    floatingTexts = floatingTexts.filter(ft => ft.life > 0);
  }

  function applyDamage(target, damage, isHeadshot, hitX, hitY) {
    SFX.playHit(isHeadshot);
    target.hp = Math.max(0, target.hp - damage);
    target.hitFlash = 1;

    spawnSparks(hitX, hitY, isHeadshot ? '#ff7b72' : '#ffa657', isHeadshot ? 18 : 10);
    floatingTexts.push({
      x: target.x, y: target.y - 96,
      text: isHeadshot ? `HEADSHOT -${damage}!` : `-${damage}`,
      color: isHeadshot ? '#ff7b72' : '#f0f6fc', life: 1
    });

    if (target.hp <= 0) {
      target.alive = false;
      spawnSparks(target.x, target.y - 40, target.color, 26);
    }
    updateHudStats();
    checkMatchEnd();
  }

  function checkMatchEnd() {
    if (!matchActive) return;
    const alive = fighters.filter(f => f.alive);
    const me = fighters[mySlot];

    if (roomGameMode === 'teams') {
      const aliveTeams = new Set(alive.map(f => f.team));
      if (aliveTeams.size <= 1) {
        const iWon = me && aliveTeams.has(me.team);
        SFX.playEnd(iWon);
        endMatch(iWon, iWon ? 'Your team dominates the arena!' : 'Enemy team wiped your squad!');
      }
    } else if (alive.length <= 1) {
      const winner = alive[0];
      const iWon = Boolean(winner && winner.slot === mySlot);
      SFX.playEnd(iWon);
      endMatch(iWon, winner ? `${winner.name} is the last stickman standing!` : 'Double elimination!');
    }
  }

  function spawnSparks(x, y, color, count) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2, spd = 1 + Math.random() * 4;
      particles.push({ x, y, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 1.5, color, life: 1 });
    }
  }

  // --- CANVAS 2D RENDERER ---
  function render() {
    ctx.clearRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.03)';
    ctx.lineWidth = 1;
    for (let gx = 0; gx < W; gx += 50) { ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, H); ctx.stroke(); }
    for (let gy = 0; gy < H; gy += 50) { ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(W, gy); ctx.stroke(); }

    drawPlatform(0, arena.leftY, 390);
    drawPlatform(610, arena.rightY, 390);

    // Extra floating ledges for Slots 2–5
    fighters.forEach(f => {
      if (f.slot >= 2) drawLedge(f.minX, f.y, f.maxX - f.minX);
    });

    const pillarW = 36, pillarX = W / 2 - pillarW / 2, pillarY = H - arena.pillarHeight;
    ctx.fillStyle = '#21262d'; ctx.strokeStyle = '#30363d'; ctx.lineWidth = 2;
    ctx.fillRect(pillarX, pillarY, pillarW, arena.pillarHeight);
    ctx.strokeRect(pillarX, pillarY, pillarW, arena.pillarHeight);

    if (arena.floaterY) {
      ctx.fillStyle = '#1f6feb'; ctx.fillRect(W / 2 - 45, arena.floaterY, 90, 18);
      ctx.strokeStyle = '#58a6ff'; ctx.strokeRect(W / 2 - 45, arena.floaterY, 90, 18);
    }

    if (matchActive && drag.active && drag.power > 18) drawTrajectoryPreview();
    for (const f of fighters) if (f.alive) drawStickman(f);
    for (const p of projectiles) drawProjectile(p);

    for (const pt of particles) {
      ctx.globalAlpha = Math.max(0, pt.life); ctx.fillStyle = pt.color;
      ctx.beginPath(); ctx.arc(pt.x, pt.y, 3, 0, Math.PI * 2); ctx.fill();
    }
    for (const ft of floatingTexts) {
      ctx.globalAlpha = Math.max(0, ft.life); ctx.font = 'bold 16px system-ui, sans-serif';
      ctx.fillStyle = ft.color; ctx.textAlign = 'center'; ctx.fillText(ft.text, ft.x, ft.y);
    }
    ctx.globalAlpha = 1;
  }

  function drawPlatform(x, y, width) {
    ctx.fillStyle = '#161b22'; ctx.fillRect(x, y, width, H - y);
    ctx.fillStyle = '#30363d'; ctx.fillRect(x, y, width, 6);
  }

  function drawLedge(x, y, width) {
    ctx.fillStyle = '#21262d'; ctx.fillRect(x, y, width, 10);
    ctx.fillStyle = '#58a6ff'; ctx.fillRect(x, y, width, 3);
  }

  function drawTrajectoryPreview() {
    const me = fighters[mySlot];
    if (!me || !me.alive) return;
    const wSpec = WEAPONS[me.weapon], pullRatio = drag.power / MAX_PULL;
    const speed = (0.35 + pullRatio * 0.65) * MAX_PULL * wSpec.speedScale;
    let simX = me.x + Math.cos(drag.angle) * 26, simY = me.y - 46 + Math.sin(drag.angle) * 26;
    let simVx = Math.cos(drag.angle) * speed, simVy = Math.sin(drag.angle) * speed;

    for (let i = 0; i < 18; i++) {
      simVx += arena.wind; simVy += GRAVITY; simX += simVx; simY += simVy;
      ctx.fillStyle = `rgba(88, 166, 255, ${0.85 - i * 0.045})`;
      ctx.beginPath(); ctx.arc(simX, simY, 3.2 - i * 0.1, 0, Math.PI * 2); ctx.fill();
    }
    ctx.strokeStyle = pullRatio > 0.85 ? '#f85149' : '#3fb950'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(me.x, me.y - 42, 46, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * pullRatio); ctx.stroke();
  }
  function drawStickman(f) {
    ctx.strokeStyle = f.hitFlash > 0 ? '#ffffff' : f.color;
    ctx.lineWidth = 4.5;
    ctx.lineCap = 'round';

    // Larger Head
    ctx.beginPath();
    ctx.arc(f.x, f.y - 84, 14, 0, Math.PI * 2);
    ctx.stroke();

    // Longer Torso
    ctx.beginPath();
    ctx.moveTo(f.x, f.y - 70);
    ctx.lineTo(f.x, f.y - 32);
    ctx.stroke();

    // Wider Stance Legs
    ctx.beginPath();
    ctx.moveTo(f.x, f.y - 32);
    ctx.lineTo(f.x - 14, f.y);
    ctx.moveTo(f.x, f.y - 32);
    ctx.lineTo(f.x + 14, f.y);
    ctx.stroke();

    // Aiming Arm
    const sx = f.x, sy = f.y - 60;
    const hx = sx + Math.cos(f.aimAngle) * 25, hy = sy + Math.sin(f.aimAngle) * 25;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(hx, hy);
    ctx.stroke();

    // Larger Bow or Spear
    ctx.save();
    ctx.translate(hx, hy);
    ctx.rotate(f.aimAngle);
    if (f.weapon === 'bow') {
      ctx.strokeStyle = '#d29922';
      ctx.lineWidth = 3.8;
      ctx.beginPath();
      ctx.arc(-5, 0, 25, -Math.PI * 0.42, Math.PI * 0.42);
      ctx.stroke();

      const pb = -f.pullRatio * 17;
      ctx.strokeStyle = '#8b949e';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(1, -24);
      ctx.lineTo(pb, 0);
      ctx.lineTo(1, 24);
      ctx.stroke();

      if (f.pullRatio > 0.05) {
        ctx.strokeStyle = '#f0f6fc';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(pb, 0);
        ctx.lineTo(pb + 38, 0);
        ctx.stroke();
      }
    } else {
      const sh = -f.pullRatio * 15;
      ctx.strokeStyle = '#a371f7';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(sh - 28, 0);
      ctx.lineTo(sh + 36, 0);
      ctx.stroke();
    }
    ctx.restore();

    // Crisp Name Tag + Wider HP Bar above stickman
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.fillStyle = f.slot === mySlot ? '#58a6ff' : '#c9d1d9';
    ctx.textAlign = 'center';
    ctx.fillText(f.slot === mySlot ? `${f.name} (YOU)` : f.name, f.x, f.y - 114);

    ctx.fillStyle = '#21262d';
    ctx.fillRect(f.x - 24, f.y - 108, 48, 5);
    ctx.fillStyle = f.color;
    ctx.fillRect(f.x - 24, f.y - 108, 48 * (f.hp / 100), 5);
  }

  function drawProjectile(p) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);
    const len = WEAPONS[p.weapon].length * 1.25;
    ctx.strokeStyle = p.weapon === 'spear' ? '#a371f7' : '#f0f6fc';
    ctx.lineWidth = p.weapon === 'spear' ? 4.5 : 3.2;
    ctx.beginPath();
    ctx.moveTo(-len / 2, 0);
    ctx.lineTo(len / 2, 0);
    ctx.stroke();

    ctx.fillStyle = '#ff7b72';
    ctx.beginPath();
    ctx.moveTo(len / 2 + 8, 0);
    ctx.lineTo(len / 2 - 5, -5.5);
    ctx.lineTo(len / 2 - 5, 5.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // --- UI & LOBBY NAVIGATION ---
  function showOverlay(target) {
    [menuScreen, soloSetupScreen, friendScreen, quickScreen, gameoverScreen].forEach(el => el.classList.add('hidden'));
    if (target) target.classList.remove('hidden');
  }
  function hideAllOverlays() { showOverlay(null); }

  function endMatch(iWon, subtitleText) {
    matchActive = false;
    hud.classList.add('hidden');
    dodgeControls.classList.add('hidden');

    const titleEl = document.getElementById('result-title');
    titleEl.textContent = iWon ? 'VICTORY!' : 'DEFEAT';
    titleEl.style.color = iWon ? '#3fb950' : '#f85149';

    document.getElementById('result-subtitle').textContent = subtitleText;
    document.getElementById('stat-shots').textContent = stats.shots;
    document.getElementById('stat-hits').textContent = stats.hits;
    document.getElementById('stat-headshots').textContent = stats.headshots;
    document.getElementById('rematch-status').textContent = '';

    const nextBtn = document.getElementById('btn-next-rematch');
    if (mode === 'solo') {
      nextBtn.textContent = iWon ? `Next Level (Level ${soloLevel + 1})` : `Retry Level ${soloLevel}`;
      nextBtn.dataset.won = iWon ? '1' : '0';
    } else {
      nextBtn.textContent = 'Vote Rematch';
    }
    showOverlay(gameoverScreen);
  }

  btnSound.addEventListener('click', () => {
    const on = SFX.toggle();
    btnSound.textContent = on ? '🔊' : '🔇';
    btnSound.classList.toggle('active', on);
  });

  btnBow.addEventListener('click', () => {
    weaponType = 'bow';
    if (fighters[mySlot]) fighters[mySlot].weapon = 'bow';
    btnBow.classList.add('active'); btnSpear.classList.remove('active');
    broadcastState(true);
  });

  btnSpear.addEventListener('click', () => {
    weaponType = 'spear';
    if (fighters[mySlot]) fighters[mySlot].weapon = 'spear';
    btnSpear.classList.add('active'); btnBow.classList.remove('active');
    broadcastState(true);
  });

  document.getElementById('btn-solo').addEventListener('click', () => showOverlay(soloSetupScreen));
  document.getElementById('btn-solo-back').addEventListener('click', () => showOverlay(menuScreen));

  document.querySelectorAll('#solo-setup-screen .diff-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#solo-setup-screen .diff-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      soloDifficulty = btn.dataset.diff;
    });
  });

  document.getElementById('btn-start-solo').addEventListener('click', () => {
    mode = 'solo'; mySlot = 0;
    const picked = parseInt(document.getElementById('input-start-level').value, 10);
    soloLevel = Math.max(1, Math.min(99, isNaN(picked) ? 1 : picked));
    arena = generateSoloArena(soloLevel);
    startMatch(`LEVEL ${soloLevel}`);
  });

  document.getElementById('btn-friend').addEventListener('click', () => {
    document.getElementById('room-choice-view').classList.remove('hidden');
    document.getElementById('room-waiting-view').classList.add('hidden');
    document.getElementById('friend-error').textContent = '';
    document.getElementById('input-room-code').value = '';
    showOverlay(friendScreen);
  });

  document.getElementById('btn-create-room').addEventListener('click', () => sendWS({ type: 'create_room', name: getPlayerName() }));
  document.getElementById('btn-join-room').addEventListener('click', () => {
    const code = document.getElementById('input-room-code').value.trim();
    if (code.length !== 4) { document.getElementById('friend-error').textContent = 'Enter a 4-letter room code.'; return; }
    sendWS({ type: 'join_room', roomCode: code, name: getPlayerName() });
  });

  document.getElementById('btn-mode-ffa').addEventListener('click', () => sendWS({ type: 'set_room_mode', gameMode: 'ffa' }));
  document.getElementById('btn-mode-teams').addEventListener('click', () => sendWS({ type: 'set_room_mode', gameMode: 'teams' }));
  document.getElementById('btn-host-start').addEventListener('click', () => sendWS({ type: 'start_room_match' }));
  document.querySelectorAll('.chat-chip').forEach(btn => {
    btn.addEventListener('click', () => {
      sendWS({ type: 'lobby_chat', text: btn.dataset.msg });
    });
  });


  document.getElementById('btn-friend-back').addEventListener('click', () => { sendWS({ type: 'cancel_matchmaking' }); showOverlay(menuScreen); });
  document.getElementById('btn-quick').addEventListener('click', () => sendWS({ type: 'quick_match', name: getPlayerName() }));
  document.getElementById('btn-quick-cancel').addEventListener('click', () => { sendWS({ type: 'cancel_matchmaking' }); showOverlay(menuScreen); });

  document.getElementById('btn-next-rematch').addEventListener('click', (e) => {
    if (mode === 'solo') {
      if (e.target.dataset.won === '1') soloLevel++;
      arena = generateSoloArena(soloLevel);
      startMatch(`LEVEL ${soloLevel}`);
    } else {
      document.getElementById('rematch-status').textContent = 'Voted for rematch! Waiting for squad...';
      sendWS({ type: 'rematch' });
    }
  });

  function returnToMenu() {
    matchActive = false;
    sendWS({ type: 'cancel_matchmaking' });
    hud.classList.add('hidden');
    dodgeControls.classList.add('hidden');
    showOverlay(menuScreen);
  }

  document.getElementById('btn-main-menu').addEventListener('click', returnToMenu);
  document.getElementById('btn-exit-match').addEventListener('click', returnToMenu);

  let lastTime = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    if (matchActive) { updateAI(dt); updatePhysics(dt); }
    render();
    requestAnimationFrame(loop);
  }

  connectWS();
  requestAnimationFrame(loop);
})();
