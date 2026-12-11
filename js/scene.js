/* ฉากจำลองรถยนต์อัตโนมัติ: เซนเซอร์อ่านสถานการณ์ (ข้อมูลเข้า) แล้วรถทำตามคำสั่ง (ข้อมูลออก)
   ยังตอบไม่ถูก → ภาพหยุดพร้อมคำถาม · ตอบถูก → รถทำตามข้อมูลออกให้ดู */
{
  const T = window.WS.topics;
  const svg = document.getElementById('road');
  const scene = document.getElementById('scene');
  const sim = document.getElementById('sim');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const $ = id => document.getElementById(id);
  let seed = 11;
  const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const f = n => n.toFixed(1);

  /* ---------- background tiles (1200 wide, drawn twice for a seamless loop) ---------- */
  let far = '', mid = '', win = '', trees = '', stars = '';
  for (let x = -10; x < 1200;) { const w = 40 + rnd() * 70, h = 60 + rnd() * 95; far += `<rect x="${f(x)}" y="${f(248 - h)}" width="${f(w)}" height="${f(h + 2)}"/>`; x += w + 4 + rnd() * 10; }
  for (let x = 0; x < 1140;) {
    const w = 60 + rnd() * 80, h = 45 + rnd() * 70, top = 248 - h;
    mid += `<rect x="${f(x)}" y="${f(top)}" width="${f(w)}" height="${f(h + 2)}" rx="3"/>`;
    for (let wy = top + 12; wy < 232; wy += 18) for (let wx = x + 10; wx < x + w - 14; wx += 16) if (rnd() > .4) win += `<rect x="${f(wx)}" y="${f(wy)}" width="7" height="9" rx="1"/>`;
    x += w + 30 + rnd() * 70;
  }
  for (let tx = 40; tx < 1180; tx += 120 + rnd() * 110) { const r = 15 + rnd() * 9; trees += `<rect class="trunk" x="${f(tx - 2)}" y="${f(236 - r)}" width="4" height="${f(r + 12)}"/><circle cx="${f(tx)}" cy="${f(236 - r)}" r="${f(r)}"/><circle cx="${f(tx + r * .55)}" cy="${f(242 - r * .6)}" r="${f(r * .7)}"/>`; }
  for (let i = 0; i < 46; i++) stars += `<circle cx="${f(rnd() * 1200)}" cy="${f(8 + rnd() * 150)}" r="${f(.7 + rnd() * 1.3)}"/>`;
  let dashes = '';
  for (let x = 0; x < 1300; x += 80) dashes += `<rect x="${x}" y="303" width="44" height="5" rx="2"/>`;

  /* ---------- cars ---------- */
  const BODY = 'M10,82 C4,80 4,62 12,56 L58,48 C78,26 98,16 126,16 L160,16 C178,16 192,26 206,44 L226,50 C238,53 240,62 239,72 L238,80 C238,84 234,86 230,86 L14,86 C11,86 10,84 10,82 Z';
  const WIN = ['M70,48 C86,30 100,24 124,23 L124,48 Z', 'M132,23 L158,23 C172,23 184,32 196,46 L196,48 L132,48 Z'];
  const wheel = cx => `<g transform="translate(${cx} 84)"><circle r="19" class="tire"/><circle r="9" class="rim"/><g class="spokes"><path d="M0,-8V8M-8,0H8"/></g></g>`;
  const car = (id, kind, ego) => `
    <clipPath id="cl-${id}"><path d="${BODY}"/></clipPath>
    <ellipse cx="124" cy="104" rx="118" ry="6" class="shadow"/>
    ${ego ? '<polygon class="hlbeam" points="238,58 640,28 640,124"/>' : ''}
    <path d="${BODY}" class="body ${kind}"/>
    <g clip-path="url(#cl-${id})"><rect x="0" y="64" width="250" height="30" class="shade ${kind}"/>${ego ? '<rect x="0" y="57" width="250" height="5" class="stripe"/>' : ''}</g>
    ${WIN.map(d => `<path d="${d}" class="glass"/>`).join('')}
    ${ego ? `<g id="film">${WIN.map(d => `<path d="${d}"/>`).join('')}</g>` : ''}
    <path d="M58,48 C78,26 98,17 126,17 L160,17 C178,17 192,27 206,45" class="edge"/>
    <path d="M128,50 V82" class="seam"/>
    <rect x="229" y="57" width="10" height="7" rx="2" class="hl"/><rect x="6" y="58" width="7" height="8" rx="2" class="tl"/>
    ${wheel(62)}${wheel(186)}
    ${ego ? '<rect x="104" y="7" width="30" height="10" rx="4" class="lidar"/><rect x="112" y="1" width="14" height="8" rx="3" class="lidar"/><circle cx="119" cy="5" r="9" class="pulse"/><circle cx="119" cy="5" r="9" class="pulse p2"/>' : ''}`;

  const person = (x, fy, shirt, pants, flip) => `
    <g transform="translate(${x} ${fy})${flip ? ' scale(-1 1)' : ''}">
      <ellipse cx="0" cy="2" rx="16" ry="3.5" class="shadow"/>
      <path d="M-7,-40 L-9,0 M5,-40 L9,-2" class="leg" style="stroke:${pants}"/>
      <path d="M-12,-76 Q0,-82 12,-76 L10,-40 L-10,-40 Z" style="fill:${shirt}"/>
      <path d="M-11,-72 L-17,-48 M11,-72 L19,-52" class="arm" style="stroke:${shirt}"/>
      <circle cx="0" cy="-88" r="10" class="skin"/>
      <path d="M-10,-90 Q-9,-100 0,-100 Q10,-100 10,-91 Q4,-95 -10,-90 Z" class="hair"/>
    </g>`;

  let zebra = '';
  for (let y = 266; y < 350; y += 14) zebra += `<rect x="780" y="${y}" width="120" height="7"/>`;

  svg.innerHTML = `
    <defs>
      <linearGradient id="skyG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--sky1)"/><stop offset="1" style="stop-color:var(--sky2)"/></linearGradient>
      <radialGradient id="glareG"><stop offset="0" stop-color="#fffbe6" stop-opacity=".95"/><stop offset=".35" stop-color="#fff3c4" stop-opacity=".55"/><stop offset="1" stop-color="#fff3c4" stop-opacity="0"/></radialGradient>
      <g id="farT">${far}</g><g id="midT">${mid}<g class="win">${win}</g></g>
    </defs>
    <rect width="1200" height="360" fill="url(#skyG)"/>
    <g class="stars">${stars}</g>
    <circle cx="860" cy="96" r="30" class="moon"/>
    <g id="sunG" class="prop pop" data-k="sun"><g class="rays"><path d="M860,40v-18M860,170v18M796,96h-18M924,96h18M815,51l-12-12M905,141l12,12M815,141l-12,12M905,51l12-12"/></g><circle cx="860" cy="96" r="32" class="sunc"/></g>
    <g id="far"><use href="#farT"/><use href="#farT" x="1200"/></g>
    <g id="mid"><use href="#midT"/><use href="#midT" x="1200"/><g class="trees">${trees}</g><g class="trees" transform="translate(1200 0)">${trees}</g></g>
    <rect x="0" y="246" width="1200" height="12" class="curb"/>
    <rect x="0" y="257" width="1200" height="103" class="asph"/>
    <rect x="0" y="262" width="1200" height="3" class="mark"/>
    <rect x="0" y="351" width="1200" height="3" class="mark"/>
    <g id="dashes" class="mark">${dashes}</g>

    <g class="prop" data-k="walk"><g class="mark">${zebra}</g>
      ${person(806, 298, '#2a9d8f', '#264653')}${person(846, 322, '#e76f51', '#3d405b', true)}${person(880, 346, '#f4c430', '#2b2d42')}</g>
    <g class="prop" data-k="light">
      <rect x="820" y="264" width="9" height="88" class="mark"/>
      <rect x="897" y="118" width="6" height="134" class="post"/>
      <rect x="882" y="112" width="36" height="88" rx="8" class="tlhead"/>
      <circle cx="900" cy="133" r="10.5" class="lamp red"/><circle cx="900" cy="156" r="10.5" class="lamp"/><circle cx="900" cy="179" r="10.5" class="lamp"/>
    </g>
    <g class="prop" data-k="curve">
      <rect x="877" y="150" width="6" height="102" class="post"/>
      <polygon points="880,112 918,150 880,188 842,150" class="sign"/>
      <path d="M870,172 C870,152 892,154 892,134" class="sign-ar"/><path d="M884,138 L892,128 L900,138" class="sign-ar"/>
      <g class="chev"><rect x="960" y="176" width="34" height="40" rx="3"/><path d="M970,186 L984,196 L970,206"/></g>
      <g class="chev"><rect x="1012" y="170" width="34" height="40" rx="3"/><path d="M1022,180 L1036,190 L1022,200"/></g>
    </g>
    <g class="prop" data-k="gap"><g transform="translate(740 237)">${car('lead', 'lead', false)}</g></g>

    <polygon class="beam" data-k="gap" data-ph="arrived ask" points="449,242 742,262 742,322"/>
    <polygon class="beam" data-k="walk" data-ph="arrived ask" points="449,242 790,206 790,350"/>
    <polygon class="beam" data-k="light" data-ph="arrived ask" points="449,242 884,112 884,200"/>
    <polygon class="beam" data-k="curve" data-ph="arrived ask" points="449,242 846,118 846,184"/>
    <polygon class="beam" data-k="sun" data-ph="arrived ask" points="449,242 840,72 878,124"/>
    <g class="dim" data-k="gap" data-ph="arrived ask act"><path d="M570,214 V200 M570,207 H748 M748,214 V200"/><text x="659" y="196">3 ม.</text></g>
    <g class="dim" data-k="walk" data-ph="arrived ask"><path d="M570,206 V192 M570,199 H780 M780,206 V192"/><text x="675" y="188">10 ม.</text></g>
    <g class="dim" data-k="walk" data-ph="act"><path d="M570,206 V192 M570,199 H660 M660,206 V192"/><text x="615" y="188">5 ม.</text></g>

    <g id="ego" transform="translate(330 237)"><g id="egoIn">${car('ego', 'ego', true)}</g></g>

    <g class="prop pop" data-k="voice">
      <g class="waves"><path d="M402,214 Q394,200 402,186"/><path d="M390,220 Q378,200 390,180"/></g>
      <path d="M414,168 h108 a14,14 0 0 1 14,14 v22 a14,14 0 0 1 -14,14 h-52 l-14,22 l-4,-22 h-38 a14,14 0 0 1 -14,-14 v-22 a14,14 0 0 1 14,-14 z" class="bubble"/>
      <text x="468" y="202" class="bubble-t">หยุด!</text>
    </g>
    <circle cx="860" cy="96" r="300" fill="url(#glareG)" class="glare"/>`;

  /* ---------- scenarios ---------- */
  const P = {
    gap: { dx: 0, v: 30 }, walk: { dx: -120, v: 0 }, light: { dx: -190, v: 0 },
    curve: { dx: -720, v: 40, tilt: true }, sun: { dx: 0, v: 60, film: true }, voice: { dx: 0, v: 0 }
  };
  const props = [...svg.querySelectorAll('.prop')];
  const marks = [...svg.querySelectorAll('[data-ph]')];
  const film = $('film'), glare = svg.querySelector('.glare');
  const dashG = $('dashes'), midG = $('mid'), farG = $('far');
  const spokes = [...svg.querySelectorAll('.spokes')];
  const spd = $('spd');

  $('tps').innerHTML = T.map((t, i) => `<button type="button" class="tp" data-play="${i}" aria-label="${t.name}" title="${t.name}"><svg><use href="#${t.icon}"/></svg></button>`).join('');

  let cur = 0, timer = 0, raf = 0, on = false, wasSolved = null;
  let auto = !reduce.matches, held = false, chosen = false, follow = false; // follow: stay on the question being worked on and replay it; held: the dialog shows one situation; chosen: picked by the student, so it stays longer
  let v = 60, target = 60, paused = false, off = 0, last = performance.now();
  const solvedAt = i => !!(window.App && window.App.solved(i));

  function setPhase(p) {
    scene.dataset.phase = p; sim.dataset.phase = p;
    const k = T[cur].key;
    for (const m of marks) m.classList.toggle('show', m.dataset.k === k && m.dataset.ph.split(' ').includes(p));
  }
  function hud(i, acted) {
    const t = T[i], ok = solvedAt(i);
    $('hIco').setAttribute('href', '#' + t.icon);
    $('hTopic').textContent = t.name; $('hCap').textContent = t.name;
    $('hSensor').textContent = t.sensor;
    $('hIn').textContent = ok ? t.input : 'ข้อมูลเข้าคืออะไร?';
    $('hOut').textContent = acted ? t.output : (ok ? 'กำลังประมวลผล…' : 'ข้อมูลออกคืออะไร?');
    $('hIn').classList.toggle('q', !ok);
    $('hOut').classList.toggle('q', !acted);
    document.querySelectorAll('.tp').forEach((b, j) => { b.classList.toggle('on', j === i); b.classList.toggle('done', solvedAt(j)); });
  }

  function play(i) {
    clearTimeout(timer);
    cur = i; wasSolved = solvedAt(i);
    const k = T[i].key;
    target = 60; v = Math.max(v, 45); paused = false;
    scene.classList.remove('tilt'); film.style.opacity = '0'; glare.style.opacity = '0';
    for (const g of props) {
      const on = g.dataset.k === k, pop = g.classList.contains('pop');
      g.style.transition = 'none';
      g.style.opacity = on ? '1' : '0';
      g.style.transform = on ? (pop ? 'scale(.4)' : 'translateX(760px)') : (pop ? 'scale(.4)' : 'translateX(760px)');
    }
    setPhase('enter'); hud(i, false);
    if (window.App) window.App.onScene(i);
    svg.getBoundingClientRect();
    requestAnimationFrame(() => {
      const g = props.find(p => p.dataset.k === k);
      g.style.transition = ''; g.style.transform = 'none';
      if (k === 'sun') glare.style.opacity = '.75';
    });
    timer = setTimeout(arrive, reduce.matches ? 30 : 1700);
  }
  function arrive() {
    setPhase('arrived');
    timer = setTimeout(() => (solvedAt(cur) ? act() : ask()), reduce.matches ? 30 : 800);
  }
  function ask() {
    paused = true; setPhase('ask'); hud(cur, false);
    next(3400);
  }
  function act() {
    const k = T[cur].key, p = P[k], g = props.find(q => q.dataset.k === k);
    paused = false; setPhase('act'); hud(cur, true);
    target = p.v;
    if (p.dx) g.style.transform = `translateX(${p.dx}px)`;
    if (p.tilt) scene.classList.add('tilt');
    if (p.film) { film.style.opacity = '.62'; glare.style.opacity = '.5'; }
    next(4600);
  }
  function next(ms) {
    clearTimeout(timer);
    if (auto && !held) timer = setTimeout(() => play(follow ? cur : (cur + 1) % T.length), follow ? Math.max(ms, 5000) : chosen ? 9000 : ms);
    chosen = false;
  }
  const settled = () => scene.dataset.phase === 'ask' || scene.dataset.phase === 'act';
  $('bAuto').addEventListener('click', () => {
    auto = !auto;
    const b = $('bAuto');
    b.querySelector('use').setAttribute('href', auto ? '#i-pause' : '#i-play');
    b.setAttribute('aria-label', auto ? 'หยุดภาพเคลื่อนไหว' : 'เล่นภาพเคลื่อนไหว');
    scene.classList.toggle('still', !auto);
    if (settled()) next(600);
  });
  function frame(t) {
    const dt = Math.min(.05, (t - last) / 1000); last = t;
    if (!paused) { v += (target - v) * Math.min(1, dt * 1.3); if (Math.abs(target - v) < .4) v = target; }
    const run = paused || reduce.matches || (!auto && !held && settled()) ? 0 : v;
    off += run * dt * 7;
    dashG.setAttribute('transform', `translate(${f(-(off % 80))} 0)`);
    midG.setAttribute('transform', `translate(${f(-(off * .45 % 1200))} 0)`);
    farG.setAttribute('transform', `translate(${f(-(off * .15 % 1200))} 0)`);
    const rot = f(off / 19 * 57.3 % 360);
    for (const s of spokes) s.setAttribute('transform', `rotate(${rot})`);
    spd.textContent = Math.round(v);
    raf = requestAnimationFrame(frame);
  }

  if (!auto) { $('bAuto').querySelector('use').setAttribute('href', '#i-play'); $('bAuto').setAttribute('aria-label', 'เล่นภาพเคลื่อนไหว'); }

  window.Scene = {
    /* user: the student picked this situation */
    play(i = cur, user = false) {
      if (!on) { on = true; last = performance.now(); raf = requestAnimationFrame(frame); }
      chosen = user;
      play(i);
    },
    /* one situation at a time (in the dialog), or back to the loop */
    hold(v) { held = v; if (!v && on && settled()) next(1500); },
    /* in the worksheet: no tour of every situation, only the one asked for */
    follow(v) { follow = v; },
    get on() { return on; },
    stop() { on = false; clearTimeout(timer); cancelAnimationFrame(raf); },
    refresh() { if (on && solvedAt(cur) !== wasSolved) play(cur); }
  };
}
