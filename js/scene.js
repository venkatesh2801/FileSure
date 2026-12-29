// The 3D view: filings as sheets of paper that sort into years, then a column per year.
// `goal()` says how far through the story the reader is; everything here follows it.
import * as T from './vendor/three.module.min.js';
import { num, money } from './story.js';
import { clamp, mix, ease, ramp, stagger, Glide, curve, swap } from './motion.js';

/** `like` is the final figure: it sets how many decimals to show while counting. */
const short = (n, like) => (Math.abs(like) >= 10000 ? `${num(n / 100, 0)} cr` : num(n, Math.abs(like) < 10 && like * 10 % 1 ? 2 : 1));

const GAP = 2.1; // distance between years
const TALL = 6.3; // height of the tallest column
const MOST_PAPERS = 80;

export async function createScene({ stage, data, steps, fields, goal, isPhone, calm, onPaper, onYear }) {
  await Promise.all([document.fonts.load('700 40px Geist'), document.fonts.load('400 40px Geist', '₹a')]).catch(() => {});
  const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(`--${n}`).trim();
  const canvas = document.createElement('canvas');
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', '3D view of the filings and yearly sales. The same facts are in the text.');
  const tags = document.createElement('div');
  tags.className = 'tags';
  tags.setAttribute('aria-hidden', 'true');
  const R = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
  stage.replaceChildren(canvas, tags);
  const stop = new AbortController();
  const on = (el, type, fn) => el.addEventListener(type, fn, { signal: stop.signal });

  const years = data.years;
  const N = years.length;
  const LAST = steps.length - 1;
  const PILE = 1;
  const SORT = 2;
  // The step in which each year's column rises, and the one that shows it as wrongly filed.
  const riseOf = years.map((_, i) => steps.findIndex((s) => s.kind === 'years' && i >= s.years[0] && i <= s.years[1]));
  const wrongOf = years.map((_, i) => steps.findIndex((s) => s.wrong === i));
  const width = N * GAP;
  const X = (i) => (i - (N - 1) / 2) * GAP;

  // One scale for sales, loans and share money. Profit gets its own, a round number of times taller.
  const side = years.flatMap((y, i) => y.events
    .filter((f) => f.form === 'Loan registered' || f.form === 'Share allotment')
    .map((f) => (f.form === 'Share allotment'
      ? { i, v: f.raised_inr / 1e5, color: 'shares', text: `Shares ${money(f.raised_inr / 1e5)}` }
      : { i, v: f.amount_inr / 1e5, color: 'loan', text: `Loan ${money(f.amount_inr / 1e5)}` })));
  const known = years.filter((y) => y.accounts);
  const unit = TALL / Math.max(1e-6, ...known.map((y) => y.accounts.revenue), ...side.map((s) => s.v));
  const room = TALL / (unit * Math.max(1e-6, ...known.map((y) => Math.abs(y.accounts.profit))));
  const power = 10 ** Math.floor(Math.log10(Math.max(1, Math.min(room, 1e6))));
  const taller = Math.max(1, [5, 2, 1].map((n) => n * power).find((n) => n <= room) ?? 1);
  const H = (v) => v * unit;

  /* Light and floor */
  R.shadowMap.enabled = true;
  R.shadowMap.type = T.PCFSoftShadowMap;
  const scene = new T.Scene();
  const cam = new T.PerspectiveCamera(24, 1, 0.1, 600);
  scene.add(new T.HemisphereLight(0xffffff, 0xdfe5f2, 2.3));
  const sun = new T.DirectionalLight(0xffffff, 2.2);
  sun.position.set(-9, 16, 12);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.radius = 6;
  sun.shadow.bias = -0.0006;
  Object.assign(sun.shadow.camera, { left: -width / 2 - 6, right: width / 2 + 6, top: 14, bottom: -12, near: -width / 2, far: 60 + width / 2 });
  scene.add(sun);
  const floor = new T.Mesh(new T.PlaneGeometry(width * 3 + 60, 60), new T.ShadowMaterial({ opacity: 0.13 }));
  floor.position.y = -0.004;
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  /* Columns */
  const material = (n) => new T.MeshStandardMaterial({ color: new T.Color(css(n)), roughness: 0.55 });
  const box = new T.BoxGeometry(1, 1, 1);
  box.translate(0, 0.5, 0);
  const block = (m, x, z, w = 1.15) => {
    const b = new T.Mesh(box, m);
    b.position.set(x, 0, z);
    b.scale.set(w, 0.001, w);
    b.castShadow = b.receiveShadow = true;
    scene.add(b);
    return b;
  };
  const label = (text, cls) => {
    const s = document.createElement('span');
    s.className = cls;
    s.textContent = text;
    tags.append(s);
    return s;
  };
  const columns = years.map((y, i) => {
    const c = { y, i, name: label(y.label, 'yr'), value: label('', 'v') };
    if (y.accounts) {
      c.body = block(material('main'), X(i), 0);
      c.cap = block(material(y.accounts.profit < 0 ? 'loss' : 'gain'), X(i), 0);
      c.hits = [c.body, c.cap];
    } else {
      // An outline on the floor: no height, because we don't know one.
      const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]].map(([a, b]) => new T.Vector3(X(i) + a * 0.6, 0.02, b * 0.6));
      c.gap = new T.Line(new T.BufferGeometry().setFromPoints(corners), new T.LineDashedMaterial({ color: new T.Color(css('soft')), dashSize: 0.13, gapSize: 0.09, transparent: true }));
      c.gap.computeLineDistances();
      scene.add(c.gap);
      const pad = block(new T.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }), X(i), 0);
      pad.castShadow = pad.receiveShadow = false;
      pad.scale.y = 0.3;
      c.hits = [pad];
    }
    c.hits.forEach((m) => { m.userData.year = i; });
    return c;
  });
  const nth = {};
  side.forEach((s) => {
    const k = (nth[s.i] = (nth[s.i] ?? -1) + 1);
    s.block = block(material(s.color), X(s.i) + 0.98, 0.2 - k * 0.6, 0.55);
    s.name = label(s.text, 'side');
  });

  /* Papers */
  const seen = new Set();
  const rows = {};
  const yearAt = new Map(years.map((y, i) => [y.label, i]));
  const byOriginal = new Map(data.filings.map((f) => [f.original, f]));
  const twins = new Map(data.duplicates.map((d) => [d.original, data.filings.find((f) => f.id === d.id)]));
  const papers = data.source.filter((o) => byOriginal.has(o) || twins.has(o)).slice(0, MOST_PAPERS).map((original) => {
    const f = byOriginal.get(original) ?? twins.get(original);
    const twin = seen.has(f.id);
    seen.add(f.id);
    const y = yearAt.get(f.year);
    rows[y] ??= [];
    if (!rows[y].includes(f.id)) rows[y].push(f.id);
    return { original, f, twin, y, row: rows[y].indexOf(f.id) };
  });
  const big = papers.length <= 40 ? 1 : 0.6;

  function face(p) {
    const c = document.createElement('canvas');
    c.width = 420 * big;
    c.height = 560 * big;
    const g = c.getContext('2d');
    g.scale(big, big);
    const write = (text, x, y, max, right) => {
      let t = text;
      if (g.measureText(t).width > max) {
        t = t.slice(0, 60);
        while (t && g.measureText(`${t}…`).width > max) t = t.slice(0, -1);
        t += '…';
      }
      g.textAlign = right ? 'right' : 'left';
      g.fillText(t, x, y);
    };
    g.fillStyle = '#fff';
    g.fillRect(0, 0, 420, 560);
    g.strokeStyle = '#d8cfe0';
    g.lineWidth = 6;
    g.strokeRect(0, 0, 420, 560);
    g.fillStyle = css(p.f.dateDoubtful ? 'loan' : 'main');
    g.fillRect(0, 0, 420, 14);
    g.fillStyle = css('ink');
    g.font = '700 42px Geist, sans-serif';
    write(p.f.form, 30, 78, 360);
    let y = 126;
    for (const [name, value] of fields(p.original)) {
      if (y > 530) break;
      g.fillStyle = css('soft');
      g.font = '400 23px Geist, sans-serif';
      write(name, 30, y, 130);
      g.fillStyle = css('ink');
      g.font = '600 27px Geist, sans-serif';
      for (const part of value.split(', ').slice(0, 4)) { write(part, 390, y, 225, true); y += 34; }
      g.fillStyle = '#e4e8f0';
      g.fillRect(30, y - 18, 360, 2);
      y += 18;
    }
    const t = new T.CanvasTexture(c);
    t.colorSpace = T.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  }

  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5;
  const turn = (x, y, z) => new T.Quaternion().setFromEuler(new T.Euler(x, y, z));
  const across = Math.max(1, Math.round(Math.sqrt(papers.length * 1.3)));
  const down = Math.ceil(papers.length / across);
  const sheet = new T.BoxGeometry(1.2, 1.6, 0.02);
  papers.forEach((p, n) => {
    const front = new T.MeshStandardMaterial({ map: face(p), roughness: 0.8 });
    const edge = new T.MeshStandardMaterial({ color: 0xf1f3f8 });
    p.mesh = new T.Mesh(sheet, [edge, edge, edge, edge, front, edge]);
    p.mesh.castShadow = true;
    p.mesh.userData.paper = p;
    scene.add(p.mesh);
    const c = n % across;
    const r = Math.floor(n / across);
    p.loose = new T.Vector3((c - (across - 1) / 2) * 2.05 + (down > 1 ? (r % 2 ? 0.5 : -0.3) : 0) + random() * 0.6, 0.9 + (down - 1 - r) * 1.75 + random() * 0.5, random() * 3.4);
    p.looseTurn = turn(random() * 0.6, random() * 0.9, random() * 0.6);
    p.sorted = new T.Vector3(X(p.y), p.f.dateDoubtful ? 0.75 : 0.34, 2.15 + p.row * 1.72);
    p.home = new T.Vector3(X(p.y), 0.5, 0);
    p.sortedTurn = p.f.dateDoubtful ? turn(-0.95, 0, 0.16) : turn(-Math.PI / 2 + 0.42, 0, 0);
  });
  const deepest = Math.max(1, ...Object.values(rows).map((r) => r.length));

  /* Papers held up as evidence, above the year they belong to */
  const flat = turn(0, 0, 0);
  const evidence = steps.flatMap((s, step) => s.papers.map((e) => {
    const p = papers.find((q) => q.f.id === e.id && !q.twin);
    const a = years[e.year]?.accounts;
    const top = a ? H(s.wrong === e.year ? a.asFiled.revenue : a.revenue) : 0;
    return p && { p, step, at: new T.Vector3(X(Math.min(e.year, N - 1)) + (e.year > N - 1 ? 2 : 0), Math.max(top + 1.75, 1.75), 0.3), size: 1.3 };
  })).filter(Boolean);
  const heldFor = new Map(evidence.map((e) => [e.p, e]));

  /* Where the camera looks at each step: x, y, z, width, height, turn, tilt */
  const cloudHigh = 0.9 + (down - 1) * 0.875;
  const front = (a, b, high) => {
    const h = Math.max(3, high) * 1.2 + 1.1;
    return [(X(a) + X(b)) / 2 + 0.1, h / 2 - 0.95, 0, (b - a) * GAP + (b - a > 6 ? 3 : 3.8), h, 0, 0.09];
  };
  const tallest = (a, b) => Math.max(0, ...years.slice(a, b + 1).map((y) => (y.accounts ? H(y.accounts.revenue) : 0)));
  const shots = steps.map((s, i) => {
    if (s.kind === 'pile') return [0, Math.max(1.2, cloudHigh - 0.1), 0, across * 2.05 + 1.3, down * 1.75 + 1.4, 0, 0.02];
    if (s.kind === 'sort') return [0, 0, 1.3 + deepest * 0.6, width + 0.5, 3 + deepest * 1.7, 0, 1.05];
    const held = Math.max(0, ...evidence.filter((e) => e.step === i).map((e) => e.at.y + 1));
    return front(...s.focus, Math.max(tallest(...s.focus), held));
  });

  const story = new Glide(0, 0.42);
  const turning = { yaw: new Glide(0, 0.3), pitch: new Glide(0, 0.3) };
  let opened = calm ? 1 : 0, switched = 0, metric = 0, yaw = 0, pitch = 0, drag = null, dirty = true, visible = true, vw = 1, vh = 1;
  const v3 = new T.Vector3();
  const place = (el, x, y, z, opacity, dy = 0, edge = 0) => {
    if (opacity < 0.02) { el.style.opacity = 0; return; }
    v3.set(x, y, z).project(cam);
    el.style.opacity = opacity;
    el.style.transform = `translate(${clamp(((v3.x + 1) / 2) * vw, edge, vw - edge)}px,${((1 - v3.y) / 2) * vh + dy}px) translate(-50%,-50%)`;
  };
  const resize = () => {
    vw = stage.clientWidth || 1;
    vh = stage.clientHeight || 1;
    R.setPixelRatio(Math.min(devicePixelRatio, 2));
    R.setSize(vw, vh, false);
    cam.aspect = vw / vh;
    const tight = N <= 12 && (vw * (isPhone() ? 1 : 0.58)) / N < 64;
    columns.forEach((c) => { c.name.textContent = tight ? c.y.label.slice(2) : c.y.label; });
    cam.setViewOffset(vw, vh, isPhone() ? 0 : -vw * 0.2, 0, vw, vh);
    dirty = true;
  };
  const watchSize = new ResizeObserver(resize);
  watchSize.observe(stage);
  const watchView = new IntersectionObserver((e) => { visible = e.at(-1).isIntersecting; dirty = true; });
  watchView.observe(stage);

  function moveCamera(at) {
    const [x, y, z, w, h, turned, tilt] = curve(shots, at);
    const tan = Math.tan((cam.fov * Math.PI) / 360);
    const phone = isPhone();
    const far = Math.max(h / (2 * tan * (phone ? 0.94 : 0.9)), w / (2 * tan * cam.aspect * (phone ? 1 : 0.58)));
    const a = turned + turning.yaw.value;
    const b = clamp(tilt + turning.pitch.value, 0.02, 1.4);
    cam.position.set(x + Math.sin(a) * Math.cos(b) * far, y + Math.sin(b) * far, z + Math.cos(a) * Math.cos(b) * far);
    cam.lookAt(x, y, z);
    cam.updateMatrixWorld();
  }

  const goingUp = new T.Vector3();
  function movePapers(at, now) {
    const count = papers.length;
    papers.forEach((p, n) => {
      const m = p.mesh;
      const out = stagger(clamp((at - 0.1) / 0.85), n, count, 0.6); // column to pile
      const sort = stagger(clamp((at - PILE - 0.12) / 0.82), p.y * 3 + p.row, N * 3, 0.7); // pile to year
      const back = stagger(clamp((at - SORT - 0.1) / 0.6), n, count, 0.4); // year to column
      const [o, s, b] = [ease(out), ease(sort), ease(back)];
      let size = mix(0.05, 1, ease(out * 1.6)) * (1 - ease(b * 1.05));
      if (s <= 0) {
        m.position.lerpVectors(p.home, p.loose, o);
        m.position.z += Math.sin(o * Math.PI) * 2.2;
        m.quaternion.slerpQuaternions(flat, p.looseTurn, o);
      } else {
        m.position.lerpVectors(p.loose, p.sorted, s);
        m.position.y += Math.sin(s * Math.PI) * 1.5;
        m.position.z += Math.sin(s * Math.PI) * 0.8;
        m.quaternion.slerpQuaternions(p.looseTurn, p.sortedTurn, s);
      }
      if (b > 0) {
        m.position.lerpVectors(p.sorted, p.home, b);
        m.position.y += Math.sin(b * Math.PI) * 0.8;
      }
      const drift = o * (1 - s);
      if (!calm && drift > 0) {
        m.position.y += Math.sin(now / 1500 + n) * 0.1 * drift;
        m.position.x += Math.cos(now / 2100 + n * 1.7) * 0.06 * drift;
        m.rotateY(Math.sin(now / 2000 + n * 2) * 0.08 * drift);
      }
      const e = heldFor.get(p);
      const held = e ? ramp(e.step - 0.55, e.step - 0.08, at) * (1 - ramp(e.step + 0.2, e.step + 0.65, at)) : 0;
      if (held > 0) {
        goingUp.copy(p.home);
        m.position.lerpVectors(goingUp, e.at, held);
        m.position.z += Math.sin(held * Math.PI) * 1.2;
        m.quaternion.copy(flat);
        if (!calm) m.rotateY(Math.sin(now / 1800) * 0.06 + (1 - held) * 0.9);
        size = held * e.size;
      }
      m.scale.setScalar(Math.max(0.001, size));
      m.visible = size > 0.03 && !(p.twin && s >= 1);
    });
  }

  function draw(at, now) {
    moveCamera(at);
    movePapers(at, now);
    const i = Math.min(Math.floor(at), LAST);
    const [A, B, f] = [steps[i].focus, steps[Math.min(i + 1, LAST)].focus, at - i];
    const wide = mix(A[1] - A[0], B[1] - B[0], f) + 1;
    const every = Math.ceil((wide * (wide > 12 ? 66 : 38)) / (vw * (isPhone() ? 1 : 0.58)));
    const opening = 1 - ramp(0.12, 0.62, at);
    const papersOut = ramp(0.35, 0.8, at) * (1 - ramp(SORT + 0.3, SORT + 0.7, at));
    const sorted = ramp(PILE + 0.5, PILE + 0.95, at);

    columns.forEach((c) => {
      const x = X(c.i);
      const a = c.y.accounts;
      const inside = mix(c.i >= A[0] && c.i <= A[1] ? 1 : 0, c.i >= B[0] && c.i <= B[1] ? 1 : 0, ease(f));
      const step = steps[riseOf[c.i]];
      const [first, final] = step.years;
      const rising = ease(stagger(clamp((at - riseOf[c.i] + 0.6) / 0.56), c.i - first, final - first + 1, 0.8));
      // Years outside the chapter sink out of the way, then come back for the whole picture.
      const grown = Math.max(ease(stagger(opened, c.i, N, 0.9)) * opening, rising) * inside;
      const shown = (N - 1 - c.i) % every === 0 ? 1 : 0;
      const nameIn = Math.max(grown, sorted * inside) * (1 - papersOut * (1 - sorted)) * shown;
      if (!a) {
        c.gap.material.opacity = Math.max(grown, sorted * (at < SORT + 0.5 ? 1 : inside));
        c.value.textContent = wide < 5.5 ? 'No accounts' : '?';
        place(c.name, x, 0, 0.7, nameIn, 14);
        place(c.value, x, 0.1, 0, grown * shown, -12);
        return;
      }
      const view = switched > 0 ? swap(switched, c.i, N) : { sales: 1, profit: 0 };
      const w = wrongOf[c.i];
      const fixed = w < 0 || at < w - 0.9 ? 1 : ramp(w + 0.25, w + 0.9, at);
      const revenue = mix(a.asFiled?.revenue ?? a.revenue, a.revenue, fixed);
      const earned = mix(a.asFiled?.profit ?? a.profit, a.profit, fixed);
      const loss = a.profit < 0;
      const own = H(Math.abs(a.profit)) * taller;
      const sales = H(revenue) * grown * view.sales;
      const part = H(Math.abs(earned)) * grown * view.sales;
      // Sales: the cap is the part kept, or the overspend on top. Profit: the cap stands alone,
      // rising from the floor, or hanging below it for a loss.
      const base = loss ? sales : Math.max(0, sales - part);
      const alone = view.profit > 0;
      const high = alone ? own * view.profit : part;
      c.body.scale.y = Math.max(0.001, base);
      c.body.visible = base > 0.004;
      c.cap.position.y = alone ? (loss ? -high : 0) : base;
      c.cap.scale.y = Math.max(0.001, high);
      c.cap.visible = high > 0.004;
      c.hits.forEach((m) => m.material.emissive.set(c.hover ? 0x1c1c1c : 0));
      c.value.textContent = alone ? `${loss ? '−' : ''}${short(a.profit * view.profit, a.profit)}` : short(revenue * grown * view.sales, fixed < 0.02 ? a.asFiled?.revenue : a.revenue);
      const top = alone ? (loss ? 0 : high) : base + part;
      const solid = Math.max(ramp(0, 0.35, alone ? view.profit : view.sales), 0) * ramp(0.02, 0.4, grown);
      place(c.value, x, top, 0, solid * shown, -18, 28);
      place(c.name, x, alone && loss ? -high : 0, 0.7, nameIn, 14);
    });

    side.forEach((s) => {
      const inside = mix(s.i >= A[0] && s.i <= A[1] ? 1 : 0, s.i >= B[0] && s.i <= B[1] ? 1 : 0, ease(f));
      const k = riseOf[s.i];
      const grown = ramp(k - 0.35, k, at) * (1 - ramp(LAST - 0.75, LAST - 0.25, at)) * inside;
      s.block.scale.y = Math.max(0.001, H(s.v) * grown);
      s.block.visible = H(s.v) * grown > 0.01;
      place(s.name, s.block.position.x, H(s.v) * grown, s.block.position.z, grown * (1 - ramp(0.25, 0.6, Math.abs(at - k))), -16, 66);
    });
    R.render(scene, cam);
  }

  let last = 0;
  R.setAnimationLoop((now) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!visible) return;
    const g = goal();
    let moving = dirty || Boolean(drag);
    if (calm) { moving ||= story.value !== g || switched !== metric; story.jump(g); switched = metric; } else {
      moving = story.step(g, dt) || moving;
      if (opened < 1) { opened = Math.min(1, opened + dt / 1.7); moving = true; }
      if (switched !== metric) { switched = clamp(switched + (Math.sign(metric - switched) * dt) / 1.5); moving = true; }
    }
    if (!drag && g < LAST) yaw = pitch = 0;
    moving = turning.yaw.step(yaw, dt) || moving;
    moving = turning.pitch.step(pitch, dt) || moving;
    // Loose or held-up papers drift gently, so keep drawing while any are in view.
    const at = story.value;
    const drifting = !calm && ((at > 0.05 && at < SORT) || evidence.some((e) => Math.abs(at - e.step) < 0.65));
    if (moving || drifting) { dirty = false; draw(at, now); }
  });

  /* Pointing, tapping and dragging */
  const ray = new T.Raycaster();
  const under = (e) => {
    const r = canvas.getBoundingClientRect();
    ray.setFromCamera(new T.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), cam);
    const things = [...papers.map((p) => p.mesh), ...columns.flatMap((c) => c.hits)].filter((m) => m.visible);
    return ray.intersectObjects(things, false)[0]?.object.userData;
  };
  on(canvas, 'pointerdown', (e) => {
    drag = { x: e.clientX, y: e.clientY, yaw, pitch, far: 0 };
    if (e.pointerType === 'mouse') canvas.setPointerCapture(e.pointerId);
  });
  on(canvas, 'pointermove', (e) => {
    if (drag) {
      const [dx, dy] = [e.clientX - drag.x, e.clientY - drag.y];
      drag.far = Math.max(drag.far, Math.hypot(dx, dy));
      if (drag.far > 5) {
        yaw = clamp(drag.yaw - dx * 0.005, -1.3, 1.3);
        if (e.pointerType === 'mouse') pitch = clamp(drag.pitch + dy * 0.004, -0.5, 0.9);
      }
      return;
    }
    const u = under(e);
    canvas.classList.toggle('over', Boolean(u));
    columns.forEach((c) => { const h = u?.year === c.i; if (Boolean(c.hover) !== h && c.body) { c.hover = h; dirty = true; } });
  });
  on(canvas, 'pointerup', (e) => {
    const d = drag;
    drag = null;
    if (!d || d.far > 5) return;
    const u = under(e);
    if (u?.paper) onPaper(u.paper.original);
    else if (u?.year !== undefined) onYear(u.year);
  });
  on(canvas, 'pointercancel', () => { drag = null; });

  return {
    taller,
    set(next) { if (next.metric !== undefined) metric = next.metric; dirty = true; },
    destroy() {
      R.setAnimationLoop(null);
      stop.abort();
      watchSize.disconnect();
      watchView.disconnect();
      papers.forEach((p) => p.mesh.material[4].map.dispose());
      R.dispose();
      R.forceContextLoss();
      stage.replaceChildren();
    },
  };
}
