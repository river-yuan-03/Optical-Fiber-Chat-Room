let socket;
let isRemoteUpdate = false; 

// Connect to the WebSocket server.
// AI use: ChatGPT helped refine the WebSocket structure and reconnect logic.
function connectWS() {
  const url = (location.protocol === "https:" ? "wss://" : "ws://") + location.host;
  socket = new WebSocket(url);

  // Log connection success.
  socket.onopen = () => {
    console.log("Connected to WebSocket server:", url);
  };

  // Receive remote events.
  // AI use: ChatGPT helped refine JSON parsing and event routing.
  socket.onmessage = (event) => {
    try {
      const data = JSON.parse(event.data);

      // Update shared pointer position.
      if (data && data.type === "pointer") {
        isRemoteUpdate = true;
        mx = data.x;
        my = data.y;

        // Record latest activity.
        lastActionFrame = frameCount;

       isRemoteUpdate = false;
      }

      // Trigger burst from remote input.
      if (data && data.type === "burst") {
        spawnBurst(data.x, data.y, 60, 95);
      }
    } catch (e) {
    }
  };

  // Reconnect when closed.
  socket.onclose = () => {
    console.log("WS closed, reconnecting...");
    setTimeout(connectWS, 600);
  };
}

// Send pointer position and velocity.
// AI use: ChatGPT helped refine the pointer JSON payload.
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

// Send burst event.
// AI use: ChatGPT helped refine the burst JSON payload.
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

// Shared pointer position.
let mx = 0,
  my = 0,
  pmx = 0,
  pmy = 0;

let mouseSpeed = 0;

// Mouse interaction radius.
const MOUSE_RADIUS = 250;

// Mouse push force.
const PUSH_STRENGTH = 3.5;

// Mouse swirl force.
const SWIRL_STRENGTH = 2.0;

function setup() {
  connectWS();

  createCanvas(windowWidth, windowHeight);
  pixelDensity(1);

  // Create trail graphics buffer.
  trails = createGraphics(windowWidth, windowHeight);
  trails.pixelDensity(1);
  trails.background(0);
  trails.colorMode(HSB, 360, 100, 100, 255);

  // Create glow graphics buffer.
  glow = createGraphics(windowWidth, windowHeight);
  glow.pixelDensity(1);
  glow.clear();
  glow.colorMode(HSB, 360, 100, 100, 255);

  // Spawn initial particles.
  // Reference: https://natureofcode.com/particles/
  for (let i = 0; i < START_AGENTS; i++) {
    agents.push(new Agent(random(width), random(height), true));
  }
}

function draw() {
  // Measure idle duration.
  const idleFrames = frameCount - lastActionFrame;
  const idle = constrain(map(idleFrames, 0, 400, 0, 1), 0, 1);

  // Store previous pointer position.
  pmx = mx;
  pmy = my;

  const localX = mouseX;
  const localY = mouseY;
  const localVx = localX - pmouseX;
  const localVy = localY - pmouseY;

  mouseSpeed = constrain(dist(localX, localY, pmouseX, pmouseY), 0, 30);

  // Convert particle count to congestion value.
  const congestion = countTo01(agents.length, HEAVY_START, MAX_AGENTS);

  // Calculate fade amount.
  const baseFade = lerp(35, 5, congestion);
  const idleBoost = lerp(0, 110, idle);
  const fade = baseFade + idleBoost;

  // Fade trail layer.
  trails.noStroke();
  trails.fill(0, 0, 0, fade);
  trails.rect(0, 0, width, height);

  // Fade glow layer.
  glow.noStroke();
  glow.fill(0, 0, 0, fade * 1.15);
  glow.rect(0, 0, width, height);

  // Add particles as the system grows.
  // Reference: https://natureofcode.com/particles/
  let addPerFrame = 0;
  if (agents.length > 5000) addPerFrame = 1;
  if (agents.length > 12000) addPerFrame = 2;
  if (agents.length > 18000) addPerFrame = 3;

  // Spawn additional particles.
  for (let k = 0; k < addPerFrame; k++) {
    if (agents.length < MAX_AGENTS)
      agents.push(new Agent(random(width), random(height), false));
  }

  // Adjust update count for performance.
  // AI use: ChatGPT helped refine these update thresholds.
  let iterations = 1;
  if (agents.length > HEAVY_START) iterations = 2;
  if (agents.length > 22000) iterations = 3;

  for (let it = 0; it < iterations; it++) {
    for (let i = 0; i < agents.length; i++) agents[i].step(congestion);
  }

  // Adjust drawing frequency for performance.
  // AI use: ChatGPT helped refine these drawing thresholds.
  let drawEvery = 1;
  if (agents.length > 8000) drawEvery = 2;
  if (agents.length > 15000) drawEvery = 3;
  if (agents.length > 20000) drawEvery = 4;

  for (let i = 0; i < agents.length; i += drawEvery) {
    agents[i].drawFiber(trails, glow, congestion);
  }

  // Apply glitch effect at high density.
  if (agents.length > GLITCH_START) glitchPass(trails, congestion, idle);

  // Draw final image.
  background(0);
  image(trails, 0, 0);
  push();
  blendMode(ADD);
  image(glow, 0, 0);
  pop();

  // Remove extra particles after inactivity.
  if (idleFrames > 90 && agents.length > CALM_AGENTS) {
    agents.splice(0, min(220, agents.length - CALM_AGENTS));
  }

  // Broadcast pointer movement.
  if (frameCount % 2 === 0 && (abs(localVx) + abs(localVy) > 0.5)) {
    sendPointer(localX, localY, localVx, localVy);
  }
}

function countTo01(n, start, max) {
  return constrain((n - start) / (max - start), 0, 1);
}

// Spawn a burst near one point.
// Reference: https://natureofcode.com/particles/
function spawnBurst(x, y, burst = 60, radius = 95) {
  for (let i = 0; i < burst; i++) {
    if (agents.length >= MAX_AGENTS) break;
    agents.push(new Agent(x + random(-radius, radius), y + random(-radius, radius), false));
  }
}

// Mouse moved event.
function mouseMoved() {
  lastActionFrame = frameCount;

  sendPointer(mouseX, mouseY, mouseX - pmouseX, mouseY - pmouseY);
}

// Mouse dragged event.
function mouseDragged() {
  lastActionFrame = frameCount;

  sendPointer(mouseX, mouseY, mouseX - pmouseX, mouseY - pmouseY);

  const add = 2;
  for (let i = 0; i < add; i++) {
    if (agents.length < MAX_AGENTS) {
      // Add particles around the cursor.
      // Reference: https://natureofcode.com/particles/
      agents.push(new Agent(mouseX + random(-20, 20), mouseY + random(-20, 20), false));
    }
  }
}

function mousePressed() {
  lastActionFrame = frameCount;

  spawnBurst(mouseX, mouseY, 60, 95);

  sendBurst(mouseX, mouseY);
}

// Keyboard input event.
function keyPressed() {
  lastActionFrame = frameCount;
  glitchMode = (glitchMode + 1) % 3;
}

// Apply glitch displacement to the image.
// Reference: https://editor.p5js.org/aferriss/sketches/45meFjN0m
function glitchPass(g, intensity01, idle) {
  const s = intensity01 * lerp(1, 0.85, idle);

  const interval = floor(lerp(18, 5, s));
  if (frameCount % interval !== 0) return;

  const snap = g.get();

  if (glitchMode === 0) {
    // Block displacement mode.
    const blocks = floor(lerp(0, 65, s));
    for (let b = 0; b < blocks; b++) {
      const w = floor(random(50, 210));
      const h = floor(random(25, 140));
      const x = floor(random(width - w));
      const y = floor(random(height - h));
      const dx = floor(random(-180, 180) * s);
      const dy = floor(random(-90, 90) * s);

      // Copy and offset image blocks.
      // Reference: https://editor.p5js.org/aferriss/sketches/45meFjN0m
      g.copy(snap, x, y, w, h, x + dx, y + dy, w, h);
    }
  } else if (glitchMode === 1) {
    // Horizontal slice mode.
    const slices = floor(lerp(0, 55, s));
    for (let i = 0; i < slices; i++) {
      const y = floor(random(height));
      const h = floor(random(2, 22));
      const dx = floor(random(-160, 160) * s);

      // Copy and offset horizontal strips.
      // Reference: https://editor.p5js.org/aferriss/sketches/45meFjN0m
      g.copy(snap, 0, y, width, h, dx, y, width, h);
    }
  } else {
    // Ghost overlay mode.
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
  // Create one particle agent.
  constructor(x, y, calm) {
    this.x = x;
    this.y = y;
    this.vx = random(-0.45, 0.45);
    this.vy = random(-0.45, 0.45);
    this.seed = random(1000);
    this.calm = calm;

    // Assign hue variation.
    const base = random(0, 360);
    this.hue = (base + random([-35, 0, 35])) % 360;

    // Assign lifespan.
    // Reference: https://natureofcode.com/particles/
    this.life = calm ? random(900, 1600) : random(650, 1500);
  }

  step(congestion01) {
    const t = frameCount * 0.0026;

    // Build motion from environmental values.
    // Reference: https://natureofcode.com/autonomous-agents/
    const n1 = noise(this.x * 0.0016, this.y * 0.0016, t + this.seed);
    const n2 = noise(this.y * 0.0016, this.x * 0.0016, t + 40 + this.seed);
    const angle = TWO_PI * (n1 + n2);

    // Adjust speed by state and congestion.
    const speed = (this.calm ? 0.55 : 0.88) * (1.0 + 0.12 * congestion01);

    this.vx = this.vx * 0.9 + cos(angle) * 0.085 * speed;
    this.vy = this.vy * 0.9 + sin(angle) * 0.085 * speed;

    const dxm = this.x - mx;
    const dym = this.y - my;
    const d2 = dxm * dxm + dym * dym;

    // Apply local interaction near the pointer.
    // Reference: https://natureofcode.com/autonomous-agents/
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

    // Bounce at edges.
    if (this.x < 0 || this.x > width) this.vx *= -1;
    if (this.y < 0 || this.y > height) this.vy *= -1;

    // Reduce lifespan.
    this.life -= 1.0;

    // Reset particle when lifespan ends.
    // Reference: https://natureofcode.com/particles/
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

  // Draw one particle as a short line.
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

// Resize buffers with the window.
function windowResized() {
  resizeCanvas(windowWidth, windowHeight);

  // Rebuild trail buffer.
  const oldT = trails;
  trails = createGraphics(windowWidth, windowHeight);
  trails.pixelDensity(1);
  trails.background(0);
  trails.colorMode(HSB, 350, 100, 100, 255);
  trails.image(oldT, 0, 0);

  // Rebuild glow buffer.
  const oldG = glow;
  glow = createGraphics(windowWidth, windowHeight);
  glow.pixelDensity(1);
  glow.clear();
  glow.colorMode(HSB, 360, 100, 100, 255);
  glow.image(oldG, 0, 0);
}
