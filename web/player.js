"use strict";
/* 렌더 없이 재생: 작업 파일의 장면을 그 자리에서 합쳐 캔버스에 그린다. 시계는 소리(AudioContext)를 따른다. */
const PHONE =
  matchMedia("(max-width:820px)").matches ||
  /iPhone|iPad|Android/.test(navigator.userAgent);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)),
  ease = (u) => {
    u = clamp(u, 0, 1);
    return u * u * (3 - 2 * u);
  };

// 회전 반영 원본의 배율 및 남은 공간 안의 정규화 위치. 4K에도 같은 계산을 쓴다.
function videoBox(W, H, w, h, f) {
  const k =
    (f.mode === "fit" ? Math.min(W / w, H / h) : Math.max(W / w, H / h)) *
    f.zoom;
  return [(W - w * k) * f.x, (H - h * k) * f.y, w * k, h * k];
}
function renderOriginal(g, src, f) {
  const W = g.canvas.width,
    H = g.canvas.height;
  g.fillStyle = "#101317";
  g.fillRect(0, 0, W, H);
  g.drawImage(src, ...videoBox(W, H, src.videoWidth, src.videoHeight, f));
}

function buildLayout(P, E, M) {
  const by = new Map(P.scenes.map((s) => [s.id, s]));
  let order = P.scenes.map((s) => s.id);
  if (E.order) {
    // 사용자가 정한 순서. 새로 생긴 장면은 원래 앞 장면 바로 뒤에 둔다
    const keep = E.order.filter((i) => by.has(i)),
      have = new Set(keep);
    order.forEach((id, i) => {
      if (!have.has(id)) {
        const p = i ? keep.indexOf(order[i - 1]) : -1;
        keep.splice(p + 1, 0, id);
        have.add(id);
      }
    });
    order = keep;
  }
  const all = order.map((id) => {
    const s = by.get(id),
      e = E.scenes[id] || {},
      source = s.original || M.sources?.[id];
    let m = M.files[id];
    let f = e.front || 0,
      b = e.back || 0;
    if (s.type === "video") {
      const k = s.speed || 1;
      const offset = source?.offset || 0,
        base = s.in + offset;
      f = Math.max(f, -base / k);
      if (m)
        b = Math.max(b, (base + s.dur * k - (source?.total || m.total)) / k);
      if (
        source &&
        m &&
        (e.frame ||
          s.frame ||
          s.in + f * k < m.start - 0.00001 ||
          s.in + (s.dur - b) * k > m.end + 0.025)
      )
        m = {
          ...m,
          file: source.file || "/ph/v/" + source.id,
          start: -offset,
          total: source.total,
          full: true,
          frame: e.frame || s.frame,
        };
    }
    let d = s.dur - f - b;
    if (d < 0.3) {
      b = s.dur - f - 0.3;
      d = 0.3;
    }
    return {
      id,
      s,
      motion: e.motion || s.motion,
      edgeHold: !!(f || b),
      off: !!e.off,
      look: e.look || s.look || "real",
      front: f,
      back: b,
      dur: Math.round(d * 30) / 30,
      m,
    };
  });
  let t = 0;
  const on = all.filter((x) => !x.off);
  on.forEach((x, i) => {
    x.i = i;
    x.t0 = t;
    t += x.dur;
    x.t1 = t;
  });
  const T = t,
    at = new Map(on.map((x) => [x.id, x]));
  if (P.edition >= 22)
    for (const x of on)
      if (x.s.trans > x.dur) x.s = { ...x.s, trans: x.dur / 2 };
  const titles = [];
  for (const x of P.titles) {
    const a = on.find((y) => y.s.event === x.id);
    if (a)
      titles.push({
        ...x,
        t0: a.t0 + x.at,
        t1: Math.min(T, a.t0 + x.at + x.dur),
      });
  }

  for (const title of titles) {
    const a = on.find((y) => y.s.event === title.id);
    if (!a) continue;
    let j = a.i;
    while (j + 1 < on.length && on[j + 1].s.event === a.s.event) j++;
    const end = on[j].t1;
    if (title.t0 >= end - 0.25) title.t0 = a.t0;
    title.t1 = Math.min(title.t1, end);
  }
  return { all, on, T, at, titles, P };
}
/* 셀 느낌: 색을 뭉개 단순하게 하고(쿠와하라) 명암을 몇 단계로 나눈 뒤 윤곽선을 얹는다 */
class CelLook {
  constructor(w, h) {
    const c = (this.c = document.createElement("canvas"));
    c.width = w;
    c.height = h;
    const g = (this.g = c.getContext("webgl", {
      preserveDrawingBuffer: true,
      antialias: false,
    }));
    if (!g) throw Error("webgl");
    const V =
      "attribute vec2 p;varying vec2 u;void main(){u=p*.5+.5;gl_Position=vec4(p,0.,1.);}";
    const A = `precision mediump float;varying vec2 u;uniform sampler2D t;uniform vec2 px;
    void q(vec2 a,inout vec3 best,inout float bv){vec3 m=vec3(0.),s=vec3(0.);for(int i=0;i<4;i++)for(int j=0;j<4;j++){vec3 c=texture2D(t,u+(a+vec2(float(i),float(j)))*px*.9).rgb;m+=c;s+=c*c;}m/=16.;s=abs(s/16.-m*m);float v=s.r+s.g+s.b;if(v<bv){bv=v;best=m;}}
    void main(){vec3 b=vec3(0.);float v=9.;q(vec2(-3.,-3.),b,v);q(vec2(0.,-3.),b,v);q(vec2(-3.,0.),b,v);q(vec2(0.,0.),b,v);gl_FragColor=vec4(mix(b,texture2D(t,u).rgb,.4),1.);}`;
    const B = `precision mediump float;varying vec2 u;uniform sampler2D t;uniform vec2 px;float l(vec2 o){vec3 c=texture2D(t,u+o*px*1.3).rgb;return dot(c,vec3(.3,.59,.11));}
    void main(){vec3 c=texture2D(t,u).rgb;float y=dot(c,vec3(.3,.59,.11));float n=5.;float k=y*n;float s=(floor(k)+smoothstep(.38,.62,fract(k)))/n;c*=mix(1.,(s+.05)/(y+.05),.6);float g=dot(c,vec3(.3,.59,.11));c=mix(vec3(g),c,1.28)*1.04+.015;
    float a=l(vec2(-1.,-1.)),b=l(vec2(0.,-1.)),d=l(vec2(1.,-1.)),e=l(vec2(-1.,0.)),f=l(vec2(1.,0.)),h=l(vec2(-1.,1.)),i=l(vec2(0.,1.)),j=l(vec2(1.,1.));float gx=d+2.*f+j-a-2.*e-h,gy=h+2.*i+j-a-2.*b-d;float m=smoothstep(.30,.72,sqrt(gx*gx+gy*gy));gl_FragColor=vec4(mix(c,vec3(.10,.08,.13),m*.72),1.);}`;
    const sh = (t, s) => {
      const o = g.createShader(t);
      g.shaderSource(o, s);
      g.compileShader(o);
      if (!g.getShaderParameter(o, g.COMPILE_STATUS))
        throw Error(g.getShaderInfoLog(o));
      return o;
    };
    const pr = (f) => {
      const p = g.createProgram();
      g.attachShader(p, sh(g.VERTEX_SHADER, V));
      g.attachShader(p, sh(g.FRAGMENT_SHADER, f));
      g.bindAttribLocation(p, 0, "p");
      g.linkProgram(p);
      return p;
    };
    this.a = pr(A);
    this.b = pr(B);
    g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer());
    g.bufferData(
      g.ARRAY_BUFFER,
      new Float32Array([-1, -1, 3, -1, -1, 3]),
      g.STATIC_DRAW,
    );
    g.enableVertexAttribArray(0);
    g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0);
    const tx = () => {
      const t = g.createTexture();
      g.bindTexture(g.TEXTURE_2D, t);
      for (const [k, v] of [
        [g.TEXTURE_MIN_FILTER, g.LINEAR],
        [g.TEXTURE_MAG_FILTER, g.LINEAR],
        [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE],
        [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE],
      ])
        g.texParameteri(g.TEXTURE_2D, k, v);
      return t;
    };
    this.t = tx();
    this.m = tx();
    g.texImage2D(
      g.TEXTURE_2D,
      0,
      g.RGBA,
      w,
      h,
      0,
      g.RGBA,
      g.UNSIGNED_BYTE,
      null,
    );
    this.f = g.createFramebuffer();
    g.bindFramebuffer(g.FRAMEBUFFER, this.f);
    g.framebufferTexture2D(
      g.FRAMEBUFFER,
      g.COLOR_ATTACHMENT0,
      g.TEXTURE_2D,
      this.m,
      0,
    );
    g.viewport(0, 0, w, h);
  }
  run(src) {
    const g = this.g,
      { width: w, height: h } = this.c,
      go = (p, t, f) => {
        g.useProgram(p);
        g.bindFramebuffer(g.FRAMEBUFFER, f);
        g.bindTexture(g.TEXTURE_2D, t);
        g.uniform2f(g.getUniformLocation(p, "px"), 1 / w, 1 / h);
        g.drawArrays(g.TRIANGLES, 0, 3);
      };
    g.bindTexture(g.TEXTURE_2D, this.t);
    g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, true);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, src);
    go(this.a, this.t, this.f);
    go(this.b, this.m, null);
    return this.c;
  }
}

/* 연결이 한 번 끊겨도 다시 받는다 */
async function get(u, n = 4) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(u);
      if (r.ok || r.status === 401 || r.status === 404 || i >= n) return r;
    } catch (e) {
      if (i >= n) throw e;
    }
    await new Promise((r) => setTimeout(r, 350 * i * i));
  }
}
class Player {
  constructor(canvas, cb) {
    this.c = canvas;
    canvas.width = PHONE ? 960 : 1280;
    canvas.height = PHONE ? 540 : 720;
    this.x = canvas.getContext("2d");
    this.cb = cb;
    this.t = 0;
    this.playing = false;
    this.L = null;
    this.imgs = new Map();
    this.slots = [];
    for (let i = 0; i < 4; i++) {
      const v = document.createElement("video");
      v.muted = true;
      v.playsInline = true;
      v.preload = "auto";
      v.disableRemotePlayback = true;
      const s = { v, id: null };
      v.addEventListener("seeked", () => (this.dirty = true));
      v.addEventListener("loadeddata", () => (this.dirty = true));
      this.slots.push(s);
    }
    this.tmp = document.createElement("canvas");
    this.tmp.width = 960;
    this.tmp.height = 540;
    this.sub = document.createElement("canvas");
    this.sub.width = canvas.width;
    this.sub.height = canvas.height;
    this.stat = { frames: 0, late: 0, hold: 0, maxgap: 0, drift: 0 };
    this.dirty = true;
    this.vol = 1;
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }
  set(L, keep) {
    const p = this.playing;
    if (p) this.pause();
    const a = keep && this.L ? this.where(this.t) : null;
    this.L = L;
    if (a && L.at.has(a.id)) {
      const n = L.at.get(a.id);
      this.t = Math.min(n.t1 - 0.01, n.t0 + a.off);
    }
    this.t = clamp(this.t, 0, L.T - 0.01);
    for (const s of this.slots) s.id = null;
    this.dirty = true;
    this.prefetch();
    if (p) this.play();
  }
  where(t) {
    const o = this.L.on;
    let a = 0,
      b = o.length - 1;
    while (a < b) {
      const m = (a + b + 1) >> 1;
      if (o[m].t0 <= t + 1e-6) a = m;
      else b = m - 1;
    }
    return { ...{ id: o[a].id, i: a, off: t - o[a].t0 }, x: o[a] };
  }
  // ---------- 미리 읽기
  // 그림은 미리 풀어 둔 비트맵으로 들고 있는다(처음 그릴 때 멈칫하지 않게). 오래 안 쓴 것은 놓아준다.
  image(f) {
    let i = this.imgs.get(f);
    if (!i) {
      i = { ok: false };
      i.p = get("/m/" + f)
        .then((r) => (r.ok ? r.blob() : Promise.reject(r.status)))
        .then(createImageBitmap)
        .then((b) => {
          i.b = b;
          i.ok = true;
          this.dirty = true;
          this.trimImages();
        })
        .catch(() => setTimeout(() => this.imgs.delete(f), 3000));
      this.imgs.set(f, i);
    }
    i.used = performance.now();
    return i;
  }
  trimImages() {
    const max = PHONE ? 16 : 44,
      o = [...this.imgs]
        .filter(([, i]) => i.ok)
        .sort((a, b) => a[1].used - b[1].used);
    for (let k = 0; k < o.length - max; k++) {
      if (performance.now() - o[k][1].used < 4000) break;
      o[k][1].b.close();
      this.imgs.delete(o[k][0]);
    }
  }

  prefetch() {
    if (!this.L) return;
    const i = this.where(this.t).i;
    for (const x of this.L.on.slice(i, i + 8)) {
      if (x.s.type === "photo") this.image(x.m.file);
      else if (x.poster) this.image(x.poster);
    }
  }
  audio() {
    if (!this.ac)
      this.ac = new (window.AudioContext || window.webkitAudioContext)({
        latencyHint: "playback",
      });
  }
  volume(v) {
    this.vol = v;
    for (const s of this.slots) s.v.volume = v;
  }
  near() {
    const w = this.where(this.t);
    return w.i && w.off < w.x.s.trans ? [this.L.on[w.i - 1], w.x] : [w.x];
  }
  now() {
    return this.playing
      ? Math.max(
          this.from,
          this.from +
            (this.ac.currentTime - this.base) -
            Math.min(0.25, this.ac.outputLatency || 0),
        )
      : this.t;
  }
  async play(until) {
    if (this.playing || !this.L) return;
    this.audio();
    if (this.t >= this.L.T - 0.05) this.t = 0;
    await this.ac.resume();
    const e0 = performance.now(),
      tk = (this.pk = (this.pk || 0) + 1);
    while (
      performance.now() - e0 < 2500 &&
      !this.near().every((x) => this.frameReady(x))
    ) {
      this.dirty = true;
      await new Promise((r) => setTimeout(r, 40));
    }
    if (tk !== this.pk || this.playing) return;
    this.until = until || null;
    this.from = this.t;
    this.base = this.ac.currentTime + 0.06;
    this.playing = true;
    this.last = 0;
    this.prefetch();
    this.cb.state(true);
  }
  pause() {
    this.pk = (this.pk || 0) + 1;
    if (!this.playing) return;
    this.t = clamp(this.now(), 0, this.L.T - 0.01);
    this.playing = false;
    for (const s of this.slots) s.v.pause();
    this.dirty = true;
    this.cb.state(false);
  }
  seek(t) {
    const p = this.playing;
    if (p) this.pause();
    this.t = clamp(t, 0, this.L.T - 1 / 30);
    this.dirty = true;
    clearTimeout(this.pf);
    this.pf = setTimeout(() => this.prefetch(), 200);
    if (p) {
      clearTimeout(this.rs);
      this.rs = setTimeout(() => this.play(), 180);
      this.resuming = true;
    }
    this.cb.time(this.t);
  }
  // ---------- 그리기
  srcT(x, t) {
    const u =
      x.s.in + (x.front + t - x.t0) * (x.s.speed || 1) - (x.m?.start || 0);
    return Math.min(
      u,
      x.s.bounds ? x.s.bounds[1] - (x.m.start || 0) - 0.05 : Infinity,
      x.edgeHold
        ? x.s.in +
            (x.s.dur - x.back) * (x.s.speed || 1) -
            (x.m.start || 0) -
            0.015
        : Infinity,
    );
  }
  slot(x, keep) {
    let s = this.slots.find((s) => s.id === x.id);
    if (s) return s;
    const b = { url: new URL("/m/" + x.m.file, location.href).href };
    s = this.slots
      .filter((s) => !keep.has(s.id))
      .sort((a, b) => (a.used || 0) - (b.used || 0))[0];
    if (!s) return null;
    s.id = x.id;
    s.shown = false;
    s.v.pause();
    if (s.v.src !== b.url) {
      s.v.src = b.url;
      s.v.load();
    }
    s.want = -1;
    return s;
  }
  sync(t) {
    const L = this.L,
      w = this.where(t),
      cur = w.x,
      A = [cur];
    if (w.i && w.off < cur.s.trans) A.unshift(L.on[w.i - 1]);
    const N = L.on
        .slice(w.i + 1, w.i + 7)
        .filter((x) => x.s.type === "video")
        .slice(0, 2),
      keep = new Set([...A, ...N].map((x) => x.id));
    for (const x of [...A, ...N]) {
      if (x.s.type !== "video" || !x.m) continue;
      const s = this.slot(x, keep);
      if (!s) continue;
      s.used = performance.now();
      const v = s.v,
        act = A.includes(x) || x.t0 - t < 0.06;
      v.muted = x !== cur;
      v.volume = this.vol;
      if (v.readyState < 1) continue;
      const want = clamp(
          this.srcT(x, Math.max(t, x.t0)),
          0,
          Math.max(0, v.duration - 0.02),
        ),
        sp = x.s.speed || 1;
      if (
        (x.s.bounds && want >= x.s.bounds[1] - (x.m.start || 0) - 0.05) ||
        (x.edgeHold && t >= x.t1 - 0.034)
      ) {
        v.pause();
        if (!v.seeking && Math.abs(v.currentTime - want) > 0.001)
          v.currentTime = want;
        continue;
      }
      if (this.playing && act) {
        const e = v.currentTime - want;
        if (
          x.s.bounds &&
          (v.currentTime + (x.m.start || 0) < x.s.bounds[0] - 0.0001 ||
            v.currentTime + (x.m.start || 0) >= x.s.bounds[1] - 0.055)
        ) {
          v.pause();
          if (!v.seeking) v.currentTime = want;
          continue;
        }
        if (v.ended || want >= v.duration - 0.04) continue;
        if (v.paused && !v.seeking) {
          if (Math.abs(e) > 0.12) v.currentTime = want;
          v.playbackRate = sp;
          v.play().catch(() => {});
        } else if (!v.seeking) {
          if (x === cur)
            this.stat.drift = Math.max(
              this.stat.drift,
              w.off > 0.6 ? Math.abs(e / sp) : 0,
            );
          if (Math.abs(e) > 0.4) v.currentTime = want;
          else {
            const r =
              Math.abs(e) > 0.03
                ? sp * (1 - clamp((e / sp) * 1.2, -0.35, 0.35))
                : sp;
            if (Math.abs(v.playbackRate - r) > 0.01) v.playbackRate = r;
          }
        }
      } else {
        if (!v.paused) v.pause();
        if (!v.seeking && Math.abs(v.currentTime - want) > 0.017) {
          v.currentTime = want;
        }
      }
    }
    for (const s of this.slots) if (!keep.has(s.id) && !s.v.paused) s.v.pause();
    return { A, w };
  }
  frameReady(x) {
    if (x.s.type === "video") {
      if (!x.m) return true;
      const s = this.slots.find((s) => s.id === x.id);
      return (
        !!s &&
        s.v.readyState >= 2 &&
        !s.v.seeking &&
        Math.abs(
          s.v.currentTime - clamp(this.srcT(x, this.t), 0, s.v.duration - 0.02),
        ) < 0.05
      );
    }
    if (x.s.type === "photo") return !x.m || !!this.image(x.m.file).ok;
    return false;
  }
  drawScene(g, x, t) {
    const m = x.motion;
    if (!m) return this.base22(g, x, t);
    const k = m.a + (m.b - m.a) * clamp((t - x.t0) / x.dur, 0, 1);
    g.save();
    try {
      g.translate(
        (1 - k) * g.canvas.width * m.x,
        (1 - k) * g.canvas.height * m.y,
      );
      g.scale(k, k);
      return this.base22(g, x, t);
    } finally {
      g.restore();
    }
  }
  base22(g, x, t) {
    const W = g.canvas.width,
      H = g.canvas.height,
      u = clamp((t - x.t0) / x.dur, -0.1, 1.1);
    let src = null,
      box = null;
    g.globalAlpha = 1;

    if (x.s.type === "video") {
      const s = x.m && this.slots.find((s) => s.id === x.id);
      if (s && s.v.readyState >= 2 && (!s.v.seeking || s.shown)) {
        src = s.v;
        s.shown = true;
      } else {
        const p = !x.m?.frame && x.poster && this.image(x.poster);
        if (p?.ok) src = p.b;
        this.stat.hold++;
      }
      box = [0, 0, W, H];
      if (x.m?.full && src?.videoWidth) {
        if (x.m.frame && x.look !== "cel") {
          renderOriginal(g, src, x.m.frame);
          return true;
        }
        const w = src.videoWidth,
          h = src.videoHeight,
          k = Math.max(W / w, H / h);
        box = [(W - w * k) / 2, (H - h * k) * (x.s.vcrop ?? 0.5), w * k, h * k];
        if (x.s.vert != null) {
          g.save();
          g.filter = "blur(18px) brightness(.8)";
          g.drawImage(src, ...box);
          g.restore();
          const scale = H / (h * (1 - x.s.vert));
          box = [(W - w * scale) / 2, H - h * scale, w * scale, h * scale];
        }
        if (x.m.frame) box = videoBox(W, H, w, h, x.m.frame);
      }
    } else {
      const i = x.m && this.image(x.m.file);
      if (i?.ok) {
        src = i.b;
        const k = x.motion ? 1 : 1 + 0.045 * (x.s.move > 0 ? u : 1 - u);
        box = videoBox(W, H, src.width, src.height, {
          mode: "fit",
          zoom: k,
          x: 0.5,
          y: 0.5,
        });
      }
    }
    g.fillStyle = "#101317";
    g.fillRect(0, 0, W, H);
    if (!src) {
      g.fillStyle = "#2b3238";
      g.fillRect(0, 0, W, H);
      g.fillStyle = "#cfd6d4";
      g.font = `600 ${H * 0.04}px system-ui`;
      g.textAlign = "center";
      g.fillText(
        x.m ? "불러오는 중입니다" : "이 장면의 가벼운 영상을 만드는 중입니다",
        W / 2,
        H / 2,
      );
      return false;
    }
    const morph =
      x.s.cel_in && x.look !== "cel"
        ? 1 - ease((t - x.t0 - 0.5) / x.s.cel_in)
        : 0;
    if (x.look === "cel" || morph > 0) {
      try {
        this.gl = this.gl || new CelLook(960, 540);
        const q = this.tmp.getContext("2d");
        q.fillStyle = "#101317";
        q.fillRect(0, 0, 960, 540);
        q.drawImage(
          src,
          (box[0] * 960) / W,
          (box[1] * 540) / H,
          (box[2] * 960) / W,
          (box[3] * 540) / H,
        );
        const o = this.gl.run(this.tmp);
        if (x.look !== "cel") g.drawImage(src, ...box);
        g.globalAlpha = x.look === "cel" ? 1 : morph;
        g.drawImage(o, 0, 0, W, H);
        g.globalAlpha = 1;
        return true;
      } catch (e) {
        this.glError = String(e);
      }
    }
    g.drawImage(src, ...box);
    return true;
  }
  text(g, s, x, y, px, w, al, max) {
    const k = g.canvas.height / 1080;
    g.textAlign = al;
    g.textBaseline = "alphabetic";
    g.lineJoin = "round";
    g.font = `${w} ${px * k}px system-ui`;
    let m = g.measureText(s).width;
    if (m > max * k) {
      px *= (max * k) / m;
      g.font = `${w} ${px * k}px system-ui`;
    }
    g.lineWidth = px * k * 0.2;
    g.strokeStyle = "#1c2536";
    g.strokeText(s, x * k, y * k);
    g.fillStyle = "#fff";
    g.fillText(s, x * k, y * k);
  }
  drawText(g, t) {
    for (const q of this.L.titles) {
      if (t < q.t0 || t >= q.t1) continue;
      g.globalAlpha = ease(Math.min((t - q.t0) / 0.35, (q.t1 - t) / 0.35));
      const y = q.y || 0;
      if (q.kind === "event") {
        const top = q.pos === "위";
        if (q.small)
          this.text(g, q.small, 84, top ? 104 : 900, 40, 800, "left", 1700);
        this.text(
          g,
          q.text,
          84,
          top ? (q.small ? 180 : 120) : 978,
          64,
          800,
          "left",
          1740,
        );
      } else {
        const Y = y || (q.kind === "title" ? 250 : 240);
        this.text(
          g,
          q.text,
          960,
          Y,
          q.kind === "title" ? 112 : 104,
          800,
          "center",
          1700,
        );
        if (q.small)
          this.text(g, q.small, 960, Y + 84, 46, 800, "center", 1500);
      }
    }
    g.globalAlpha = 1;
  }
  draw(t) {
    const { A, w } = this.sync(t),
      g = this.x,
      cur = w.x,
      W = this.c.width,
      H = this.c.height;
    g.globalAlpha = 1;
    if (A.length > 1) {
      this.drawScene(g, A[0], t);
      const q = this.sub.getContext("2d");
      this.drawScene(q, cur, t);
      g.globalAlpha = ease(w.off / cur.s.trans);
      g.drawImage(this.sub, 0, 0);
      g.globalAlpha = 1;
    } else this.drawScene(g, cur, t);
    this.drawText(g, t);
    return A;
  }
  loop(ts) {
    requestAnimationFrame(this.loop);
    if (!this.L) return;
    if (this.playing) {
      let t = this.now();
      if (this.until !== null && t >= this.until) {
        const u = this.until;
        this.pause();
        this.t = u;
        this.cb.time(u);
        return;
      }
      if (t >= this.L.T - 0.02) {
        this.pause();
        this.t = this.L.T - 0.04;
        this.cb.time(this.t);
        return;
      }
      if (this.last) {
        const d = ts - this.last;
        this.stat.frames++;
        this.stat.maxgap = Math.max(this.stat.maxgap, d);
        if (d > 50) this.stat.late++;
      }
      this.last = ts;
      this.t = t;
      const i = this.where(t).i;
      if (i !== this.pi) {
        this.pi = i;
        this.prefetch();
      }
      this.draw(t);
      this.cb.time(t);
    } else if (this.dirty || (this.busy && ts - this.lastd > 60)) {
      this.dirty = false;
      this.lastd = ts;
      const A = this.draw(this.t);
      this.busy = !A.every((x) => this.frameReady(x));
    }
  }
  async settle(t, ms = 6000) {
    if (this.playing) this.pause();
    this.seek(t);
    const e = performance.now() + ms;
    for (;;) {
      await new Promise((r) => setTimeout(r, 40));
      this.dirty = true;
      const w = this.where(this.t),
        A = [w.x];
      if (w.i && w.off < w.x.s.trans) A.push(this.L.on[w.i - 1]);
      if (A.every((x) => this.frameReady(x))) {
        await new Promise((r) =>
          requestAnimationFrame(() => requestAnimationFrame(r)),
        );
        this.draw(this.t);
        return true;
      }
      if (performance.now() > e) return false;
    }
  }
  shot(box) {
    const W = 960,
      H = 540,
      c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const g = c.getContext("2d");
    g.drawImage(this.c, 0, 0, W, H);
    if (box) {
      g.lineWidth = 5;
      g.strokeStyle = "#fff";
      g.strokeRect(box.x * W, box.y * H, box.w * W, box.h * H);
      g.lineWidth = 3;
      g.strokeStyle = "#e0261b";
      g.strokeRect(box.x * W, box.y * H, box.w * W, box.h * H);
    }
    return c.toDataURL("image/jpeg", 0.82);
  }
}
