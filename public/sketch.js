let socket;
let isRemoteUpdate = false; 

function connectWS() {
  const url = (location.protocol === "https:" ? "wss://" : "ws://") + location.host;
  socket = new WebSocket(url);

  socket.onopen = () => {
    console.log("Connected to WebSocket server:", url);
  };

  socket.onmessage = (event) => {
    try {
      const data = JSON.parse(event.data);

      if (data && data.type === "pointer") {
        isRemoteUpdate = true;
        mx = data.x;
        my = data.y;

        lastActionFrame = frameCount;

       isRemoteUpdate = false;
      }

      if (data && data.type === "burst") {
        spawnBurst(data.x, data.y, 60, 95);
      }
    } catch (e) {
    }
  };

  socket.onclose = () => {
    console.log("WS closed, reconnecting...");
    setTimeout(connectWS, 600);
  };
}

function sendPointer(x, y, vx, vy) {
  if (!socket || socket.readyState !== WebSocket.OPEN) return;
  socket.send(
    JSON.stringify({
      type: "pointer",
      x,
      y,
      vx,
      vy,
      t: Date.now(),
    })
  );
}

function sendBurst(x, y) {
  if (!socket || socket.readyState !== WebSocket.OPEN) return;
  socket.send(
    JSON.stringify({
      type: "burst",
      x,
      y,
      t: Date.now(),
    })
  );
}

let agents = [];
let trails;
let glow;
let glitchMode = 0;
let lastActionFrame = 0;

const START_AGENTS = 150;
const CALM_AGENTS = 150;
const MAX_AGENTS = 25000;

const HEAVY_START = 15000;
const GLITCH_START = 20000;

let mx = 0,
  my = 0,
  pmx = 0,
  pmy = 0;
let mouseSpeed = 0;
const MOUSE_RADIUS = 250;
const PUSH_STRENGTH = 3.5;
const SWIRL_STRENGTH = 2.0;

function setup() {
  connectWS();

  createCanvas(windowWidth, windowHeight);
  pixelDensity(1);

  trails = createGraphics(windowWidth, windowHeight);
  trails.pixelDensity(1);
  trails.background(0);
  trails.colorMode(HSB, 360, 100, 100, 255);

  glow = createGraphics(windowWidth, windowHeight);
  glow.pixelDensity(1);
  glow.clear();
  glow.colorMode(HSB, 360, 100, 100, 255);

  for (let i = 0; i < START_AGENTS; i++) {
    agents.push(new Agent(random(width), random(height), true));
  }
}

function draw() {
  const idleFrames = frameCount - lastActionFrame;
  const idle = constrain(map(idleFrames, 0, 400, 0, 1), 0, 1);

  pmx = mx;
  pmy = my;
  const localX = mouseX;
  const localY = mouseY;
  const localVx = localX - pmouseX;
  const localVy = localY - pmouseY;

  mouseSpeed = constrain(dist(localX, localY, pmouseX, pmouseY), 0, 30);

  const congestion = countTo01(agents.length, HEAVY_START, MAX_AGENTS);

  const baseFade = lerp(35, 5, congestion);
  const idleBoost = lerp(0, 110, idle);
  const fade = baseFade + idleBoost;

  trails.noStroke();
  trails.fill(0, 0, 0, fade);
  trails.rect(0, 0, width, height);

  glow.noStroke();
  glow.fill(0, 0, 0, fade * 1.15);
  glow.rect(0, 0, width, height);

  let addPerFrame = 0;
  if (agents.length > 5000) addPerFrame = 1;
  if (agents.length > 12000) addPerFrame = 2;
  if (agents.length > 18000) addPerFrame = 3;

  for (let k = 0; k < addPerFrame; k++) {
    if (agents.length < MAX_AGENTS)
      agents.push(new Agent(random(width), random(height), false));
  }

  let iterations = 1;
  if (agents.length > HEAVY_START) iterations = 2;
  if (agents.length > 22000) iterations = 3;

  for (let it = 0; it < iterations; it++) {
    for (let i = 0; i < agents.length; i++) agents[i].step(congestion);
  }

  let drawEvery = 1;
  if (agents.length > 8000) drawEvery = 2;
  if (agents.length > 15000) drawEvery = 3;
  if (agents.length > 20000) drawEvery = 4;

  for (let i = 0; i < agents.length; i += drawEvery) {
    agents[i].drawFiber(trails, glow, congestion);
  }

  if (agents.length > GLITCH_START) glitchPass(trails, congestion, idle);

  background(0);
  image(trails, 0, 0);
  push();
  blendMode(ADD);
  image(glow, 0, 0);
  pop();

  if (idleFrames > 90 && agents.length > CALM_AGENTS) {
    agents.splice(0, min(220, agents.length - CALM_AGENTS));
  }

  if (frameCount % 2 === 0 && (abs(localVx) + abs(localVy) > 0.5)) {
    sendPointer(localX, localY, localVx, localVy);
  }
}

function countTo01(n, start, max) {
  return constrain((n - start) / (max - start), 0, 1);
}

function spawnBurst(x, y, burst = 60, radius = 95) {
  for (let i = 0; i < burst; i++) {
    if (agents.length >= MAX_AGENTS) break;
    agents.push(new Agent(x + random(-radius, radius), y + random(-radius, radius), false));
  }
}

function mouseMoved() {
  lastActionFrame = frameCount;

  sendPointer(mouseX, mouseY, mouseX - pmouseX, mouseY - pmouseY);
}

function mouseDragged() {
  lastActionFrame = frameCount;

  sendPointer(mouseX, mouseY, mouseX - pmouseX, mouseY - pmouseY);

  const add = 2;
  for (let i = 0; i < add; i++) {
    if (agents.length < MAX_AGENTS) {
      agents.push(new Agent(mouseX + random(-20, 20), mouseY + random(-20, 20), false));
    }
  }
}

function mousePressed() {
  lastActionFrame = frameCount;

  spawnBurst(mouseX, mouseY, 60, 95);

  sendBurst(mouseX, mouseY);
}

function keyPressed() {
  lastActionFrame = frameCount;
  glitchMode = (glitchMode + 1) % 3;
}

function glitchPass(g, intensity01, idle) {
  const s = intensity01 * lerp(1, 0.85, idle);

  const interval = floor(lerp(18, 5, s));
  if (frameCount % interval !== 0) return;

  const snap = g.get();

  if (glitchMode === 0) {
    const blocks = floor(lerp(0, 65, s));
    for (let b = 0; b < blocks; b++) {
      const w = floor(random(50, 210));
      const h = floor(random(25, 140));
      const x = floor(random(width - w));
      const y = floor(random(height - h));
      const dx = floor(random(-180, 180) * s);
      const dy = floor(random(-90, 90) * s);
      g.copy(snap, x, y, w, h, x + dx, y + dy, w, h);
    }
  } else if (glitchMode === 1) {
    const slices = floor(lerp(0, 55, s));
    for (let i = 0; i < slices; i++) {
      const y = floor(random(height));
      const h = floor(random(2, 22));
      const dx = floor(random(-160, 160) * s);
      g.copy(snap, 0, y, width, h, dx, y, width, h);
    }
  } else {
    const ox = floor(random(-30, 30) * s);
    const oy = floor(random(-20, 20) * s);
    push();
    blendMode(ADD);
    tint(255, 45);
    image(snap, ox, oy);
    tint(120, 35);
    image(snap, -ox, -oy);
    pop();
    noTint();
    blendMode(BLEND);
  }
}

class Agent {
  constructor(x, y, calm) {
    this.x = x;
    this.y = y;
    this.vx = random(-0.45, 0.45);
    this.vy = random(-0.45, 0.45);
    this.seed = random(1000);
    this.calm = calm;

    const base = random(0, 360);
    this.hue = (base + random([-35, 0, 35])) % 360;

    this.life = calm ? random(900, 1600) : random(650, 1500);
  }

  step(congestion01) {
    const t = frameCount * 0.0026;

    const n1 = noise(this.x * 0.0016, this.y * 0.0016, t + this.seed);
    const n2 = noise(this.y * 0.0016, this.x * 0.0016, t + 40 + this.seed);
    const angle = TWO_PI * (n1 + n2);

    const speed = (this.calm ? 0.55 : 0.88) * (1.0 + 0.12 * congestion01);

    this.vx = this.vx * 0.9 + cos(angle) * 0.085 * speed;
    this.vy = this.vy * 0.9 + sin(angle) * 0.085 * speed;

    const dxm = this.x - mx;
    const dym = this.y - my;
    const d2 = dxm * dxm + dym * dym;

    if (d2 < MOUSE_RADIUS * MOUSE_RADIUS) {
      const d = sqrt(d2) + 0.0001;
      const falloff = 1.0 - d / MOUSE_RADIUS;

      const speedFactor = mouseSpeed / 40.0;

      const push = PUSH_STRENGTH * falloff * (0.35 + 0.65 * speedFactor);
      this.vx += (dxm / d) * push;
      this.vy += (dym / d) * push;

      const swirl = SWIRL_STRENGTH * falloff * (0.2 + 0.8 * speedFactor);
      this.vx += (-dym / d) * swirl;
      this.vy += (dxm / d) * swirl;
    }

    this.x += this.vx;
    this.y += this.vy;

    if (this.x < 0 || this.x > width) this.vx *= -1;
    if (this.y < 0 || this.y > height) this.vy *= -1;

    this.life -= 1.0;

    if (this.life <= 0) {
      this.x = random(width);
      this.y = random(height);
      this.vx = random(-0.6, 0.6);
      this.vy = random(-0.6, 0.6);
      this.life = random(700, 1500);
      this.calm = false;
      const base = random(0, 360);
      this.hue = (base + random([-35, 0, 35])) % 360;
    }
  }

  drawFiber(g, glowG, congestion01) {
    g.colorMode(HSB, 360, 100, 100, 255);
    glowG.colorMode(HSB, 360, 100, 100, 255);

    const wMain = lerp(1.2, 0.55, congestion01);
    const wGlow = lerp(2.2, 1.0, congestion01);

    const h = (this.hue + frameCount * 0.05) % 360;
    const s = this.calm ? 70 : 95;
    const b = 100;

    g.stroke(h, s, b, this.calm ? 75 : 110);
    g.strokeWeight(wMain);

    glowG.stroke(h, s, b, this.calm ? 18 : 28);
    glowG.strokeWeight(wGlow);

    const dx = this.vx * 2.5;
    const dy = this.vy * 2.5;

    g.line(this.x, this.y, this.x - dx, this.y - dy);
    glowG.line(this.x, this.y, this.x - dx, this.y - dy);
  }
}

function windowResized() {
  resizeCanvas(windowWidth, windowHeight);

  const oldT = trails;
  trails = createGraphics(windowWidth, windowHeight);
  trails.pixelDensity(1);
  trails.background(0);
  trails.colorMode(HSB, 350, 100, 100, 255);
  trails.image(oldT, 0, 0);

  const oldG = glow;
  glow = createGraphics(windowWidth, windowHeight);
  glow.pixelDensity(1);
  glow.clear();
  glow.colorMode(HSB, 360, 100, 100, 255);
  glow.image(oldG, 0, 0);
}
