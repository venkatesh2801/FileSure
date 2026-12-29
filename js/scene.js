// The 3D view: filings as sheets of paper that sort into years, then a column per year.
// `goal()` says how far through the story the reader is; the camera follows it.
import * as T from './vendor/three.module.min.js';
import { num, money } from './story.js';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const mix = (a, b, t) => a + (b - a) * t;
/** 0 before a, 1 after b, smooth in between. */
const ramp = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const short = (n) => (Math.abs(n) >= 10000 ? `${num(n / 100, 0)} cr` : Math.abs(n) < 10 && n % 1 ? String(Math.abs(n)) : num(n));

const GAP = 2.1; // distance between years
const TALL = 6.3; // height of the tallest column
const MOST_PAPERS = 80;

export async function createScene({ stage, data, steps, fields, goal, isPhone, calm, onPaper, onYear }) {
  await Promise.all([document.fonts.load('700 40px Anek'), document.fonts.load('400 40px Anek', '₹a')]).catch(() => {});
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
  const stepOf = years.map((_, i) => steps.findLastIndex((s) => s.y === i));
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
  const cam = new T.PerspectiveCamera(32, 1, 0.1, 600);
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
  const main = new T.Color(css('main'));
  const pale = main.clone().lerp(new T.Color('#fff'), 0.62);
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
  const replaced = new Set(years.map((y) => y.accounts?.replaced?.id).filter(Boolean));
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
    g.fillStyle = css(p.f.dateDoubtful ? 'loan' : 'main');
    g.fillRect(0, 0, 420, 14);
    g.fillStyle = css('ink');
    g.font = '700 42px Anek, sans-serif';
    write(p.f.form, 30, 78, 360);
    let y = 126;
    for (const [name, value] of fields(p.original)) {
      if (y > 530) break;
      g.fillStyle = css('soft');
      g.font = '400 23px Anek, sans-serif';
      write(name, 30, y, 130);
      g.fillStyle = css('ink');
      g.font = '600 27px Anek, sans-serif';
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
    const front = new T.MeshStandardMaterial({ map: face(p), roughness: 0.8, transparent: true });
    const edge = new T.MeshStandardMaterial({ color: 0xf1f3f8, transparent: true });
    p.mesh = new T.Mesh(sheet, [edge, edge, edge, edge, front, edge]);
    p.mesh.castShadow = true;
    p.mesh.userData.paper = p;
    scene.add(p.mesh);
    const c = n % across;
    const r = Math.floor(n / across);
    p.loose = new T.Vector3((c - (across - 1) / 2) * 2.05 + (down > 1 ? (r % 2 ? 0.5 : -0.3) : 0) + random() * 0.6, 0.9 + (down - 1 - r) * 1.75 + random() * 0.5, random() * 3.4);
    p.looseTurn = turn(random() * 0.6, random() * 0.9, random() * 0.6);
    p.sorted = new T.Vector3(X(p.y), p.f.dateDoubtful ? 0.75 : 0.34, 2.15 + p.row * 1.72);
    p.sortedTurn = p.f.dateDoubtful ? turn(-0.95, 0, 0.16) : turn(-Math.PI / 2 + 0.42, 0, 0);
  });
  const deepest = Math.max(1, ...Object.values(rows).map((r) => r.length));

  /* Where the camera looks at each step: target, size to fit, angles */
  const cloudHigh = 0.9 + (down - 1) * 0.875;
  const shots = steps.map((s, i) => {
    if (i === 0) return { t: [0, Math.max(1.2, cloudHigh - 0.1), 0], w: across * 2.05 + 1.3, h: down * 1.75 + 1.4, yaw: 0, pitch: 0.02 };
    if (i === 1) return { t: [0, 0, 1.3 + deepest * 0.6], w: width + 0.5, h: 3 + deepest * 1.7, yaw: N > 12 ? 0 : -0.1, pitch: 1 };
    if (i === LAST) return { t: [0, 2.5, 0.4], w: width + 1.6, h: 8.4, yaw: N > 12 ? -0.12 : -0.3, pitch: 0.24 };
    const a = years[s.y].accounts;
    const h = a ? H(a.revenue) : 0.5;
    return { t: [X(s.y) + 0.2, h * 0.42, h < 2 ? 1.9 : 1.2], w: 6.4, h: Math.max(4.4, h * 1.32 + 1.5), yaw: h > 4 ? 0.42 : -0.38, pitch: 0.36 };
  });

  let at = 0, tall = 0, metric = 0, chosen = 0, yaw = 0, pitch = 0, drag = null, dirty = true, visible = true, vw = 1, vh = 1;
  const v3 = new T.Vector3();
  const place = (el, x, y, z, opacity, dy = 0) => {
    if (opacity < 0.02) { el.style.opacity = 0; return; }
    v3.set(x, y, z).project(cam);
    el.style.opacity = opacity;
    el.style.transform = `translate(${((v3.x + 1) / 2) * vw}px,${((1 - v3.y) / 2) * vh + dy}px) translate(-50%,-50%)`;
  };
  const resize = () => {
    vw = stage.clientWidth || 1;
    vh = stage.clientHeight || 1;
    R.setPixelRatio(Math.min(devicePixelRatio, 2));
    R.setSize(vw, vh, false);
    cam.aspect = vw / vh;
    cam.setViewOffset(vw, vh, isPhone() ? 0 : -vw * 0.2, 0, vw, vh);
    dirty = true;
  };
  const watchSize = new ResizeObserver(resize);
  watchSize.observe(stage);
  const watchView = new IntersectionObserver((e) => { visible = e.at(-1).isIntersecting; dirty = true; });
  watchView.observe(stage);

  function moveCamera() {
    const i = Math.min(Math.floor(at), LAST);
    const [A, B, f] = [shots[i], shots[Math.min(i + 1, LAST)], at - i];
    const [x, y, z] = [0, 1, 2].map((k) => mix(A.t[k], B.t[k], f));
    const tan = Math.tan((cam.fov * Math.PI) / 360);
    const phone = isPhone();
    const far = Math.max(mix(A.h, B.h, f) / (2 * tan * (phone ? 0.8 : 0.86)), mix(A.w, B.w, f) / (2 * tan * cam.aspect * (phone ? 1 : 0.58)));
    const a = mix(A.yaw, B.yaw, f) + yaw;
    const b = clamp(mix(A.pitch, B.pitch, f) + pitch, 0.02, 1.4);
    cam.position.set(x + Math.sin(a) * Math.cos(b) * far, y + Math.sin(b) * far, z + Math.cos(a) * Math.cos(b) * far);
    cam.lookAt(x, y, z);
    cam.updateMatrixWorld();
  }

  function draw(now) {
    moveCamera();
    const profit = tall * ramp(LAST - 0.6, LAST, at);
    const wide = at < 1.9 || at > LAST - 0.9;
    const every = wide ? Math.ceil((N * (N > 12 ? 66 : 38)) / (vw * (isPhone() ? 1 : 0.58))) : 1;

    papers.forEach((p, n) => {
      const m = p.mesh;
      const s = ramp(0.05 + (n / papers.length) * 0.4, 0.5 + (n / papers.length) * 0.45, at);
      m.position.lerpVectors(p.loose, p.sorted, s);
      m.position.y += Math.sin(s * Math.PI) * 0.9;
      m.quaternion.slerpQuaternions(p.looseTurn, p.sortedTurn, s);
      if (!calm && s < 1) {
        m.position.y += Math.sin(now / 1400 + n) * 0.09 * (1 - s);
        m.rotateY(Math.sin(now / 1900 + n * 2) * 0.07 * (1 - s));
      }
      let seenBy = 1 - profit;
      if (p.twin) seenBy *= 1 - ramp(0.9, 1, at);
      if (replaced.has(p.f.id)) seenBy *= 1 - 0.65 * ramp(stepOf[p.y] - 0.4, stepOf[p.y], at);
      m.visible = seenBy > 0.01;
      m.material.forEach((x) => { x.opacity = seenBy; });
    });

    const named = ramp(0.6, 1, at);
    const faded = (k) => ramp(1.2, 1.9, at) * (1 - ramp(LAST - 1, LAST - 0.1, at)) * ramp(0.35, 0.9, Math.abs(at - k));
    columns.forEach((c) => {
      const k = stepOf[c.i];
      const x = X(c.i);
      const a = c.y.accounts;
      const dim = a?.corrected ? Math.min(faded(k), faded(k - 1)) : faded(k);
      const shown = (N - 1 - c.i) % every === 0 ? 1 : 0;
      if (!a) {
        const s = ramp(k - 0.8, k - 0.1, at);
        c.gap.material.opacity = Math.max(s, named * 0.6);
        c.value.textContent = s * (1 - dim) > 0.5 && at < LAST - 0.5 ? 'No accounts' : '?';
        place(c.name, x, 0, 0.86, named * shown);
        place(c.value, x, 0.3, 0, s * (1 - dim * 0.6) * shown, -8);
        return;
      }
      const grown = a.corrected ? ramp(k - 1.8, k - 1.05, at) : ramp(k - 0.8, k - 0.05, at);
      const fixing = a.corrected ? ramp(k - 0.75, k - 0.05, at) : 1;
      const revenue = a.corrected ? mix(a.asFiled.revenue, a.revenue, fixing) : a.revenue;
      const earned = a.corrected ? mix(a.asFiled.profit, a.profit, fixing) : a.profit;
      const loss = a.profit < 0;
      const sales = H(revenue) * grown;
      const kept = H(Math.abs(earned)) * grown;
      const own = H(a.profit) * taller;
      // Sales view: the cap is the part kept, or the overspend. Profit view: profit alone.
      const base = loss ? sales : Math.max(0, sales - kept);
      const capHigh = mix(kept, Math.abs(own), profit);
      c.body.scale.y = Math.max(0.001, mix(base, 0, profit));
      c.body.visible = grown > 0.001 && profit < 0.99;
      c.cap.position.y = mix(base, loss ? own : 0, profit);
      c.cap.scale.y = Math.max(0.001, capHigh);
      c.cap.visible = grown > 0.001;
      const ending = at > LAST - 0.5;
      const isChosen = ending && c.i === chosen;
      c.body.material.color.copy(main).lerp(pale, ending && !isChosen ? Math.max(dim, 0.45 * ramp(LAST - 0.5, LAST, at)) : dim);
      c.hits.forEach((m) => m.material.emissive.set(c.hover ? 0x222222 : 0));
      c.value.textContent = profit > 0.5 ? (loss ? '−' : '') + short(a.profit) : fixing < 0.05 ? short(a.asFiled?.revenue ?? revenue) : short(fixing < 0.99 ? Math.round(revenue) : revenue);
      const top = mix(base + capHigh, loss ? 0 : own, profit);
      place(c.value, x, top, 0, grown * (1 - dim * 0.55) * (shown || isChosen ? 1 : 0), -16);
      place(c.name, x, 0, 0.86, named * (1 - dim * 0.5) * shown, loss ? 26 * profit : 0);
    });

    side.forEach((s) => {
      const k = stepOf[s.i];
      const grown = ramp(k - 0.4, k, at) * (1 - profit);
      s.block.scale.y = Math.max(0.001, H(s.v) * grown);
      s.block.visible = H(s.v) * grown > 0.02;
      place(s.name, s.block.position.x + 0.1, H(s.v) * grown, s.block.position.z, grown * (1 - ramp(0.25, 0.7, Math.abs(at - k))), -18);
    });
    R.render(scene, cam);
  }

  let last = 0;
  R.setAnimationLoop((now) => {
    if (!visible) return;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const g = goal();
    const k = calm ? 1 : 1 - Math.exp(-dt * 7);
    const moving = Math.abs(g - at) > 0.0004 || Math.abs(metric - tall) > 0.002;
    at = moving ? mix(at, g, k) : g;
    tall = moving ? mix(tall, metric, k) : metric;
    if (!drag && g < LAST && (yaw || pitch)) {
      yaw = Math.abs(yaw) < 0.002 ? 0 : yaw * (1 - k * 0.4);
      pitch = Math.abs(pitch) < 0.002 ? 0 : pitch * (1 - k * 0.4);
      dirty = true;
    }
    if (moving || dirty || drag || (!calm && at < 1)) { dirty = false; draw(now); }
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
    else if (u?.year !== undefined) onYear(u.year, at > LAST - 0.5);
  });
  on(canvas, 'pointercancel', () => { drag = null; });

  return {
    taller,
    set(next) { ({ metric = metric, chosen = chosen } = next); dirty = true; },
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
