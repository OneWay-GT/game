const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

const scoreEl = document.getElementById('score-val');
const comboEl = document.getElementById('combo-val');
const speedEl = document.getElementById('speed-val');
const nitroBarEl = document.getElementById('nitro-bar');
const hpBarEl = document.getElementById('hp-bar');
const startScreen = document.getElementById('start-screen');
const gameOverScreen = document.getElementById('game-over-screen');

function resize() {
    const container = document.getElementById('game-container');
    canvas.width = container.clientWidth;
    canvas.height = container.clientHeight;
}
window.addEventListener('resize', resize);
resize();

// Налаштування дороги (4 смуги)
const LANES = 4;
const ROAD_MARGIN = 45;

function getLaneCenter(laneIndex) {
    const roadWidth = canvas.width - ROAD_MARGIN * 2;
    const laneWidth = roadWidth / LANES;
    return ROAD_MARGIN + laneWidth * laneIndex + laneWidth / 2;
}

// Стан гри
let gameRunning = false;
let score = 0;
let distance = 0;
let combo = 1;
let comboTimer = 0;
let baseSpeed = 6.5;
let roadOffset = 0;
let screenShake = 0;
let sirenTick = 0;

// Керування
const keys = {};
let touchLeft = false;
let touchRight = false;
let touchNitro = false;

window.addEventListener('keydown', e => keys[e.code] = true);
window.addEventListener('keyup', e => keys[e.code] = false);

// Сенсорні кнопки
const btnLeft = document.getElementById('btn-left');
const btnRight = document.getElementById('btn-right');
const btnNitro = document.getElementById('btn-nitro');

btnLeft.addEventListener('touchstart', e => { e.preventDefault(); touchLeft = true; });
btnLeft.addEventListener('touchend', () => touchLeft = false);
btnRight.addEventListener('touchstart', e => { e.preventDefault(); touchRight = true; });
btnRight.addEventListener('touchend', () => touchRight = false);
btnNitro.addEventListener('touchstart', e => { e.preventDefault(); touchNitro = true; });
btnNitro.addEventListener('touchend', () => touchNitro = false);

// Автомобіль гравця
const player = {
    x: canvas.width / 2,
    y: canvas.height - 140,
    width: 38,
    height: 70,
    vx: 0,
    hp: 100,
    nitro: 100,
    isNitro: false,
    invuln: 0
};

let traffic = [];
let pickups = [];
let particles = [];
let floatingTexts = [];
let spawnTimer = 0;
let pickupTimer = 0;

function resetGame() {
    score = 0;
    distance = 0;
    combo = 1;
    comboTimer = 0;
    baseSpeed = 6.5;
    player.x = getLaneCenter(1);
    player.y = canvas.height - 140;
    player.vx = 0;
    player.hp = 100;
    player.nitro = 100;
    player.invuln = 0;
    traffic = [];
    pickups = [];
    particles = [];
    floatingTexts = [];
    updateHUD();
}

function addFloatingText(x, y, text, color) {
    floatingTexts.push({ x, y, text, color, life: 55 });
}

function createSparks(x, y, color, count = 16) {
    for (let i = 0; i < count; i++) {
        const angle = Math.random() * Math.PI * 2;
        const spd = Math.random() * 5 + 1.5;
        particles.push({
            x, y,
            vx: Math.cos(angle) * spd,
            vy: Math.sin(angle) * spd,
            life: 25,
            maxLife: 25,
            color,
            size: Math.random() * 3 + 1.5
        });
    }
}

function spawnTrafficCar() {
    const lane = Math.floor(Math.random() * LANES);
    const x = getLaneCenter(lane);

    // Перевірка, щоб машини не накладалися одна на одну при спавні
    if (traffic.some(car => Math.abs(car.x - x) < 30 && car.y < 130)) return;

    const rand = Math.random();
    let type = 'sedan';
    let color = '#38bdf8';
    let width = 36;
    let height = 66;
    let speed = baseSpeed * 0.45;

    if (rand > 0.78) {
        type = 'police';
        color = '#1e293b';
        width = 38;
        height = 70;
        speed = baseSpeed * 0.65;
    } else if (rand > 0.52) {
        type = 'truck';
        color = '#f59e0b';
        width = 44;
        height = 96;
        speed = baseSpeed * 0.35;
    } else if (rand > 0.26) {
        type = 'sport';
        color = '#a855f7';
        width = 36;
        height = 64;
        speed = baseSpeed * 0.58;
    }

    // Ліві 2 смуги (0 і 1) — зустрічний рух!
    const isOncoming = lane < 2;

    traffic.push({
        x,
        y: -110,
        lane,
        width,
        height,
        speed: isOncoming ? baseSpeed + speed * 0.8 : baseSpeed - speed,
        color,
        type,
        isOncoming,
        nearMissed: false,
        laneChangeTimer: type === 'police' ? 90 : 9999
    });
}

function spawnPickup() {
    const lane = Math.floor(Math.random() * LANES);
    const x = getLaneCenter(lane);
    const types = [
        { id: 'nitro', icon: '⚡', color: '#00f0ff', label: '+45 НІТРО' },
        { id: 'repair', icon: '🔧', color: '#4ade80', label: '+30 БРОНЯ' },
        { id: 'coin', icon: '💎', color: '#facc15', label: '+500 ОЧОК' }
    ];
    const item = types[Math.floor(Math.random() * types.length)];
    pickups.push({ x, y: -40, radius: 15, ...item });
}

function updateHUD() {
    scoreEl.textContent = Math.floor(score).toLocaleString();
    comboEl.textContent = `Комбо x${combo}`;
    const currentKmh = Math.round((baseSpeed + (player.isNitro ? 5.5 : 0)) * 18);
    speedEl.textContent = `${currentKmh} км/год`;
    nitroBarEl.style.width = `${player.nitro}%`;
    hpBarEl.style.width = `${player.hp}%`;
}

function update() {
    if (!gameRunning) return;

    sirenTick++;
    if (screenShake > 0) screenShake *= 0.85;
    if (player.invuln > 0) player.invuln--;

    // Поступове зростання швидкості гри
    baseSpeed = Math.min(13.5, 6.5 + distance * 0.08);

    // Нітро
    const wantNitro = keys['Space'] || keys['ShiftLeft'] || keys['ShiftRight'] || touchNitro;
    if (wantNitro && player.nitro > 2) {
        player.isNitro = true;
        player.nitro = Math.max(0, player.nitro - 0.65);
    } else {
        player.isNitro = false;
        player.nitro = Math.min(100, player.nitro + 0.12);
    }

    const activeSpeed = baseSpeed + (player.isNitro ? 5.5 : 0);
    roadOffset = (roadOffset + activeSpeed) % 60;
    distance += activeSpeed * 0.002;
    score += activeSpeed * 0.15 * combo;

    // Таймер комбо
    if (combo > 1) {
        comboTimer--;
        if (comboTimer <= 0) combo = 1;
    }

    // Керування авто (плавний занос / дрифт)
    let steer = 0;
    if (keys['ArrowLeft'] || keys['KeyA'] || touchLeft) steer -= 1;
    if (keys['ArrowRight'] || keys['KeyD'] || touchRight) steer += 1;

    player.vx += steer * 0.85;
    player.vx *= 0.84; // інерція для відчуття дрифту
    player.x += player.vx;

    // Газ / гальмо по вертикалі
    if (keys['ArrowUp'] || keys['KeyW']) player.y -= 4.5;
    if (keys['ArrowDown'] || keys['KeyS']) player.y += 4.5;

    player.x = Math.max(ROAD_MARGIN + 22, Math.min(canvas.width - ROAD_MARGIN - 22, player.x));
    player.y = Math.max(120, Math.min(canvas.height - 70, player.y));

    // Слід від нітро
    if (player.isNitro) {
        particles.push({
            x: player.x + (Math.random() - 0.5) * 14,
            y: player.y + player.height / 2,
            vx: (Math.random() - 0.5) * 1.5,
            vy: 4,
            life: 14,
            maxLife: 14,
            color: '#00f0ff',
            size: 4
        });
    }

    // Спавн трафіку та бонусів
    spawnTimer--;
    if (spawnTimer <= 0) {
        spawnTrafficCar();
        spawnTimer = Math.max(24, Math.round(58 - baseSpeed * 2.2));
    }

    pickupTimer--;
    if (pickupTimer <= 0) {
        spawnPickup();
        pickupTimer = 170;
    }

    // Оновлення трафіку
    for (let i = traffic.length - 1; i >= 0; i--) {
        const car = traffic[i];
        car.y += car.speed + (player.isNitro ? 4.5 : 0);

        // Поліція намагається перебудовуватися в смугу гравця
        if (car.type === 'police' && car.y < player.y - 120) {
            car.laneChangeTimer--;
            if (car.laneChangeTimer <= 0) {
                const diff = player.x - car.x;
                car.x += Math.sign(diff) * 1.6;
            }
        }

        // Перевірка небезпечного обгону впритул (Near Miss)
        const dx = Math.abs(player.x - car.x);
        const dy = Math.abs(player.y - car.y);
        const hitW = (player.width + car.width) / 2 - 4;
        const hitH = (player.height + car.height) / 2 - 4;

        if (!car.nearMissed && dx < hitW + 26 && dx >= hitW && dy < hitH) {
            car.nearMissed = true;
            combo = Math.min(10, combo + 1);
            comboTimer = 210;
            const bonus = 150 * combo;
            score += bonus;
            player.nitro = Math.min(100, player.nitro + 12);
            addFloatingText(player.x, player.y - 45, `ВПРИТУЛ! +${bonus}`, '#facc15');
        }

        // Зіткнення
        if (dx < hitW && dy < hitH) {
            if (player.invuln <= 0) {
                player.hp -= car.type === 'truck' ? 45 : 30;
                player.invuln = 45;
                combo = 1;
                screenShake = 18;
                createSparks((player.x + car.x) / 2, (player.y + car.y) / 2, '#f97316', 25);
                addFloatingText(player.x, player.y - 30, 'УДАР!', '#ef4444');
                traffic.splice(i, 1);

                if (player.hp <= 0) {
                    endGame();
                    return;
                }
                continue;
            }
        }

        if (car.y > canvas.height + 130) {
            traffic.splice(i, 1);
        }
    }

    // Оновлення бонусів
    for (let i = pickups.length - 1; i >= 0; i--) {
        const p = pickups[i];
        p.y += activeSpeed * 0.85;

        if (Math.hypot(player.x - p.x, player.y - p.y) < p.radius + 26) {
            if (p.id === 'nitro') player.nitro = Math.min(100, player.nitro + 45);
            if (p.id === 'repair') player.hp = Math.min(100, player.hp + 30);
            if (p.id === 'coin') score += 500 * combo;

            addFloatingText(player.x, player.y - 35, p.label, p.color);
            createSparks(p.x, p.y, p.color, 12);
            pickups.splice(i, 1);
            continue;
        }

        if (p.y > canvas.height + 40) pickups.splice(i, 1);
    }

    // Частинки та текст
    for (let i = particles.length - 1; i >= 0; i--) {
        const pt = particles[i];
        pt.x += pt.vx;
        pt.y += pt.vy;
        pt.life--;
        if (pt.life <= 0) particles.splice(i, 1);
    }

    for (let i = floatingTexts.length - 1; i >= 0; i--) {
        const ft = floatingTexts[i];
        ft.y -= 1.2;
        ft.life--;
        if (ft.life <= 0) floatingTexts.splice(i, 1);
    }

    updateHUD();
}

function drawCar(x, y, w, h, color, isPlayer = false, isOncoming = false, type = 'sedan') {
    ctx.save();
    ctx.translate(x, y);
    if (isPlayer) {
        ctx.rotate(player.vx * 0.028); // нахил корпусу при повороті
    }

    // Тінь під машиною
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.fillRect(-w / 2 + 4, -h / 2 + 6, w, h);

    // Корпус
    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = isPlayer ? '#00f0ff' : color;
    ctx.lineWidth = isPlayer ? 2.5 : 2;
    ctx.shadowBlur = isPlayer ? 15 : 8;
    ctx.shadowColor = isPlayer ? '#00f0ff' : color;

    ctx.beginPath();
    ctx.roundRect(-w / 2, -h / 2, w, h, 8);
    ctx.fill();
    ctx.stroke();

    // Лобове скло
    ctx.fillStyle = 'rgba(148, 163, 184, 0.35)';
    const glassY = isOncoming ? h * 0.08 : -h * 0.25;
    ctx.fillRect(-w * 0.36, glassY, w * 0.72, h * 0.18);

    // Фари та стоп-сигнали
    if (isOncoming) {
        // Зустрічна машина — сліпить білими фарами вниз
        ctx.fillStyle = '#fef08a';
        ctx.fillRect(-w * 0.38, h / 2 - 4, 7, 4);
        ctx.fillRect(w * 0.38 - 7, h / 2 - 4, 7, 4);
    } else {
        // Попутна або гравець — червоні габарити ззаду
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(-w * 0.38, h / 2 - 4, 8, 4);
        ctx.fillRect(w * 0.38 - 8, h / 2 - 4, 8, 4);
    }

    // Мигалка для поліції
    if (type === 'police') {
        const flash = Math.floor(sirenTick / 8) % 2 === 0;
        ctx.fillStyle = flash ? '#ef4444' : '#3b82f6';
        ctx.fillRect(-10, -4, 9, 6);
        ctx.fillStyle = flash ? '#3b82f6' : '#ef4444';
        ctx.fillRect(1, -4, 9, 6);
    }

    ctx.restore();
}

function draw() {
    ctx.save();
    if (screenShake > 0.5) {
        ctx.translate((Math.random() - 0.5) * screenShake, (Math.random() - 0.5) * screenShake);
    }

    // Узбіччя
    ctx.fillStyle = '#070b14';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Асфальт
    const roadWidth = canvas.width - ROAD_MARGIN * 2;
    ctx.fillStyle = '#111827';
    ctx.fillRect(ROAD_MARGIN, 0, roadWidth, canvas.height);

    // Неонові відбійники по краях дороги
    ctx.strokeStyle = '#00f0ff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(ROAD_MARGIN, 0);
    ctx.lineTo(ROAD_MARGIN, canvas.height);
    ctx.moveTo(canvas.width - ROAD_MARGIN, 0);
    ctx.lineTo(canvas.width - ROAD_MARGIN, canvas.height);
    ctx.stroke();

    // Розмітка смуг
    const laneWidth = roadWidth / LANES;
    for (let i = 1; i < LANES; i++) {
        const x = ROAD_MARGIN + laneWidth * i;
        ctx.beginPath();
        if (i === 2) {
            // Подвійна суцільна по центру (розділяє зустрічку і попутку)
            ctx.strokeStyle = '#f59e0b';
            ctx.lineWidth = 2.5;
            ctx.setLineDash([]);
            ctx.moveTo(x - 3, 0);
            ctx.lineTo(x - 3, canvas.height);
            ctx.moveTo(x + 3, 0);
            ctx.lineTo(x + 3, canvas.height);
        } else {
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
            ctx.lineWidth = 2;
            ctx.setLineDash([30, 30]);
            ctx.lineDashOffset = -roadOffset;
            ctx.moveTo(x, 0);
            ctx.lineTo(x, canvas.height);
        }
        ctx.stroke();
    }
    ctx.setLineDash([]);

    // Бонуси на дорозі
    pickups.forEach(p => {
        ctx.save();
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = p.color;
        ctx.stroke();

        ctx.font = '15px Arial';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(p.icon, p.x, p.y + 1);
        ctx.restore();
    });

    // Трафік
    traffic.forEach(car => {
        drawCar(car.x, car.y, car.width, car.height, car.color, false, car.isOncoming, car.type);
    });

    // Гравець (мигає при невразливості після удару)
    if (gameRunning && (player.invuln === 0 || Math.floor(player.invuln / 4) % 2 === 0)) {
        drawCar(player.x, player.y, player.width, player.height, '#00f0ff', true, false);
    }

    // Частинки
    particles.forEach(pt => {
        ctx.save();
        ctx.globalAlpha = pt.life / pt.maxLife;
        ctx.fillStyle = pt.color;
        ctx.fillRect(pt.x, pt.y, pt.size, pt.size);
        ctx.restore();
    });

    // Спливаючий текст
    floatingTexts.forEach(ft => {
        ctx.save();
        ctx.globalAlpha = ft.life / 55;
        ctx.font = 'bold 14px Segoe UI';
        ctx.fillStyle = ft.color;
        ctx.textAlign = 'center';
        ctx.fillText(ft.text, ft.x, ft.y);
        ctx.restore();
    });

    ctx.restore();
}

function loop() {
    update();
    draw();
    requestAnimationFrame(loop);
}

function startGame() {
    resetGame();
    gameRunning = true;
    startScreen.classList.add('hidden');
    gameOverScreen.classList.add('hidden');
}

function endGame() {
    gameRunning = false;
    document.getElementById('final-score').textContent = Math.floor(score).toLocaleString();
    document.getElementById('final-dist').textContent = `${distance.toFixed(1)} км`;
    gameOverScreen.classList.remove('hidden');
}

document.getElementById('start-btn').addEventListener('click', startGame);
document.getElementById('restart-btn').addEventListener('click', startGame);

loop();