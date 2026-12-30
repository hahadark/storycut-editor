(() => {
  const B = $("tlbox"),
    css = document.createElement("style");
  css.textContent = `
.e22{position:absolute;top:0;bottom:0;width:min(26%,14px);z-index:4;cursor:ew-resize;touch-action:none;background:#09282fbb;color:white;display:grid;place-items:center;font:bold 13px sans-serif;border-inline:1px solid #80ebd8;overflow:hidden}
.e22:hover,.e22:active{color:#071c23;background:#9ef3ce}
#dock22{position:fixed;bottom:10px;left:50%;transform:translateX(-50%);z-index:2222;background:#15252e;color:white;padding:12px;border:1px solid #72c8b0;border-radius:12px;box-shadow:0 6px 35px #0007;width:min(480px,94vw);max-height:46vh;overflow:auto;box-sizing:border-box;font-size:14px}
#dock22 label{display:grid;grid-template-columns:55px 1fr 55px;gap:8px;align-items:center;margin:6px 0}#dock22 input{width:100%;accent-color:#8ee6c4}
#dock22 button{padding:6px 9px;margin:3px 2px;font-size:13px}#dock22 b{display:block;margin:3px}#dock22 output{font-variant-numeric:tabular-nums;color:#97ebcd}
#ghost22{position:absolute;z-index:8;pointer-events:none;height:35px;box-sizing:border-box;border:3px solid #ffca57;background:#ffca5733}
#dock22 canvas{width:125px;float:right;border-radius:4px;margin-left:5px}
#dock22 .act{background:#a9efcf;color:#092329}#dock22 [disabled]{opacity:.5}
@media(pointer:coarse){.e22{width:min(30%,23px)}}
`;
  document.head.append(css);
  const dock = document.createElement("div"),
    ghost = document.createElement("div");
  dock.id = "dock22";
  ghost.id = "ghost22";
  document.body.append(dock);
  B.append(ghost);
  dock.hidden = ghost.hidden = true;
  let st = null,
    drag = null;
  window.edges22 = () => {
    if (!tl || !L || D.old) return;
    for (const x of L.on) {
      let el = tl.itemSet.items["s:" + x.id]?.dom?.box;
      if (!el || el.querySelector(".e22")) continue;
      for (const side of ["front", "back"]) {
        let h = document.createElement("span");
        h.dataset.sid = x.id;
        h.dataset.side = side;
        h.className = "e22";
        h.style[side === "front" ? "left" : "right"] = "0";
        h.title =
          (side === "front" ? "시작" : "끝") + " 드래그 · 짧게 눌러 정밀 조절";
        h.textContent = "Ⅱ";
        el.append(h);
      }
    }
  };
  const obs = new MutationObserver(() => window.edges22());
  obs.observe($("tl"), { childList: true, subtree: true });
  if (typeof L !== "undefined" && L) edges22();
  function close() {
    if (!st) return;
    P.pause();
    const t = st.time;
    st = drag = null;
    dock.hidden = ghost.hidden = true;
    P.set(L, false);
    P.seek(t);
  }
  function open(x, side) {
    close();
    if (!x || x.off || D.old || ebusy) return;
    P.pause();
    geo();
    st = {
      x,
      side,
      time: P.t,
      rev: D.edits.rev,
      layout: L,
      changes: {},
      delta: 0,
    };
    dock.hidden = false;
    dock.style.bottom =
      (B.getBoundingClientRect().top > innerHeight * 0.45
        ? Math.min(
            innerHeight * 0.5,
            Math.round(innerHeight - B.getBoundingClientRect().top + 6),
          )
        : 8) + "px";
    dock.innerHTML =
      '<canvas width="320" height="180"></canvas><b></b><output></output><div id="controls22"></div><div style="clear:both"><button id="apply22" class="act">적용하고 저장</button><button id="cancel22">취소</button><button id="reset22">원래값</button><button id="play22">▶ 미리보기</button></div>';
    $("cancel22").onclick = close;
    $("reset22").onclick = () =>
      side ? change(-x[side]) : populate(defaults(x));
    $("play22").onclick = () => {
      if (!st) return;
      P.pause();
      P.seek(x.t0);
      P.play(st.preview.t1);
    };
    $("apply22").onclick = async () => {
      if (!st) return;
      let { changes, rev, layout } = st;
      if (
        st.preview.motion &&
        JSON.stringify(st.preview.motion) === JSON.stringify(defaults(x))
      )
        changes.motion = null;
      close();
      if (layout !== L || rev !== D.edits.rev)
        return say("변경이 있어 다시 선택해 주세요.", true);
      await edit(
        (s) => upd(s, x.id, changes),
        side ? "양끝 길이" : "확대·축소 효과",
        x.id,
      );
      let y = L.at.get(x.id);
      if (y) P.seek(y.t0 + Math.min(0.45, y.dur / 2));
    };
    dock.querySelector("b").textContent =
      x.s.src +
      " · " +
      (side ? (side === "front" ? "시작" : "끝") : "확대·축소");
    if (side) {
      const c = $("controls22");
      for (const n of [-30, -1, 1, 30]) {
        let b = document.createElement("button");
        b.textContent =
          (n > 0 ? "+" : "−") + (Math.abs(n) == 30 ? "1초" : "1프레임");
        b.onclick = () => change(st.delta + n / 30);
        c.append(b);
      }
      let b = document.createElement("button");
      b.textContent = "효과 조절";
      b.onclick = () => open(x, null);
      c.append(b);
      change(0);
    } else populate(x.motion || defaults(x));
    function thumb() {
      if (st?.x !== x || st.side !== side) return;
      const c = dock.querySelector("canvas");
      c.getContext("2d").drawImage(P.c, 0, 0, 320, 180);
      requestAnimationFrame(thumb);
    }
    thumb();
  }
  function defaults(x) {
    if (x.s.motion) return x.s.motion;
    let k = x.s.type === "photo" ? 1.045 : 1;
    return { a: x.s.move > 0 ? 1 : k, b: x.s.move > 0 ? k : 1, x: 0.5, y: 0.5 };
  }
  function preview(changes, u) {
    P.pause();
    st.changes = changes;
    const { x } = st;
    let ed = { ...D.edits, scenes: { ...D.edits.scenes } };
    upd(ed, x.id, changes);
    let next = buildLayout(D.project, ed, D.media),
      y = (st.preview = next.at.get(x.id));
    if (u === 0) y.s = { ...y.s, trans: 0 };
    P.set(next, false);
    P.seek(y.t0 + u * Math.max(0, y.dur - 1 / 30));
    P.prefetch();
    return y;
  }
  function change(delta) {
    const { side, x } = st,
      s = x.s,
      k = s.speed || 1,
      o = s.original || D.media.sources[x.id],
      a = s.in + (o?.offset || 0),
      [lo, hi] = s.bounds || [0, o?.total ?? x.m.total],
      other = x[side === "front" ? "back" : "front"];
    const min =
      s.type === "video"
        ? side === "front"
          ? (lo - a) / k
          : s.dur - (hi - a) / k
        : s.dur - other - 600;
    const v = clamp(x[side] + delta, min, s.dur - other - 0.3);
    st.delta = v - x[side];
    const y = preview({ [side]: v }, side === "front" ? 0 : 1);
    let r = tl.itemSet.items["s:" + x.id]?.dom?.box?.getBoundingClientRect();
    if (r) {
      ghost.hidden = false;
      ghost.style.top = r.top - B.getBoundingClientRect().top + "px";
      ghost.style.left = xOf(side === "front" ? x.t1 - y.dur : x.t0) + "px";
      ghost.style.width = Math.max(2, xOf(y.dur) - xOf(0)) + "px";
    }
    dock.querySelector("output").textContent =
      x.dur.toFixed(2) +
      " → " +
      y.dur.toFixed(2) +
      "초 · 전체 " +
      tm(P.L.T) +
      (o
        ? " · 원본 " +
          (a + y.front * k).toFixed(2) +
          "–" +
          (a + (s.dur - y.back) * k).toFixed(2)
        : "");
  }
  function populate(m) {
    const c = $("controls22");
    c.replaceChildren();
    let fields = {};
    for (const [name, a, b] of [
      ["끄기", 1, 1],
      ["확대", 1, Math.max(m.a, m.b, 1.045)],
      ["축소", Math.max(m.a, m.b, 1.045), 1],
    ]) {
      const btn = document.createElement("button");
      btn.textContent = name;
      btn.onclick = () => populate({ ...st.changes.motion, a, b });
      c.append(btn);
    }
    function draw(k) {
      let val = {};
      for (let [key, input] of Object.entries(fields)) {
        val[key] = +input.value / 100;
        input.nextSibling.textContent = +input.value + "%";
      }
      preview(
        { motion: val },
        k === "a" ? 0 : k === "b" ? 1 : val.a > val.b ? 0 : 1,
      );
      dock.querySelector("output").textContent =
        val.a === val.b
          ? val.a === 1
            ? "효과 꺼짐"
            : "고정 배율"
          : val.a < val.b
            ? "확대"
            : "축소";
    }
    for (const [k, n] of Object.entries({
      a: "시작",
      b: "끝",
      x: "좌우",
      y: "상하",
    })) {
      const l = document.createElement("label");
      l.innerHTML =
        n +
        '<input type="range" min="' +
        ("ab".includes(k) ? 100 : 0) +
        '" max="' +
        ("ab".includes(k) ? 300 : 100) +
        '" step=".5"><output></output>';
      c.append(l);
      const i = (fields[k] = l.querySelector("input"));
      i.value = m[k] * 100;
      i.oninput = () => draw(k);
    }
    draw();
  }
  $("move22").onclick = () => open(L.at.get(shown) || P.where(P.t).x, null);
  addEventListener(
    "pointerdown",
    (e) => {
      let h = e.target.closest?.(".e22");
      if (!h || e.button || D.old || drag) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      const x = L.at.get(h.dataset.sid);
      open(x, h.dataset.side);
      if (!st) return;
      B.setPointerCapture(e.pointerId);
      drag = { x: e.clientX, id: e.pointerId, scale: (W()[1] - W()[0]) / G.w };
    },
    true,
  );
  for (const type of ["pointermove", "pointerup", "pointercancel"])
    addEventListener(
      type,
      (e) => {
        if (!drag || e.pointerId !== drag.id) return;
        e.stopImmediatePropagation();
        e.preventDefault();
        if (type === "pointercancel") return close();
        let d =
          (Math.round((e.clientX - drag.x) * drag.scale * 30) / 30) *
          (st.side === "front" ? 1 : -1);
        if (d !== st.delta) change(d);
        if (type === "pointerup") {
          drag = null;
          if ((st.x.dur * G.w) / (W()[1] - W()[0]) < 40)
            view(st.x.t0 - 0.7, st.x.t1 + 0.7);
        }
      },
      true,
    );
  addEventListener(
    "keydown",
    (e) => {
      if (st && e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        close();
      }
    },
    true,
  );
})();
