'use strict';
// Live data from the bot: players on the front, the live map, squadrons and recruitment.
// Opened straight from a file (no bot behind it), all of this stays hidden.
(() => {
  const POLL = 2000;
  const STATE = {Ours:['#fff1df','Held'], Contested:['#e9b44c','Contested'], Legion:['#ff321f','Legion'], Unknown:['#8b7f79','Unknown']};
  const SQUAD = {
    Spearhead:'#E8EEF2', Vanguard:'#FF8A4C', Sabre:'#E05555', Longbow:'#46BE78', Bastion:'#B8A07A',
    Blackthorn:'#9A6CD6', Crosswind:'#5ED6D0', Halberd:'#D6C24A', Hound:'#C47A4A', Rampart:'#7A8FA6',
    Shrike:'#FF6FB0', Scale:'#FFD250', Bayonet:'#5AA0FF', Viper:'#B5E550'
  };
  // the ground, in the site's colours
  const GROUND = [[46,40,38],[17,22,27],[120,108,100],[66,56,48],[58,54,53],[176,166,158],[33,30,29],[104,90,84]];
  const get = async url => {
    const res = await fetch(url, {cache:'no-store'});
    if (!res.ok) throw new Error(res.status);
    return res.json();
  };
  const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
  const clock = h => {
    const m = Math.round(h * 60) % 1440;
    return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  };

  // the opening: how many are out there
  const count = $('#live-count'), front = $('#front');
  function headline(players) {
    $('.live').hidden = players < 1;
    count.textContent = plural(players, 'pilot', 'pilots') + ' on the front';
  }

  // the map
  const canvas = $('#map'), g = canvas.getContext('2d');
  const tabs = $('#tabs'), meta = $('#front-meta'), empty = $('#front-empty');
  const maps = new Map(), drawn = new Map(), dots = new Map();
  let servers = [], chosen = null, last = 0, view = {zoom:1, x:0, y:0}, dpr = 1;
  let hover = null;

  function decode(scan) {
    const raw = atob(scan.grid), count = scan.cols * scan.rows;
    const h = new Float32Array(count), k = new Uint8Array(count);
    for (let i = 0; i < count; i++) {
      h[i] = (raw.charCodeAt(i * 2) || 0) / 255;
      k[i] = Math.min(raw.charCodeAt(i * 2 + 1) || 0, GROUND.length - 1);
    }
    return {h, k};
  }
  // the ground drawn once per map, one pixel a cell
  function ground(map) {
    if (drawn.has(map.placeId)) return drawn.get(map.placeId);
    const {cols, rows} = map.scan, {h, k} = decode(map.scan);
    const art = document.createElement('canvas');
    art.width = cols; art.height = rows;
    const px = art.getContext('2d'), img = px.createImageData(cols, rows);
    const at = (c, r) => h[Math.min(rows-1, Math.max(0, r)) * cols + Math.min(cols-1, Math.max(0, c))];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const i = r * cols + c, kind = k[i];
      const shade = Math.max(.55, Math.min(1.5, 1 + (at(c-1, r-1) - at(c+1, r+1)) * 7 + (kind === 1 ? 0 : (h[i] - .5) * .3)));
      GROUND[kind].forEach((v, j) => img.data[i * 4 + j] = Math.min(255, v * shade));
      img.data[i * 4 + 3] = 255;
    }
    px.putImageData(img, 0, 0);
    drawn.set(map.placeId, art);
    return art;
  }

  async function mapFor(placeId) {
    if (!maps.has(placeId)) maps.set(placeId, get('/api/map/' + placeId).catch(() => null));
    return maps.get(placeId);
  }

  function size() {
    const box = canvas.getBoundingClientRect();
    dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(box.width * dpr);
    canvas.height = Math.round(box.height * dpr);
  }

  // world position to screen, fitted to the box then zoomed
  function frame(map) {
    const W = canvas.width / dpr, H = canvas.height / dpr, {cols, rows, cell} = map.scan;
    const fit = Math.min(W / cols, H / rows) * .94 * view.zoom;
    const ox = (W - cols * fit) / 2 + view.x, oy = (H - rows * fit) / 2 + view.y;
    return {fit, ox, oy, W, H, to: (x, z) => [ox + (x - map.scan.x) / cell * fit, oy + (z - map.scan.z) / cell * fit]};
  }

  let current = null;
  function draw(now) {
    requestAnimationFrame(draw);
    const server = servers.find(s => s.id === chosen);
    if (!current || !server || !canvas.width) return;
    const map = current, f = frame(map), W = f.W, H = f.H;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    g.globalAlpha = .9;
    g.drawImage(ground(map), f.ox, f.oy, map.scan.cols * f.fit, map.scan.rows * f.fit);
    g.globalAlpha = 1;

    // a faint grid, like the HUD
    g.strokeStyle = 'rgba(255,234,221,.07)'; g.lineWidth = 1;
    const step = 48;
    g.beginPath();
    for (let x = (f.ox % step + step) % step; x < W; x += step) { g.moveTo(Math.round(x) + .5, 0); g.lineTo(Math.round(x) + .5, H); }
    for (let y = (f.oy % step + step) % step; y < H; y += step) { g.moveTo(0, Math.round(y) + .5); g.lineTo(W, Math.round(y) + .5); }
    g.stroke();

    g.strokeStyle = 'rgba(255,241,223,.35)'; g.lineWidth = Math.max(1.2, f.fit * .5);
    for (const road of map.roads || []) {
      g.beginPath();
      road.forEach(([x, z], i) => { const [px, py] = f.to(x, z); i ? g.lineTo(px, py) : g.moveTo(px, py); });
      g.stroke();
    }

    g.font = '11px Consolas, "Courier New", monospace';
    g.textBaseline = 'top';
    for (const s of map.sectors || []) {
      const [color] = STATE[s.state] || STATE.Unknown;
      const [x1, y1] = f.to(Math.min(s.x1, s.x2), Math.min(s.z1, s.z2)), [x2, y2] = f.to(Math.max(s.x1, s.x2), Math.max(s.z1, s.z2));
      g.fillStyle = color; g.globalAlpha = s.state === 'Legion' ? .1 : .06;
      g.fillRect(x1, y1, x2 - x1, y2 - y1);
      g.globalAlpha = .8; g.strokeStyle = color; g.lineWidth = 1;
      g.setLineDash(s.state === 'Unknown' ? [4, 4] : []);
      g.strokeRect(Math.round(x1) + .5, Math.round(y1) + .5, Math.round(x2 - x1), Math.round(y2 - y1));
      g.setLineDash([]);
      g.globalAlpha = 1; g.fillStyle = color;
      g.fillText(s.name.toUpperCase() + ' / ' + (STATE[s.state] || STATE.Unknown)[1].toUpperCase(), x1 + 6, y1 + 6);
    }

    // players glide to where they were last seen
    const k = Math.min(1, (now - last) / POLL);
    const ease = k * k * (3 - 2 * k);
    hover = null;
    // names only where they fit; the rest show when pointed at
    const roomy = W >= 600 || view.zoom >= 2, taken = [];
    for (const p of server.positions) {
      const dot = dots.get(server.id + p.name) || {fx:p.x, fz:p.z, tx:p.x, tz:p.z};
      const x = dot.fx + (dot.tx - dot.fx) * ease, z = dot.fz + (dot.tz - dot.fz) * ease;
      const [px, py] = f.to(x, z);
      if (px < -20 || py < -20 || px > W + 20 || py > H + 20) continue;
      const color = SQUAD[p.squadron] || '#fff1df';
      g.save(); g.translate(px, py); g.transform(1, 0, -.2, 1, 0, 0);
      g.fillStyle = '#100f10'; g.fillRect(-4, -6, 8, 12);
      g.fillStyle = color; g.fillRect(-2.5, -4.5, 5, 9);
      g.restore();
      if (pointer && Math.hypot(pointer[0] - px, pointer[1] - py) < 12) hover = {p, px, py, color};
      const label = p.name.toUpperCase(), lw = g.measureText(label).width;
      const box = [px + 8, py - 6, px + 8 + lw, py + 7];
      if (roomy && !taken.some(b => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) {
        taken.push(box);
        g.globalAlpha = .85; g.fillStyle = '#fff1df';
        g.fillText(label, px + 8, py - 5);
        g.globalAlpha = 1;
      }
    }
    if (hover) {
      const text = [hover.p.name, hover.p.squadron].filter(Boolean).join(' / ').toUpperCase();
      const w = g.measureText(text).width + 12;
      g.fillStyle = '#100f10e6'; g.fillRect(hover.px + 6, hover.py + 8, w, 18);
      g.fillStyle = hover.color; g.fillText(text, hover.px + 12, hover.py + 12);
    }

    // corner ticks
    g.strokeStyle = '#ff321f'; g.lineWidth = 2;
    [[0,0,1,1],[W,0,-1,1],[0,H,1,-1],[W,H,-1,-1]].forEach(([x, y, sx, sy]) => {
      g.beginPath(); g.moveTo(x + sx * 1, y + sy * 18); g.lineTo(x + sx * 1, y + sy * 1); g.lineTo(x + sx * 18, y + sy * 1); g.stroke();
    });
  }

  // drag to move, wheel or pinch to zoom
  let pointer = null, drag = null;
  canvas.addEventListener('pointermove', e => {
    const box = canvas.getBoundingClientRect();
    pointer = [e.clientX - box.left, e.clientY - box.top];
    if (drag) { view.x = drag.vx + e.clientX - drag.x; view.y = drag.vy + e.clientY - drag.y; }
  });
  canvas.addEventListener('pointerleave', () => { pointer = null; });
  canvas.addEventListener('pointerdown', e => {
    drag = {x:e.clientX, y:e.clientY, vx:view.x, vy:view.y};
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointerup', () => { drag = null; });
  canvas.addEventListener('wheel', e => {
    e.preventDefault();
    const box = canvas.getBoundingClientRect(), W = box.width, H = box.height;
    const mx = e.clientX - box.left - W / 2, my = e.clientY - box.top - H / 2;
    const zoom = Math.min(8, Math.max(1, view.zoom * Math.exp(-e.deltaY * .0015)));
    const r = zoom / view.zoom;
    view.x = mx - (mx - view.x) * r; view.y = my - (my - view.y) * r; view.zoom = zoom;
    if (zoom === 1) view.x = view.y = 0;
  }, {passive:false});
  canvas.addEventListener('dblclick', () => { view = {zoom:1, x:0, y:0}; });

  async function choose(id) {
    if (chosen !== id) view = {zoom:1, x:0, y:0};
    chosen = id;
    [...tabs.children].forEach(t => t.setAttribute('aria-selected', String(t.dataset.id === id)));
    const server = servers.find(s => s.id === id);
    current = server && server.hasMap ? await mapFor(server.placeId) : null;
    canvas.hidden = !current;
    describe();
  }

  function describe() {
    const server = servers.find(s => s.id === chosen);
    if (!server) { meta.textContent = ''; return; }
    const bits = [server.map, plural(server.players, 'pilot', 'pilots')];
    if (server.weather) bits.push(server.weather);
    if (typeof server.hour === 'number') bits.push(clock(server.hour));
    meta.textContent = bits.join(' / ');
  }

  function tabsFor(list) {
    const seen = {};
    const labels = list.map(s => {
      seen[s.map] = (seen[s.map] || 0) + 1;
      return s.map + (list.filter(o => o.map === s.map).length > 1 ? ' ' + String(seen[s.map]).padStart(2, '0') : '');
    });
    const key = list.map(s => s.id).join();
    if (tabs.dataset.key !== key) {
      tabs.dataset.key = key;
      tabs.replaceChildren(...list.map((s, i) => {
        const b = document.createElement('button');
        b.setAttribute('role', 'tab'); b.dataset.id = s.id;
        b.innerHTML = '<span></span><small></small>';
        b.onclick = () => choose(s.id);
        return b;
      }));
    }
    list.forEach((s, i) => {
      const b = tabs.children[i];
      b.firstChild.textContent = labels[i];
      b.lastChild.textContent = s.players;
      b.setAttribute('aria-selected', String(s.id === chosen));
    });
  }

  async function poll() {
    let data;
    try { data = await get('/api/live'); } catch { return false; }
    // where each dot is heading next
    const k = Math.min(1, (performance.now() - last) / POLL), ease = k * k * (3 - 2 * k);
    const next = new Map();
    for (const s of data.servers) for (const p of s.positions) {
      const old = dots.get(s.id + p.name);
      const fx = old ? old.fx + (old.tx - old.fx) * ease : p.x, fz = old ? old.fz + (old.tz - old.fz) * ease : p.z;
      next.set(s.id + p.name, {fx, fz, tx:p.x, tz:p.z});
    }
    dots.clear(); next.forEach((v, key) => dots.set(key, v));
    last = performance.now();
    servers = data.servers;
    headline(data.players);
    front.hidden = false;
    $('nav a[href="#front"]').hidden = false;
    empty.hidden = servers.length > 0;
    $('.board').hidden = servers.length === 0;
    tabsFor(servers);
    if (!servers.some(s => s.id === chosen) && servers.length) await choose(servers[0].id);
    describe();
    return true;
  }

  // squadrons and recruitment
  async function status() {
    let data;
    try { data = await get('/api/status'); } catch { return; }
    const rows = new Map($$('.units li').map(li => [li.dataset.unit, li]));
    const list = $('.units');
    [...data.squadrons].sort((a, b) => (a.state === 'invite') - (b.state === 'invite') || b.points - a.points).forEach((s, i) => {
      const li = rows.get(s.name);
      if (!li) return;
      let tag = li.querySelector('.count');
      if (!tag) { tag = document.createElement('span'); tag.className = 'count'; li.appendChild(tag); }
      tag.textContent = s.state === 'invite' ? '' : s.state === 'full' ? 'Full' : s.members + ' / ' + s.max;
      li.style.order = i;
    });
    list.classList.toggle('ranked', data.squadrons.length > 0);
    const wave = $('#wave');
    wave.hidden = false;
    wave.classList.toggle('open', data.recruiting.open);
    wave.textContent = data.recruiting.open ? (data.recruiting.name || 'A wave') + ' is open now' : 'Applications are closed right now';
  }

  let running = false;
  async function loop() {
    if (running) return;
    running = true;
    while (!document.hidden) {
      if (!(await poll()) && !servers.length) break;
      await new Promise(r => setTimeout(r, POLL));
    }
    running = false;
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) loop(); });
  new ResizeObserver(size).observe(canvas);
  size();
  requestAnimationFrame(draw);
  loop();
  status();
  setInterval(status, 60000);
})();
