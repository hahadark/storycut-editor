"use strict";
const CutEditor = (() => {
  const dialog = $("cut-dialog"),
    v = $("cut-video"),
    save = $("cut-save"),
    play = $("cut-play"),
    err = $("cut-error");
  let state = null,
    timer,
    stopAt = null,
    frame;
  const input = (k) => $("cut-" + k),
    value = (k) => input(k).valueAsNumber;
  const fmt = (n) => Number(n.toFixed(5)) + "초";
  const seek = input("seek"),
    preview = input("result"),
    ctx = preview.getContext("2d");
  function defaults(s) {
    if (s.frame) return { ...s.frame };
    if (s.vert != null)
      return { mode: "fit", zoom: 1 / (1 - s.vert), x: 0.5, y: 1 };
    return {
      mode: "fill",
      zoom: s.stab ? 1088 / 960 : 1,
      x: 0.5,
      y:
        s.vcrop == null
          ? 0.5
          : Math.min(1, s.vcrop / (1 - ((9 / 16) * 9) / 16)),
    };
  }
  function initFrame() {
    state.initial = D.edits.scenes[state.x.id]?.frame || defaults(state.x.s);
    setFrame(state.initial);
  }
  function readFrame() {
    return {
      mode: input("mode").value,
      zoom: value("zoom"),
      x: value("x"),
      y: value("y"),
    };
  }
  function setFrame(f) {
    for (const k of ["mode", "zoom", "x", "y"]) input(k).value = f[k];
    paint();
  }
  function changed() {
    return ["mode", "zoom", "x", "y"].some(
      (k) =>
        Math.abs(readFrame()[k] - state.initial[k]) > 0.0005 ||
        (k === "mode" && readFrame().mode !== state.initial.mode),
    );
  }
  function paint() {
    if (!state) return;
    const f = readFrame(),
      tot = state.r.total;
    seek.value = v.currentTime || 0;
    input("clock").textContent = tm(+seek.value) + " / " + tm(tot);
    input("factor").textContent = Math.round(f.zoom * 100) + "%";
    const l = (value("a") / tot) * 100,
      r = (value("z") / tot) * 100;
    input("track").style.background =
      "linear-gradient(to right,#535c63 " +
      l +
      "%,#ffd077 " +
      l +
      "% " +
      r +
      "%,#535c63 " +
      r +
      "%)";
    if (v.readyState >= 2 && v.videoWidth) {
      renderOriginal(ctx, v, f);
      let [x, y, w, h] = videoBox(
        preview.width,
        preview.height,
        v.videoWidth,
        v.videoHeight,
        f,
      );
      input("area").textContent =
        "원본 표시 폭 " +
        Math.round(100 * Math.min(1, preview.width / w)) +
        "% · 높이 " +
        Math.round(100 * Math.min(1, preview.height / h)) +
        "% · 좌우 여백 합계 " +
        Math.round(100 * Math.max(0, 1 - w / preview.width)) +
        "%";
    }
  }
  let raf = 0;
  function tick() {
    paint();
    if (!v.paused && state) raf = requestAnimationFrame(tick);
  }
  v.onplay = () => {
    cancelAnimationFrame(raf);
    tick();
  };
  for (const k of ["seeked", "loadeddata", "timeupdate", "pause"])
    v.addEventListener(k, paint);
  seek.oninput = () => {
    if (!state.ready) return;
    stop();
    v.currentTime = value("seek");
    paint();
  };
  input("toggle").onclick = () => {
    if (!v.paused) stop();
    else {
      stopAt = null;
      v.playbackRate = 1;
      v.play().catch(() => {});
    }
  };
  for (const k of ["zoom", "x", "y", "mode"])
    input(k).oninput = () => {
      if (k === "mode")
        setFrame({ mode: input("mode").value, x: 0.5, y: 0.5, zoom: 1 });
      update();
    };
  input("whole").onclick = () => {
    setFrame({ mode: "fit", x: 0.5, y: 0.5, zoom: 1 });
    update();
  };
  let drag;
  preview.onpointerdown = (e) => {
    if (!state.ready) return;
    const b = preview.getBoundingClientRect(),
      f = readFrame(),
      [, , w, h] = videoBox(b.width, b.height, v.videoWidth, v.videoHeight, f);
    drag = { f, dx: b.width - w, dy: b.height - h, x: e.clientX, y: e.clientY };
    preview.setPointerCapture(e.pointerId);
  };
  preview.onpointermove = (e) => {
    if (!drag || !preview.hasPointerCapture(e.pointerId)) return;
    for (const k of ["x", "y"])
      if (Math.abs(drag["d" + k]) > 1)
        input(k).value = clamp(
          drag.f[k] +
            ((k === "x" ? e.clientX : e.clientY) - drag[k]) / drag["d" + k],
          0,
          1,
        );
    update();
  };
  preview.onlostpointercapture = () => (drag = null);
  input("undo").onclick = async () => {
    dialog.close();
    await $("undo").onclick();
  };
  input("gallery").onclick = () => {
    if ($("pk-big").open) $("pk-big").close();
    const s = state;
    dialog.close();
    if (s.r.event) PK.event(s.r.event, false, s.x.id);
  };

  function stop() {
    cancelAnimationFrame(frame);
    stopAt = null;
    v.pause();
  }
  function follow() {
    if (stopAt == null) return;
    if (v.currentTime >= stopAt) {
      stop();
      return;
    }
    frame = requestAnimationFrame(follow);
  }
  function update() {
    const { r, x, speed, ready } = state,
      a = value("a"),
      z = value("z"),
      d = (z - a) / speed;
    const valid =
      a >= (x.s.bounds?.[0] ?? 0) &&
      z <= (x.s.bounds?.[1] ?? r.total) &&
      a < z &&
      d >= 0.3 - 1e-8;
    const dur = Math.round(d * 30) / 30,
      diff = dur - x.dur;
    input("ar").max = state.r.total;
    input("zr").max = state.r.total;
    $("cut-effect").textContent = valid
      ? "장면 " +
        fmt(x.dur) +
        " → " +
        fmt(dur) +
        " · 전체 " +
        tm(L.T) +
        " → " +
        tm(L.T + diff) +
        " · 이후 장면 " +
        (Math.abs(diff) < 0.001
          ? "변동 없음"
          : fmt(Math.abs(diff)) + (diff > 0 ? " 뒤로" : " 앞으로"))
      : "시작과 끝을 원본 안에서 순서대로 지정하세요. 재생 길이는 최소 0.3초입니다.";
    save.disabled = play.disabled = !valid || !ready || state.busy;
    paint();
    save.disabled ||=
      !changed() &&
      Math.abs(a - state.a) < 1e-7 &&
      Math.abs(z - state.z) < 1e-7;
  }
  function set(k, t) {
    input(k).value = +t.toFixed(7);
    input(k + "r").value = t;
  }
  function reset() {
    stop();
    initFrame();
    for (const k of ["a", "z"]) set(k, state[k]);
    if (state.ready) v.currentTime = state.a;
    update();
  }
  for (const k of ["a", "z"]) {
    const move = (t) => {
      stop();
      if (state.ready && Number.isFinite(t))
        v.currentTime = clamp(t, 0, state.r.total);
      update();
    };
    input(k).oninput = () => {
      input(k + "r").value = value(k);
      move(value(k));
    };
    input(k + "r").oninput = () => {
      set(k, Math.min(state.r.total, value(k + "r")));
      move(value(k));
    };
    input("set-" + k).onclick = () => {
      if (state.ready) {
        set(k, Math.min(v.currentTime, state.r.total));
        move(value(k));
      }
    };
  }
  $("cut-reset").onclick = reset;
  play.onclick = () => {
    stop();
    v.currentTime = value("a");
    v.playbackRate = state.speed;
    stopAt = value("z");
    v.play().catch(() => (err.textContent = "재생 버튼을 다시 눌러 주세요."));
    follow();
  };
  v.addEventListener("pause", () => {
    if (!v.seeking && v.paused) {
      stopAt = null;
      cancelAnimationFrame(frame);
    }
  });
  $("cut-cancel").onclick = () => dialog.close();
  dialog.oncancel = (e) => {
    if (state?.busy) e.preventDefault();
  };
  dialog.onclose = () => {
    clearTimeout(timer);
    stop();
    state = null;
    v.onloadedmetadata = v.onerror = null;
    v.removeAttribute("src");
    v.load();
  };
  dialog.addEventListener("keydown", (e) => e.stopPropagation());
  function open(id) {
    const x = L.at.get(id),
      r = { ...D.media.sources?.[id] };
    if (!r.id) return;
    if (x?.s.bounds) r.total = x.s.bounds[1];
    if (!x || !r || D.old || ebusy || dialog.open) return;
    P.pause();
    $("pk-bs")?.querySelector("video")?.pause();
    const speed = x.s.speed || 1,
      base = x.s.in + r.offset;
    const s = (state = {
      x,
      r,
      speed,
      rev: D.edits.rev,
      stamp: D.media.stamp,
      a: Math.max(0, base + x.front * speed),
      z: Math.min(r.total, base + (x.s.dur - x.back) * speed),
    });
    $("cut-info").textContent =
      r.name +
      " · 원본 전체 " +
      fmt(r.total) +
      " · " +
      speed +
      "배속 · 현재 " +
      fmt(s.a) +
      " ~ " +
      fmt(s.z) +
      " · 입력 단위 초" +
      (x.s.bounds ? " · 허용 " + x.s.bounds.join(" ~ ") + "초" : "");
    for (const k of ["a", "z", "ar", "zr"]) input(k).max = r.total;
    seek.max = r.total;
    input("undo").disabled = !D.edits.undo;
    input("gallery").hidden = !r.event;
    ctx.clearRect(0, 0, 960, 540);
    err.textContent = "원본 미리보기를 준비하고 있습니다.";
    reset();
    dialog.showModal();
    const url = r.file ? "/m/" + r.file : "/ph/v/" + r.id;
    async function load() {
      try {
        const q = await fetch(url, { headers: { Range: "bytes=0-1" } });
        if (state !== s) return;
        if (q.status === 425) {
          timer = setTimeout(load, 2200);
          return;
        }
        if (!q.ok) throw Error();
        v.onloadedmetadata = () => {
          if (state !== s) return;
          s.ready = true;
          v.currentTime = s.a;
          v.playbackRate = speed;
          err.textContent =
            "원본 소리로 미리 봅니다. 저장하면 이 장면만 바뀝니다.";
          update();
        };
        v.onerror = () => {
          if (state === s) {
            s.ready = false;
            update();
            err.textContent = "영상을 재생할 수 없습니다.";
          }
        };
        v.src = url;
      } catch {
        if (state === s)
          err.textContent =
            "원본을 불러오지 못했습니다. 닫고 다시 열어 주세요.";
      }
    }
    load();
  }
  save.onclick = async () => {
    const s = state;
    if (!s || save.disabled || ebusy) return;
    stop();
    ebusy = s.busy = true;
    input("undo").disabled = input("gallery").disabled = true;
    $("cut-cancel").disabled = true;
    update();
    try {
      const j = await api("/ph/cut", {
        rev: s.rev,
        stamp: s.stamp,
        sid: s.x.id,
        source: s.r.id,
        a: value("a"),
        z: value("z"),
        frame:
          changed() || D.edits.scenes[s.x.id]?.frame || s.x.s.frame
            ? readFrame()
            : undefined,
      });
      if (j.conflict) {
        err.textContent =
          "다른 편집이 먼저 저장됐습니다. 취소 후 새로고침해 주세요.";
        return;
      }
      D.edits = j.edits;
      relayout(true);
      const x = L.at.get(s.x.id);
      P.seek(x.t0);
      pick = x.id;
      showScene(x);
      mark();
      lock();
      dialog.close();
      if ($("pk-big").open) $("pk-big").close();
      if (s.r.event && !$("pk").hidden) PK.event(s.r.event, false, x.id);
      say("구간과 구도를 저장했습니다. 이 장면에서 되돌릴 수 있습니다.");
    } catch (e) {
      err.textContent = e.message;
    } finally {
      ebusy = s.busy = false;
      input("gallery").disabled = false;
      input("undo").disabled = !D.edits.undo;
      $("cut-cancel").disabled = false;
      if (state === s) update();
    }
  };
  return { open };
})();
