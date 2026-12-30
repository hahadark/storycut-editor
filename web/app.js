"use strict";
const $ = (i) => document.getElementById(i),
  el = (t, c, x) => {
    const e = document.createElement(t);
    if (c) e.className = c;
    if (x !== undefined) e.textContent = x;
    return e;
  };
const tm = (t) => {
  t = Math.max(0, Math.round(t * 10) / 10);
  return (
    Math.floor(t / 60) + ":" + (t % 60 < 10 ? "0" : "") + (t % 60).toFixed(1)
  );
};
let D = null,
  L = null,
  tl = null,
  sel = null,
  box = null,
  boxAt = null,
  drawing = false,
  editing = null,
  pick = null,
  saving = false,
  key = null;
const P = new Player($("cv"), {
  state: (on) => {
    $("play").textContent = on ? "❚❚ 멈춤" : "▶ 재생";
    $("big").hidden = on || P.t > 0.05;
  },
  time: (t) => onTime(t),
});
window.P = P;
async function api(u, b) {
  const r = await fetch(
    u,
    b
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(b),
        }
      : { cache: "no-store" },
  );
  const j = await r.json();
  if (!r.ok && r.status !== 409)
    throw Error(j.error || "서버가 답하지 않습니다");
  return j;
}
let mt;
function say(s, bad) {
  const m = $("msg");
  m.textContent = s;
  m.className = bad ? "bad" : "";
  clearTimeout(mt);
  if (!bad) mt = setTimeout(() => (m.textContent = ""), 5000);
}
const keep = () => {
  try {
    sessionStorage.setItem(
      "draft",
      JSON.stringify({ t: $("text").value, sel, box, boxAt }),
    );
  } catch (e) {}
};
// ---------- 불러오기
async function loadAll(v) {
  if ($("dock22") && !$("dock22").hidden) $("cancel22").click();
  const j = await api("/api/all" + (v ? "?v=" + v : ""));
  D = j;
  pick = lastId = null;
  P.pause();
  if (!$("pk").hidden) $("pk-x").click();
  $("pk").hidden = true;
  document.body.classList.remove("pk-on");
  relayout(!!L);
  const s = $("ver");
  s.replaceChildren(
    ...j.versions
      .slice()
      .reverse()
      .map((x) => {
        const o = el(
          "option",
          "",
          `${x.n}판 ${x.memo || ""} ${x.n === 1 ? "" : "(" + x.at.slice(5, 16) + ")"}`,
        );
        o.value = x.n;
        o.selected = x.n === j.view;
        return o;
      }),
  );
  $("bar").hidden = !j.old;
  if (j.old)
    bar(
      `앞 판(${j.view}판)을 보고 계십니다. 지시와 고치기는 지금 판에서 할 수 있습니다.`,
      "지금 판으로",
      () => loadAll(),
    );
  if (j.old) {
    const restore = el("button", "", "이 판 복원");
    $("bar").append(restore);
    restore.onclick = async () => {
      if (
        !confirm(
          "이 판의 장면과 편집을 새 판으로 복원할까요? 행사 선택과 지시는 유지됩니다.",
        )
      )
        return;
      try {
        await api("/api/restore", {
          v: j.view,
          stamp: j.state.version,
          rev: j.state.edits,
        });
        await loadAll();
        say("복원했습니다.");
      } catch (e) {
        say(e.message, true);
      }
    };
  }
  if (j.state.error) say(j.state.error, true);
  lock();
}
function bar(t, b, f) {
  const k = el("button", "main", b);
  k.onclick = f;
  $("bar").replaceChildren(el("span", "", t), k);
  $("bar").hidden = false;
}
function lock() {
  $("events").disabled = $("pk-open").disabled = !!D.old;
  for (const b of document.querySelectorAll("#scene button,#save"))
    b.disabled = !!D.old;
  $("undo").disabled = D.old || !D.edits.undo;
}
function relayout(k) {
  L = buildLayout(D.project, D.edits, D.media);
  for (const x of L.all)
    x.poster =
      D.media.files[x.id]?.poster || (x.s.type === "photo" ? x.m?.file : null);
  P.set(L, k);
  drawTl();
  drawNotes();
  onTime(P.t);
  if (sel) setSel(sel.a, sel.b);
}
const evn = (id) => D.project.events.find((e) => e.id === id) || {};
const label = (x) => {
  const e = evn(x.s.event);
  return x.s.type === "cel"
    ? "셀 그림: " + x.s.desc
    : ((e.date || e.month || "") + " " + e.name).trim();
};
// ---------- 타임바
const MS = 1000,
  groups = [
    ["ev", "행사"],
    ["note", "지시"],
    ["real", "사진·영상"],
    ["txt", "글씨"],
  ];
function drawTl() {
  const I = [],
    ad = (id, g, a, b, c, t, st) =>
      I.push({
        id,
        group: g,
        start: a * MS,
        end: b * MS,
        className: c,
        content: String(t || "")
          .replaceAll("&", "&amp;")
          .replaceAll("<", "&lt;")
          .replaceAll(">", "&gt;"),
        title: undefined,
        style: st,
      });
  let i = 0,
    m = 0;
  while (i < L.on.length) {
    let j = i;
    while (j + 1 < L.on.length && L.on[j + 1].s.event === L.on[i].s.event) j++;
    const e = evn(L.on[i].s.event);
    if (!e.cel)
      ad(
        "ev" + i,
        "ev",
        L.on[i].t0,
        L.on[j].t1,
        "ev m" + (m++ % 2),
        (e.month ? e.month + " " : "") + e.name,
      );
    i = j + 1;
  }
  for (const x of L.on) {
    const c = x.s.type === "cel";
    let f = x.poster;
    if (c) {
      const q = D.media.cel[x.s.cel];
      f = q?.thumb;
    }
    ad(
      "s:" + x.id,
      c ? "cel" : "real",
      x.t0,
      x.t1,
      (c ? "cel" : "real") + (x.id === pick ? " pick" : ""),
      c ? x.id : x.look === "cel" ? "셀" : "",
      f ? `background-image:url("/m/${encodeURI(f)}")` : "",
    );
  }
  for (const x of L.titles) ad("t:" + x.id, "txt", x.t0, x.t1, "txt", x.text);
  for (const n of D.notes.items) {
    const r = notePos(n);
    if (r)
      ad(
        "n:" + n.번호,
        "note",
        r.a,
        Math.max(r.b, r.a + 0.12),
        "note " + n.상태.split(" ")[0],
        String(n.번호),
      );
  }
  if (!tl) {
    tl = new vis.Timeline(
      $("tl"),
      new vis.DataSet(I),
      new vis.DataSet(
        groups.map(([id, c], k) => ({ id, content: c, order: k })),
      ),
      {
        start: 0,
        end: Math.min(L.T, PHONE ? 25 : 70) * MS,
        min: -1500,
        max: (L.T + 3) * MS,
        zoomMin: 1500,
        zoomMax: (L.T + 5) * MS,
        stack: false,
        moveable: false,
        zoomable: false,
        selectable: false,
        showCurrentTime: false,
        showMajorLabels: false,
        showTooltips: false,
        orientation: "top",
        groupOrder: "order",
        margin: { item: { horizontal: 0, vertical: 3 }, axis: 3 },
        moment: (d) => vis.moment(d).utc(),
        format: {
          minorLabels: (d) => {
            const s = d.valueOf() / 1000;
            return s < 0
              ? ""
              : Math.floor(s / 60) +
                  ":" +
                  String(+(s % 60).toFixed(1)).padStart(2, "0");
          },
        },
      },
    );
    tl.on("changed", () => {
      geo();
      place();
      window.edges22?.();
    });
    tl.on("rangechange", place);
  } else {
    tl.setOptions({ max: (L.T + 3) * MS, zoomMax: (L.T + 5) * MS });
    tl.setItems(new vis.DataSet(I));
  }
}
let G = { l: 0, w: 1 };
function geo() {
  const c = $("tl").querySelector(".vis-panel.vis-center"),
    b = $("tlbox").getBoundingClientRect();
  if (!c) return;
  const r = c.getBoundingClientRect();
  G = { l: r.left - b.left, w: r.width };
}
const W = () => {
  const w = tl.getWindow();
  return [w.start / MS, w.end / MS];
};
const xOf = (t) => {
  const [a, b] = W();
  return G.l + ((t - a) / (b - a)) * G.w;
};
const tOf = (x) => {
  const [a, b] = W();
  return (
    a + ((x - $("tlbox").getBoundingClientRect().left - G.l) / G.w) * (b - a)
  );
};
function view(a, b) {
  const d = clamp(b - a, 1.5, L.T + 4);
  a = clamp(a, -1, Math.max(-1, L.T + 2 - d));
  tl.setWindow(a * MS, (a + d) * MS, { animation: false });
  place();
}
function zoom(k, c) {
  const [a, b] = W();
  c = c ?? (P.t >= a && P.t <= b ? P.t : (a + b) / 2);
  view(c - (c - a) * k, c + (b - c) * k);
}
function place() {
  if (!tl || !L) return;
  const x = xOf(P.t),
    h = $("ph");
  h.style.transform = `translateX(${x}px)`;
  h.style.visibility = x < G.l - 1 || x > G.l + G.w + 1 ? "hidden" : "";
  if (sel) {
    const a = Math.max(G.l, xOf(sel.a)),
      b = Math.min(G.l + G.w, xOf(sel.b));
    $("sel").hidden = b < G.l || a > G.l + G.w;
    $("sel").style.left = a + "px";
    $("sel").style.width = Math.max(3, b - a) + "px";
  } else $("sel").hidden = true;
  const [a, b] = W(),
    T = L.T;
  $("win").style.left = clamp(a / T, 0, 1) * 100 + "%";
  $("win").style.width = (clamp(b / T, 0, 1) - clamp(a / T, 0, 1)) * 100 + "%";
  $("pos").style.left = (P.t / T) * 100 + "%";
}
let lastId = null;
function onTime(t) {
  $("time").textContent = tm(t) + " / " + tm(L.T);
  if (P.playing) {
    const [a, b] = W();
    if (t > a + (b - a) * 0.93 || t < a)
      view(t - (b - a) * 0.08, t + (b - a) * 0.92);
  }
  const x = P.where(t).x;
  if (x.id !== lastId) {
    lastId = x.id;
    $("now").textContent = label(x);
    if (P.playing || !pick) showScene(x);
  }
  if (t > 0.05) $("big").hidden = true;
  place();
}
{
  const B = $("tlbox");
  let d = null;
  const snap = (t) => clamp(Math.round(t * 30) / 30, 0, L.T);
  B.addEventListener(
    "pointerdown",
    (e) => {
      if (e.button) return;
      e.stopPropagation();
      geo();
      const r = B.getBoundingClientRect(),
        y = e.clientY - r.top,
        x = e.clientX - r.left;
      if (x < G.l) return;
      const h = e.target.classList?.contains("h")
          ? e.target.classList.contains("l")
            ? "l"
            : "r"
          : null,
        it = e.target.closest?.(".vis-item");
      const touch = e.pointerType !== "mouse",
        mode = h
          ? "h" + h
          : y < 26
            ? "scrub"
            : touch && $("grab").getAttribute("aria-pressed") !== "true"
              ? "pan"
              : "sel";
      d = {
        mode,
        x0: e.clientX,
        y0: e.clientY,
        t0: snap(tOf(e.clientX)),
        w: W(),
        moved: false,
        item: hit(e),
        id: e.pointerId,
      };
      if (mode !== "pan")
        try {
          B.setPointerCapture(e.pointerId);
        } catch (_) {}
      if (mode === "scrub") {
        pick = null;
        if (P.playing) P.pause();
        P.seek(d.t0);
      }
    },
    true,
  );
  const hit = (e) => {
    const s = document
      .elementsFromPoint(e.clientX, e.clientY)
      .find((q) => q.classList?.contains("vis-item"));
    if (!s || !tl) return null;
    const p = tl.getEventProperties(e);
    return p.item;
  };
  B.addEventListener(
    "pointermove",
    (e) => {
      if (!d || e.pointerId !== d.id) return;
      if (!d.moved && Math.abs(e.clientX - d.x0) < 5) return;
      d.moved = true;
      const t = snap(tOf(e.clientX));
      if (d.mode === "scrub") P.seek(t);
      else if (d.mode === "sel") {
        if (P.playing) P.pause();
        setSel(Math.min(d.t0, t), Math.max(d.t0, t));
      } else if (d.mode === "hl") setSel(Math.min(t, sel.b - 1 / 30), sel.b);
      else if (d.mode === "hr") setSel(sel.a, Math.max(t, sel.a + 1 / 30));
      else {
        const k = ((e.clientX - d.x0) / G.w) * (d.w[1] - d.w[0]);
        view(d.w[0] - k, d.w[1] - k);
      }
    },
    true,
  );
  const up = (e) => {
    if (!d || e.pointerId !== d.id) return;
    const q = d;
    d = null;
    if (e.type === "pointercancel") return;
    if (q.moved) {
      if (q.mode === "sel" && sel) P.seek(sel.a);
      return;
    }
    if (q.mode === "scrub" || q.mode[0] === "h") return;
    const i = typeof q.item === "string" ? q.item : "";
    if (i.startsWith("n:")) {
      goNote(+i.slice(2));
      return;
    }
    P.seek(q.t0);
    const x = P.where(q.t0).x;
    pick = i.startsWith("s:") ? x.id : null;
    showScene(x);
    mark();
    if (
      i.startsWith("s:") &&
      D.media.sources?.[x.id] &&
      !D.old &&
      !sel &&
      !$("text").value.trim()
    ) {
      if (e.pointerType === "touch")
        setTimeout(() => CutEditor.open(x.id), 160);
      else CutEditor.open(x.id);
    } else if (!D.old && typeof PK !== "undefined") PK.fromTimeline(i, x);
  };
  B.addEventListener("pointerup", up, true);
  B.addEventListener("pointercancel", up, true);
  B.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      e.stopPropagation();
      geo();
      const [a, b] = W();
      if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
        const k = ((e.deltaX || e.deltaY) / G.w) * (b - a);
        view(a + k, b + k);
      } else zoom(e.deltaY > 0 ? 1.22 : 0.82, tOf(e.clientX));
    },
    { passive: false, capture: true },
  );
  const O = $("over");
  const go = (e) => {
    const r = O.getBoundingClientRect(),
      [a, b] = W(),
      c = ((e.clientX - r.left) / r.width) * L.T;
    view(c - (b - a) / 2, c + (b - a) / 2);
  };
  O.onpointerdown = (e) => {
    O.setPointerCapture(e.pointerId);
    go(e);
    O.onpointermove = go;
  };
  O.onpointerup = O.onpointercancel = () => (O.onpointermove = null);
}
function mark() {
  for (const e of document.querySelectorAll(".vis-item.pick"))
    e.classList.remove("pick");
  if (pick && L.at.has(pick)) {
    const s = tl.itemSet.items["s:" + pick];
    s?.dom?.box?.classList.add("pick");
  }
}
$("zo").onclick = () => zoom(1.6);
$("zi").onclick = () => zoom(0.6);
$("za").onclick = () => view(-1, L.T + 1);
$("zs").onclick = () => {
  const [a, b] = W();
  view(P.t - (b - a) / 2, P.t + (b - a) / 2);
};
$("grab").onclick = () => {
  const on = $("grab").getAttribute("aria-pressed") !== "true";
  $("grab").setAttribute("aria-pressed", on);
  say(on ? "타임바를 끌면 구간이 잡힙니다." : "");
};
// ---------- 재생
const toggle = () => (P.playing ? P.pause() : P.play());
$("play").onclick = $("big").onclick = toggle;
$("cv").onclick = toggle;
const step = (n) => {
  if (P.playing) P.pause();
  P.seek((Math.round(P.t * 30) + n) / 30);
};
$("prev1").onclick = () => step(-1);
$("next1").onclick = () => step(1);
$("vol").oninput = (e) => P.volume(+e.target.value);
addEventListener("keydown", (e) => {
  if (
    /TEXTAREA|SELECT|INPUT/.test(e.target.tagName) ||
    $("help").open ||
    $("pk-big")?.open
  )
    return;
  const k = e.key.toLowerCase();
  if (k === " ") {
    if (e.target.tagName === "BUTTON") e.target.blur();
    e.preventDefault();
    toggle();
  } else if (k === "arrowleft" || k === "arrowright") {
    e.preventDefault();
    step((k === "arrowleft" ? -1 : 1) * (e.shiftKey ? 30 : 1));
  } else if (k === "i") $("in").click();
  else if (k === "o") $("out").click();
});
// ---------- 구간과 네모
function setSel(a, b) {
  sel = { a: clamp(a, 0, L.T), b: clamp(b, 0, L.T) };
  const x = P.where(sel.a).x,
    y = P.where(Math.max(sel.a, sel.b - 0.02)).x;
  $("range").textContent =
    (sel.b - sel.a < 0.05
      ? `${tm(sel.a)} 한 순간`
      : `${tm(sel.a)} ~ ${tm(sel.b)} (${(sel.b - sel.a).toFixed(1)}초)`) +
    " · " +
    label(x) +
    (y.s.event !== x.s.event ? " 부터 " + label(y) + "까지" : "") +
    (box ? " · 네모 있음" : "");
  place();
}
function clearSel() {
  sel = null;
  box = null;
  boxAt = null;
  $("box").hidden = true;
  setDraw(false);
  $("range").textContent = "타임바를 끌어 구간을 잡아 주세요.";
  place();
}
$("in").onclick = () => {
  const t = P.t;
  setSel(t, sel && sel.b > t ? sel.b : t);
};
$("out").onclick = () => {
  const t = P.t;
  setSel(sel && sel.a < t ? sel.a : t, t);
};
$("one-b").onclick = () => {
  if (P.playing) P.pause();
  setSel(P.t, P.t);
};
$("whole").onclick = () => {
  const x = (pick && L.at.get(pick)) || P.where(P.t).x;
  setSel(x.t0, x.t1);
};
$("clear").onclick = clearSel;
$("preview").onclick = () => {
  if (!sel || sel.b - sel.a < 0.05)
    return say("먼저 구간을 잡아 주세요.", true);
  if (P.playing) P.pause();
  P.seek(sel.a);
  P.play(sel.b);
};
function setDraw(on) {
  drawing = on;
  $("boxlay").classList.toggle("on", on);
  $("drawb").setAttribute("aria-pressed", on);
  $("drawb").textContent = on
    ? "화면을 끌어 그려 주세요"
    : box
      ? "네모 다시 그리기"
      : "화면에 네모 그리기";
}
$("drawb").onclick = () => {
  if (P.playing) P.pause();
  setDraw(!drawing);
  if (drawing && PHONE) scrollTo({ top: 0, behavior: "smooth" });
};
function showBox(b) {
  $("box").hidden = !b;
  if (b)
    Object.assign($("box").style, {
      left: b.x * 100 + "%",
      top: b.y * 100 + "%",
      width: b.w * 100 + "%",
      height: b.h * 100 + "%",
    });
}
{
  const B = $("boxlay");
  let s = null;
  const at = (e) => {
    const r = B.getBoundingClientRect();
    return [
      clamp((e.clientX - r.left) / r.width, 0, 1),
      clamp((e.clientY - r.top) / r.height, 0, 1),
    ];
  };
  B.onpointerdown = (e) => {
    if (!drawing) return;
    e.preventDefault();
    B.setPointerCapture(e.pointerId);
    s = at(e);
  };
  B.onpointermove = (e) => {
    if (!s) return;
    const q = at(e);
    showBox({
      x: Math.min(s[0], q[0]),
      y: Math.min(s[1], q[1]),
      w: Math.abs(s[0] - q[0]),
      h: Math.abs(s[1] - q[1]),
    });
  };
  B.onpointerup = (e) => {
    if (!s) return;
    const q = at(e),
      b = {
        x: Math.min(s[0], q[0]),
        y: Math.min(s[1], q[1]),
        w: Math.abs(s[0] - q[0]),
        h: Math.abs(s[1] - q[1]),
      };
    s = null;
    if (b.w < 0.01 || b.h < 0.01) {
      showBox(box);
      return;
    }
    box = b;
    boxAt = P.t;
    showBox(b);
    setDraw(false);
    if (!sel || P.t < sel.a || P.t > sel.b) setSel(P.t, P.t);
    else setSel(sel.a, sel.b);
  };
}
// ---------- 지시
function noteState(n) {
  return n.상태;
}
function notePos(n) {
  const a = n.장면[0],
    z = n.장면[n.장면.length - 1],
    A = L.at.get(a.id),
    Z = L.at.get(z.id);
  if (!A && !Z) return null;
  if (
    D.project.edition >= 22 &&
    A &&
    A === Z &&
    a.원본 === A.s.src &&
    a.원본시작 != null &&
    A.s.type === "video"
  ) {
    const pos = (v) =>
      clamp(A.t0 + (v - A.s.in) / (A.s.speed || 1) - A.front, A.t0, A.t1);
    return { a: pos(a.원본시작), b: pos(z.원본끝 ?? a.원본시작) };
  }
  const s = A ? Math.min(A.t1, A.t0 + a.장면안시작) : Z.t0,
    e = Z ? Math.min(Z.t1, Z.t0 + z.장면안끝) : A.t1;
  return { a: s, b: Math.max(s, e) };
}
$("save").onclick = async () => {
  if (saving) return;
  const t = $("text").value.trim();
  if (!t) {
    say("지시 내용을 적어 주세요.", true);
    $("text").focus();
    return;
  }
  if (!sel) {
    setSel(P.t, P.t);
  }
  saving = true;
  $("save").disabled = true;
  $("save").textContent = "저장하는 중";
  key = key || Math.random().toString(36).slice(2) + Date.now();
  try {
    const S = { ...sel },
      B = box && { ...box },
      at =
        B && boxAt !== null && boxAt >= S.a - 0.05 && boxAt <= S.b + 0.05
          ? boxAt
          : S.a,
      back = P.t;
    await P.settle(at);
    const shot = P.shot(B);
    P.seek(back);
    const sc = [];
    for (const x of L.on) {
      const a = Math.max(S.a, x.t0),
        b = Math.min(S.b, x.t1);
      if (b - a > 0.02)
        sc.push({
          id: x.id,
          from: +(a - x.t0).toFixed(3),
          to: +(b - x.t0).toFixed(3),
        });
    }
    if (!sc.length) {
      const w = P.where(S.a);
      sc.push({ id: w.id, from: w.off, to: w.off });
    }
    const j = await api("/api/note", {
      do: "add",
      stamp: D.media.stamp,
      rev: D.edits.rev,
      key,
      text: t,
      start: S.a,
      end: S.b,
      box: B,
      box_at: B ? at : null,
      scenes: sc,
      shot,
    });
    D.notes = j.notes;
    key = null;
    $("text").value = "";
    sessionStorage.removeItem("draft");
    clearSel();
    drawTl();
    drawNotes();
    say("저장했습니다.");
  } catch (e) {
    say(
      "저장하지 못했습니다. 글은 그대로 있으니 다시 눌러 주세요. " + e.message,
      true,
    );
    keep();
  } finally {
    saving = false;
    $("save").disabled = !!D.old;
    $("save").textContent = "지시 저장";
  }
};
$("text").oninput = keep;
function goNote(n) {
  const x = D.notes.items.find((i) => i.번호 === n);
  if (!x) return;
  const r = notePos(x);
  if (!r)
    return say("이 지시가 걸린 장면은 지금 꺼져 있거나 빠져 있습니다.", true);
  if (P.playing) P.pause();
  P.seek(r.a);
  const [a, b] = W();
  if (r.a < a || r.b > b) view(r.a - (b - a) * 0.2, r.a + (b - a) * 0.8);
  showBox(x.네모);
  setTimeout(() => {
    if (!box) showBox(null);
  }, 4000);
  if (PHONE) scrollTo({ top: 0, behavior: "smooth" });
}
function drawNotes() {
  const O = $("list");
  if (editing !== null && O.querySelector("textarea")) return;
  const I = D.notes.items
    .slice()
    .map((n) => ({ n, r: notePos(n) }))
    .sort((a, b) => (a.r?.a ?? 1e9) - (b.r?.a ?? 1e9));
  $("cnt").textContent = I.length ? I.length + "개" : "";
  if (!I.length) {
    O.replaceChildren(
      el(
        "li",
        "empty",
        "아직 없습니다. 구간을 잡고 적어 주시면 여기에 모입니다.",
      ),
    );
    return;
  }
  O.replaceChildren(
    ...I.map(({ n, r }) => {
      const li = el("li"),
        b = el("button", "nt"),
        d = el("div"),
        h = el(
          "b",
          "",
          `${n.번호}번 · ${r ? tm(r.a) + (n.한순간 ? "" : " ~ " + tm(r.b)) : "빠진 장면"}`,
        );
      h.append(el("span", "st " + n.상태.split(" ")[0], noteState(n)));
      if (n.화면) {
        const i = el("img");
        i.src = "/shot/" + encodeURIComponent(n.화면);
        i.alt = "";
        i.loading = "lazy";
        b.append(i);
      }
      d.append(h, el("p", "", n.글));
      b.append(d);
      b.onclick = () => goNote(n.번호);
      li.append(b);
      if (D.old) return li;
      const w = el("div", "row"),
        e = el("button", "", "고치기"),
        x = el("button", "", "지우기");
      e.onclick = () => {
        editing = n.번호;
        const a = el("textarea");
        a.value = n.글;
        a.rows = 3;
        const y = el("button", "main", "고친 글 저장"),
          c = el("button", "quiet", "그만두기");
        w.replaceChildren(y, c);
        li.insertBefore(a, w);
        a.focus();
        c.onclick = () => {
          editing = null;
          O.replaceChildren();
          drawNotes();
        };
        y.onclick = async () => {
          try {
            const j = await api("/api/note", {
              do: "edit",
              n: n.번호,
              text: a.value,
            });
            editing = null;
            D.notes = j.notes;
            O.replaceChildren();
            drawTl();
            drawNotes();
            say("고쳤습니다.");
          } catch (q) {
            say(q.message, true);
          }
        };
      };
      let armed = 0;
      x.onclick = async () => {
        if (!armed) {
          armed = 1;
          x.textContent = "정말 지우기";
          x.setAttribute("aria-pressed", "true");
          setTimeout(() => {
            armed = 0;
            x.textContent = "지우기";
            x.removeAttribute("aria-pressed");
          }, 3500);
          return;
        }
        try {
          const j = await api("/api/note", { do: "del", n: n.번호 });
          D.notes = j.notes;
          drawTl();
          drawNotes();
          say("지웠습니다.");
        } catch (q) {
          say(q.message, true);
        }
      };
      w.append(e, x);
      li.append(w);
      return li;
    }),
  );
}
// ---------- 장면 바로 고치기
$("cut-open").onclick = () => CutEditor.open(shown);
let shown = null;
function showScene(x) {
  shown = x.id;
  $("cut-open").hidden = !!D.old || !D.media.sources?.[shown] || !!x.off;
  const y = L.all.find((q) => q.id === x.id);
  $("sc-name").textContent =
    `${label(y)} · ${y.dur.toFixed(1)}초` + (y.off ? " · 꺼짐" : "");
  $("sc-src").textContent = y.s.src
    ? y.s.src.split("/").pop() +
      (y.s.type === "video"
        ? ` · 원본 ${tm(y.s.in + (D.media.sources?.[shown]?.offset || 0) + y.front * (y.s.speed || 1))}부터` +
          ((y.s.speed || 1) < 1 ? " · 느리게" : "")
        : " · 사진")
    : y.id;
  const c = y.s.type === "cel";
  $("sc-off").textContent = y.off ? "장면 켜기" : "장면 끄기";
  $("ev-off").hidden = c;
  $("look").hidden = c;
  $("look").textContent =
    y.look === "cel" ? "실제 화면으로 보기" : "셀 느낌으로 보기";
  offs();
}
function offs() {
  let b = $("offs");
  const O = L.all.filter((x) => x.off);
  if (!b) {
    b = el("div", "row");
    b.id = "offs";
    $("scene").append(b);
  }
  b.replaceChildren(
    ...(O.length
      ? [
          el("small", "", "꺼 둔 장면(누르면 켜짐)"),
          ...O.map((x) => {
            const k = el("button", "", label(x) + " " + x.id.split("-").pop());
            k.disabled = D.old;
            k.onclick = () =>
              edit(
                (s) => {
                  delete s.scenes[x.id].off;
                },
                "켜기",
                x.id,
              );
            return k;
          }),
        ]
      : []),
  );
}
let ebusy = false;
async function edit(f, what, focus) {
  if (ebusy || D.old) return;
  ebusy = true;
  const n = {
    scenes: structuredClone(D.edits.scenes),
    order: D.edits.order && [...D.edits.order],
  };
  f(n);
  try {
    const j = await api("/ph/cut", {
      rev: D.edits.rev,
      stamp: D.media.stamp,
      what,
      ...n,
    });
    if (j.conflict && !j.edits) {
      await loadAll();
      say("새로 불러왔습니다. 다시 눌러 주세요.", true);
      ebusy = false;
      return;
    }
    D.edits = j.edits;
    if (j.conflict)
      say(
        "다른 창에서 먼저 고친 것이 있어 새로 불러왔습니다. 다시 눌러 주세요.",
        true,
      );
    relayout(true);
    const x = L.all.find((q) => q.id === (focus || shown));
    if (x) {
      pick = x.id;
      showScene(x);
      mark();
    }
    lock();
  } catch (e) {
    say(e.message, true);
  }
  ebusy = false;
}
const upd = (s, id, o) => {
  s.scenes[id] = { ...s.scenes[id], ...o };
};
$("sc-off").onclick = () => {
  const y = L.all.find((q) => q.id === shown);
  if (!y.off && L.on.length < 2) return say("한 장면 이상 남겨 주세요.", true);
  edit((s) => upd(s, shown, { off: !y.off }), "끄기·켜기");
};
$("ev-off").onclick = () => {
  const e = L.all.find((q) => q.id === shown).s.event;
  edit((s) => {
    for (const x of L.all) if (x.s.event === e) upd(s, x.id, { off: true });
  }, "행사 끄기");
};
$("look").onclick = () => {
  const y = L.all.find((q) => q.id === shown);
  edit(
    (s) => upd(s, shown, { look: y.look === "cel" ? "real" : "cel" }),
    "느낌",
  );
};
const move = (d) =>
  edit((s) => {
    const o = L.all.map((x) => x.id),
      i = o.indexOf(shown);
    let j = i + d;
    while (L.all[j]?.off) j += d;
    if (j < 0 || j >= o.length) return;
    [o[i], o[j]] = [o[j], o[i]];
    s.order = o;
  }, "순서");
$("mv-l").onclick = () => move(-1);
$("mv-r").onclick = () => move(1);
for (const b of document.querySelectorAll("[data-trim]"))
  b.onclick = () => {
    const [k, v] = b.dataset.trim.split(","),
      y = L.all.find((q) => q.id === shown);
    if (+v > 0 && y.dur < 0.5) return say("더 줄일 수 없습니다.", true);
    edit((s) => upd(s, shown, { [k]: +((y[k] || 0) + +v).toFixed(2) }), "길이");
  };
$("undo").onclick = async () => {
  try {
    const j = await api("/api/undo", {
      rev: D.edits.rev,
      stamp: D.media.stamp,
    });
    D.edits = j.edits;
    relayout(true);
    const x = L.all.find((q) => q.id === shown);
    if (x) showScene(x);
    lock();
    say("바로 앞의 고침을 되돌렸습니다.");
  } catch (e) {
    say(e.message, true);
  }
};
// ---------- 쓰지 않은 장면
let SP = null;
$("sp-b").onclick = async () => {
  try {
    SP = await api("/api/spare");
  } catch (e) {
    return say(e.message, true);
  }
  const s = $("sp-ev"),
    used = new Set(D.project.scenes.map((x) => (x.id || "").split("/").pop())),
    E = D.project.events.filter((e) => SP[e.id]),
    ids = new Set(E.map((e) => e.id));
  for (const k in SP)
    if (!ids.has(k) && k.startsWith("확인할 행사"))
      E.push({ id: k, date: "", month: "", name: k });
  for (const k in SP) SP[k] = SP[k].filter((x) => !used.has(x.id));
  s.replaceChildren(
    ...E.map((e) => {
      const o = el("option", "", `${e.name} (${SP[e.id].length}개)`);
      o.value = e.id;
      return o;
    }),
  );
  const c = L.all.find((q) => q.id === shown)?.s.event;
  if (SP[c]) s.value = c;
  spGrid();
  $("spare").showModal();
};
function spGrid() {
  const ev = $("sp-ev").value;
  $("sp-grid").replaceChildren(
    ...(SP[ev] || []).map((x) => {
      const b = el("button"),
        i = el("img");
      i.loading = "lazy";
      i.src = "/m/" + x.thumb;
      i.alt = "";
      b.append(i, el("span", "", x.kind + " · " + (x.desc || x.name)));
      if (x.note) b.append(el("span", "w", " " + x.note));
      b.onclick = () => {
        const t = $("text");
        t.value =
          (t.value ? t.value.trimEnd() + "\n" : "") +
          `「${x.name}」(${x.kind}) 장면을 넣어 주세요.`;
        if (!sel) {
          const a = L.on.filter((q) => q.s.event === ev);
          if (a.length) {
            P.seek(a[0].t0);
            setSel(a[0].t0, a[a.length - 1].t1);
          }
        }
        keep();
        $("spare").close();
        $("compose").scrollIntoView({ block: "start" });
        say("지시 칸에 적었습니다. 덧붙일 말을 쓰고 저장해 주세요.");
      };
      return b;
    }),
  );
}
$("sp-ev").onchange = spGrid;
$("sp-x").onclick = () => $("spare").close();
// ---------- 판 변경 확인
$("ver").onchange = (e) => {
  const v = +e.target.value;
  loadAll(v === D.state.version ? 0 : v);
};
setInterval(async () => {
  if (!D || !$("pk").hidden || document.hidden || saving || ebusy) return;
  try {
    const s = await api("/api/state");
    if (!D.old && s.version !== D.state.version) {
      bar("새 판이 있습니다.", "새 판 보기", () => loadAll());
      return;
    }
    if (s.notes !== D.notes.rev || s.edits !== D.edits.rev) {
      if (P.playing || D.old) return;
      await loadAll();
    }
  } catch (e) {}
}, 5000);
$("help-b").onclick = () => $("help").showModal();
$("help-x").onclick = () => {
  $("help").close();
  sessionStorage.setItem("seen", "1");
};
if (!sessionStorage.getItem("seen")) $("help").showModal();
addEventListener("resize", () =>
  setTimeout(() => {
    geo();
    place();
  }, 150),
);
(async () => {
  try {
    await loadAll();
  } catch (e) {
    return say("불러오지 못했습니다. 새로고침해 주세요. " + e.message, true);
  }
  try {
    const d = JSON.parse(sessionStorage.getItem("draft") || "null");
    if (d?.t) {
      $("text").value = d.t;
      if (d.sel) {
        box = d.box;
        boxAt = d.boxAt;
        setSel(d.sel.a, d.sel.b);
      }
    }
  } catch (e) {}
})();

$("events").onclick = () => PK.list();
