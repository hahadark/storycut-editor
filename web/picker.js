"use strict";
// 행사 리스트, 사진 고르기, 좋아하는 사진, 자료 올리기. app.js 의 $, el, api, say, D, L, P, W, view, showScene, mark 를 함께 쓴다.
const PK = (() => {
  let focusScene = null;
  const currentCut = (x) => focusScene && x.u?.includes(focusScene);
  let built = true,
    EV = [],
    pick = { ev: {}, like: [] },
    cur = null,
    items = [],
    by = new Map(),
    groups = [],
    shown = 0,
    flt = { k: "", s: "", mine: false },
    open = new Set(),
    allOpen = false,
    mode = "",
    lf = "all",
    big = null,
    pz = null,
    ups = [],
    timer = 0;
  const G = (i) => document.getElementById("pk-" + i),
    B = (t, c, f, a) => {
      const b = el("button", c || "", t);
      b.type = "button";
      b.onclick = f;
      if (a) b.setAttribute("aria-label", a);
      return b;
    };
  const dm = (d) => d;
  const ev = (id) => EV.find((e) => e.id === id),
    mine = () => pick.ev[cur] || [],
    nOf = (id) => mine().findIndex((q) => q.id === id),
    liked = (id) => pick.like.includes(id),
    src = (i, w) => `/ph/${w || "t"}/${i}`;
  const cnt = (e) =>
    e.p + e.v
      ? `사진 ${e.p.toLocaleString()}장` + (e.v ? ` · 영상 ${e.v}개` : "")
      : built
        ? "사진 없음"
        : "사진 불러오는 중";
  let sv = 0;
  function saved(t) {
    const s = G("saved");
    s.textContent = t;
    s.className = t === "저장하는 중" ? "" : t === "저장됨" ? "ok" : "bad";
  }
  let chain = Promise.resolve();
  function send(b) {
    sv++;
    saved("저장하는 중");
    chain = chain.then(async () => {
      try {
        let j;
        for (let k = 0; ; k++)
          try {
            j = await Promise.race([
              api("/ph/pick", b),
              new Promise((_, z) =>
                setTimeout(() => z(new TypeError("답이 없습니다")), 20000),
              ),
            ]);
            break;
          } catch (e) {
            if (k > 9 || !(e instanceof TypeError || e instanceof SyntaxError))
              throw e;
            saved("연결이 끊겨 다시 저장하는 중");
            await new Promise((z) =>
              setTimeout(z, Math.min(8000, 1500 * (k + 1))),
            );
          }
        sv--;
        if (!sv) {
          pick = j.pick;
          saved("저장됨");
          paint();
        }
      } catch (e) {
        sv--;
        saved("저장하지 못했습니다. 다시 눌러 주세요");
        say("저장하지 못했습니다. " + e.message, true);
        try {
          pick = (await api("/ph/events")).pick;
          paint();
        } catch (_) {}
      }
    });
    return chain;
  }
  // 그림: 화면에 가까워진 것만 부르고, 아직 만드는 중이면 조금 뒤에 다시 부른다
  const io = new IntersectionObserver(
    (E) => {
      for (const e of E)
        if (e.isIntersecting) {
          io.unobserve(e.target);
          fetchImg(e.target);
        }
    },
    { root: null, rootMargin: "500px" },
  );
  function fetchImg(i) {
    let n = 0;
    i.onload = () => i.classList.add("in");
    i.onerror = () => {
      if (n++ < 8 && i.isConnected)
        setTimeout(() => {
          i.src = i.dataset.s + "?r=" + n;
        }, 1500 * n);
      else i.classList.add("no");
    };
    i.src = i.dataset.s;
  }
  function img(id) {
    const i = el("img");
    i.alt = "";
    i.decoding = "async";
    i.dataset.s = src(id);
    io.observe(i);
    return i;
  }
  // ---------- 열고 닫기
  async function show() {
    $("pk").hidden = false;
    document.body.classList.add("pk-on");
    for (const t of [30, 600, 2000])
      setTimeout(() => {
        dispatchEvent(new Event("resize"));
        try {
          tl.redraw();
        } catch (e) {}
      }, t);
    clearInterval(timer);
    timer = setInterval(tick, 6000);
  }
  function hide() {
    $("pk").hidden = true;
    document.body.classList.remove("pk-on");
    clearInterval(timer);
    setTimeout(() => dispatchEvent(new Event("resize")), 30);
  }
  async function pull() {
    const j = await api("/ph/events");
    EV = j.events;
    built = j.built;
    if (!sv) {
      pick = j.pick;
    }
    G("likes").textContent = `♥ 좋아하는 사진 ${pick.like.length}장`;
    return j;
  }
  async function tick() {
    if (document.hidden || $("pk").hidden || $("pk-big").open || sv) return;
    try {
      await pull();
      if (mode === "list") drawList();
      else if (mode === "ev") {
        head();
        const e = ev(cur);
        if (e && e.p + e.v !== items.length) await load(true);
      }
    } catch (e) {}
  }
  async function list() {
    focusScene = null;
    mode = "list";
    cur = null;
    show();
    G("back").hidden = true;
    G("likes").hidden = false;
    G("title").textContent = "행사 리스트";
    G("sub").textContent = "행사를 누르시면 사진과 영상을 고르실 수 있습니다.";
    G("note").hidden = true;
    G("tools").hidden = true;
    G("tray").hidden = true;
    G("body").replaceChildren(el("p", "pk-wait", "불러오는 중입니다"));
    try {
      await pull();
      drawList();
      const y = list.y || 0;
      $("pk").scrollTop = y;
      G("scroll").scrollTop = y;
    } catch (e) {
      G("body").replaceChildren(
        el("p", "pk-wait", "불러오지 못했습니다. " + e.message),
      );
    }
  }
  const LF = [
    ["all", "모두", () => true],
    ["in", "본편", (e) => e.scenes.length],
    ["mine", "고른 행사", (e) => e.picked],
  ];
  function row(e) {
    const b = B("", "pk-row", () => {
      list.y = G("scroll").scrollTop;
      event(e.id, true);
    });
    const im = e.cover
      ? img(e.cover)
      : el(
          "span",
          "pk-nocover",
          e.p + e.v ? "고르러 가기" : built ? "사진 없음" : "",
        );
    const t = el("span", "pk-rt"),
      h = el("span", "pk-d", dm(e.date));
    h.append(el("i", "c c-" + (e.scenes.length ? "in" : "un"), e.choice));
    t.append(h, el("b", "", e.title));
    const s = el(
      "span",
      "pk-c",
      (e.scenes.length ? `영상에 ${e.scenes.length}장면` : "영상에 없음") +
        " · " +
        cnt(e),
    );
    if (!(e.p + e.v)) s.classList.add("zero");
    t.append(s);
    if (e.msg) t.append(el("span", "pk-m", e.msg));
    if (e.picked) t.append(el("span", "pk-p", `고르신 것 ${e.picked}개`));
    b.append(im, t);
    b.dataset.e = e.id;
    return b;
  }
  function drawList() {
    const top = el("div", "pk-chips");
    for (const [k, t, f] of LF) {
      const n = EV.filter((e) => !e.off && f(e)).length,
        b = B(`${t} ${n}`, "", () => {
          lf = k;
          drawList();
        });
      b.setAttribute("aria-pressed", lf === k);
      top.append(b);
    }
    const f = LF.find((x) => x[0] === lf)[2],
      O = [top];
    top.prepend(
      B("＋ 새 행사", "main", async () => {
        const name = prompt("행사 이름을 적어 주세요.")?.trim();
        if (!name) return;
        try {
          const j = await api("/ph/new", { name });
          await pull();
          event(j.id, false);
        } catch (e) {
          alert(e.message);
        }
      }),
    );
    for (const e of EV.filter(f)) O.push(row(e));
    G("body").replaceChildren(...O);
  }
  // ---------- 행사 하나
  async function event(id, seek, sid = null) {
    focusScene = sid;
    show();
    if (seek) goTime(id);
    mode = "ev";
    cur = id;
    items = [];
    flt = { k: "", s: "", mine: false };
    open.clear();
    allOpen = false;
    G("back").hidden = false;
    G("likes").hidden = true;
    G("scroll").scrollTop = 0;
    G("body").replaceChildren(el("p", "pk-wait", "불러오는 중입니다"));
    G("tray").hidden = true;
    G("tools").hidden = false;
    try {
      if (!EV.length) await pull();
      head();
      await load();
    } catch (e) {
      G("body").replaceChildren(
        el("p", "pk-wait", "불러오지 못했습니다. " + e.message),
      );
    }
  }
  function head() {
    const e = ev(cur);
    if (!e) return;
    G("title").textContent = e.title;
    const w = e.p + e.v - e.ready;
    G("sub").textContent =
      `${e.choice} · ${e.scenes.length ? `지금 영상에 ${e.scenes.length}장면` : "지금 영상에 없음"} · ${cnt(e)}` +
      (w > 0 ? ` · 작은 그림 ${w.toLocaleString()}장 준비 중` : "");
    G("note").hidden = !e.msg;
    G("note").textContent = e.msg;
  }
  async function load(keepOn) {
    const id = cur,
      j = await api("/ph/list?e=" + encodeURIComponent(id));
    if (cur !== id) return;
    items = j.items;
    if (!sv) pick = j.pick;
    by = new Map(items.map((x) => [x.id, x]));
    tools();
    const n = shown;
    draw();
    if (keepOn) while (shown < n && shown < groups.length) more();
    tray();
  }

  async function insert(btn) {
    const e = cur;
    await chain;
    if (sv || cur !== e || D.old) return;
    const ids = mine().map((x) => x.id);
    const present = D.project.scenes.some((x) => x.event === e);
    if (!ids.length && !present)
      return alert("사진이나 영상을 먼저 골라 주세요.");
    const sample =
      e !== "demo" && D.project.scenes.every((x) => x.event === "demo");
    const action = !ids.length
      ? "이 행사 구간을 뺍니다."
      : sample
        ? "예제 대신 새 자료로 시작합니다."
        : present
          ? "이 행사 구간을 선택 순서로 교체합니다."
          : "본편 끝에 추가합니다.";
    if (!confirm(action + " 새 판으로 저장할까요?")) return;
    btn.disabled = true;
    btn.textContent = "반영 중…";
    try {
      await api("/ph/insert", {
        e,
        ids,
        stamp: D.media.stamp,
        rev: D.edits.rev,
        pick: pick.rev,
      });
      hide();
      await loadAll();
      await pull();
      const x = L.on.find((y) => y.s.event === e) || L.on[0];
      P.seek(x.t0);
      showScene(x);
      view(x.t0 - 2, x.t0 + 12);
      say("새 판으로 저장했습니다.");
    } catch (err) {
      alert(err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = "본편에 넣고 저장";
    }
  }
  function tools() {
    const S = [...new Set(items.map((x) => x.s))],
      c = (k, v, t) => {
        const b = B(t, "", () => {
          flt[k] = flt[k] === v && k !== "k" ? (k === "mine" ? false : "") : v;
          tools();
          draw();
        });
        b.setAttribute("aria-pressed", flt[k] === v);
        return b;
      },
      p = items.filter((x) => x.k === "p").length,
      A = [
        c("k", "", "모두"),
        c("k", "p", `사진 ${p}`),
        c("k", "v", `영상 ${items.length - p}`),
        c("mine", true, "고른 것만"),
      ];
    if (S.length > 1) {
      const s = el("select");
      s.setAttribute("aria-label", "어디서 온 자료인지");
      for (const [v, t] of [
        ["", "모든 출처"],
        ...S.map((x) => [x, `${x} ${items.filter((i) => i.s === x).length}`]),
      ]) {
        const o = el("option", "", t);
        o.value = v;
        o.selected = v === flt.s;
        s.append(o);
      }
      s.onchange = () => {
        flt.s = s.value;
        draw();
      };
      A.push(s);
    }
    if (focusScene && D.media.sources?.[focusScene] && !D.old)
      A.unshift(B("원본 구간 편집", "main", () => CutEditor.open(focusScene)));
    const u = B("+ 자료 올리기", "main", () => G("file").click());
    A.push(u);
    if (!D.old) {
      let btn = B("본편에 넣고 저장", "main", () => insert(btn));
      btn.id = "insert";
      A.unshift(btn);
    }
    G("tools").replaceChildren(...A);
  }
  function draw() {
    const m = new Map();
    for (const x of items) {
      if (
        (flt.k && x.k !== flt.k) ||
        (flt.s && x.s !== flt.s) ||
        (flt.mine && nOf(x.id) < 0 && !liked(x.id))
      )
        continue;
      if (!m.has(x.g)) m.set(x.g, []);
      m.get(x.g).push(x);
    }
    groups = [...m.entries()].map(([g, L]) => ({
      g,
      L,
      r:
        L.find(currentCut) ||
        L.find((x) => x.u) ||
        L.find((x) => x.id === g) ||
        L[0],
    }));
    groups.sort(
      (a, b) =>
        Number(!!currentCut(b.r)) - Number(!!currentCut(a.r)) ||
        Number(!!b.r.u) - Number(!!a.r.u),
    );
    shown = 0;
    const b = G("body");
    b.replaceChildren();
    if (!groups.length) {
      const z = el("div", "pk-empty");
      z.append(
        el(
          "b",
          "",
          items.length
            ? "고르신 조건에 맞는 것이 없습니다."
            : "아직 사진이 없습니다.",
        ),
      );
      if (!items.length)
        z.append(
          el("p", "", "가지고 계신 사진을 올려 주시면 바로 여기에 나옵니다."),
          B("+ 자료 올리기", "main", () => G("file").click()),
        );
      b.append(z);
      return;
    }
    const g = el("div", "pk-grid");
    g.id = "pk-grid";
    b.append(g);
    const s = el("div", "pk-more");
    s.id = "pk-more";
    b.append(s);
    more();
    mo.disconnect();
    mo.observe(s);
  }
  const mo = new IntersectionObserver(
    (E) => {
      if (E.some((e) => e.isIntersecting)) more();
    },
    { rootMargin: "1200px" },
  );
  function more() {
    const g = $("pk-grid");
    if (!g) return;
    for (const q of groups.slice(shown, shown + 60)) g.append(...cards(q));
    shown = Math.min(groups.length, shown + 60);
    const s = $("pk-more");
    if (s) {
      s.textContent =
        shown < groups.length ? "아래로 내리시면 더 나옵니다" : "";
      if (shown < groups.length) {
        mo.unobserve(s);
        mo.observe(s);
      }
    }
  }
  function cards(q) {
    const o = allOpen || open.has(q.g);
    return (o ? q.L : [q.r]).map((x, i) => card(x, q, o, i));
  }
  function card(x, q, o, i) {
    const c = el("div", "pk-card");
    c.dataset.i = x.id;
    c.dataset.g = q.g;
    const b = B("", "pk-im", () => zoom(x.id, order()), "크게 보기");
    b.append(img(x.id));
    if (x.k === "v") b.append(el("i", "pk-v", "▶ " + tm(x.d)));
    if (x.u)
      b.append(
        el("i", "pk-u", currentCut(x) ? "지금 누른 장면" : "지금 영상에 있음"),
      );
    if (currentCut(x)) {
      c.style.outline = "3px solid #ed9f34";
      c.style.outlineOffset = "-2px";
      b.title = x.n;
    }
    c.append(b);
    if (q.L.length > 1 && i === 0) {
      const k = B(o ? "접기" : `비슷한 ${q.L.length}장`, "pk-n", () => {
        o ? open.delete(q.g) : open.add(q.g);
        if (allOpen) {
          allOpen = false;
          for (const z of groups) if (z.g !== q.g) open.add(z.g);
          tools();
        }
        const C = [...$("pk-grid").children].filter((z) => z.dataset.g === q.g);
        C[0].before(...cards(q));
        C.forEach((z) => z.remove());
      });
      c.append(k);
    }
    if (o && q.L.length > 1) c.classList.add("grp");
    const f = el("div", "pk-act"),
      y = B("", "pk-y", () => toggle(x.id)),
      h = B("♡", "pk-h", () => like(x.id), "좋아하는 사진");
    f.append(y, h);
    c.append(f);
    if (x.k === "v" && !D.old)
      for (const sid of x.u || [])
        if (D.media.sources?.[sid])
          c.append(
            B("구간 · 크롭 " + tm(L.at.get(sid)?.t0 || 0), "cut-card", () =>
              CutEditor.open(sid),
            ),
          );
    if (x.q) c.append(el("span", "pk-q", x.q));
    mark1(c);
    return c;
  }
  function mark1(c) {
    const n = nOf(c.dataset.i),
      l = liked(c.dataset.i),
      y = c.querySelector(".pk-y"),
      h = c.querySelector(".pk-h");
    c.classList.toggle("on", n >= 0);
    y.textContent = n >= 0 ? `✓ ${n + 1}번째` : "고르기";
    y.setAttribute("aria-pressed", n >= 0);
    h.textContent = l ? "♥" : "♡";
    h.setAttribute("aria-pressed", l);
  }
  function paint() {
    for (const c of document.querySelectorAll("#pk-grid .pk-card")) mark1(c);
    G("likes").textContent = `♥ 좋아하는 사진 ${pick.like.length}장`;
    if (mode === "ev") tray();
    if (mode === "like") likeGrid();
    if ($("pk-big").open) bigBar();
  }
  const order = () => {
    const A = [];
    for (const q of groups) for (const x of q.L) A.push(x.id);
    return A;
  };
  function toggle(id, e = cur) {
    const A = (pick.ev[e] = pick.ev[e] || []),
      i = A.findIndex((q) => q.id === id);
    if (i >= 0) A.splice(i, 1);
    else A.push({ id, memo: "", range: null });
    paint();
    return send({ do: i >= 0 ? "del" : "add", e, id });
  }
  function like(id, at) {
    const on = !liked(id);
    pick.like = on ? [...pick.like, id] : pick.like.filter((q) => q !== id);
    paint();
    return send({ do: "like", id, on, e: cur || undefined, at });
  }
  // ---------- 고른 것
  function tray() {
    const A = mine(),
      T = G("tray");
    T.hidden = !A.length;
    if (!A.length) return;
    const h = el("div", "pk-th");
    h.append(
      el("b", "", `고르신 것 ${A.length}개`),
      el(
        "span",
        "",
        "끌어서 순서를 바꾸실 수 있습니다. 누르시면 크게 보고 메모를 적습니다.",
      ),
    );
    const s = el("div", "pk-ts");
    A.forEach((q, i) => {
      const x = by.get(q.id),
        d = el("div", "pk-t");
      d.dataset.i = q.id;
      const b = B(
        "",
        "",
        () =>
          zoom(
            q.id,
            A.map((z) => z.id),
          ),
        `${i + 1}번째 크게 보기`,
      );
      b.append(img(q.id), el("i", "", String(i + 1)));
      if (x?.k === "v")
        b.append(
          el(
            "em",
            "",
            q.range
              ? `${tm(q.range[0])}~${tm(q.range[1])}`
              : x.u
                ? "▶ 편집 중"
                : "▶ 전체",
          ),
        );
      d.append(b);
      if (q.memo) d.append(el("span", "", q.memo));
      const m = el("div");
      m.append(
        B("◀", "", () => mv(i, -1), "앞으로"),
        B("▶", "", () => mv(i, 1), "뒤로"),
      );
      d.append(m);
      s.append(d);
    });
    const y = T.querySelector(".pk-ts")?.scrollLeft || 0;
    T.replaceChildren(h, s);
    s.scrollLeft = y;
    const active = [...s.children].find((z) =>
      by.get(z.dataset.i)?.u?.includes(focusScene),
    );
    if (active) {
      active.style.outline = "3px solid #ed9f34";
      active.style.outlineOffset = "-3px";
      s.scrollLeft +=
        active.getBoundingClientRect().left - s.getBoundingClientRect().left;
    }
    Sortable.create(s, {
      animation: 120,
      delay: 180,
      delayOnTouchOnly: true,
      filter: ".pk-t>div",
      preventOnFilter: false,
      onEnd: () => reorder([...s.children].map((z) => z.dataset.i)),
    });
  }
  function reorder(ids) {
    const A = pick.ev[cur];
    A.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
    paint();
    send({ do: "order", e: cur, ids });
  }
  function mv(i, d) {
    const I = mine().map((q) => q.id),
      j = i + d;
    if (j < 0 || j >= I.length) return;
    [I[i], I[j]] = [I[j], I[i]];
    reorder(I);
  }
  // ---------- 좋아하는 사진
  async function likes() {
    list.y = G("scroll").scrollTop;
    mode = "like";
    cur = null;
    show();
    G("back").hidden = false;
    G("likes").hidden = true;
    G("title").textContent = "좋아하는 사진";
    G("tools").hidden = true;
    G("tray").hidden = true;
    G("note").hidden = true;
    G("scroll").scrollTop = 0;
    try {
      await pull();
      const j = pick.like.length
        ? await api("/ph/items?i=" + pick.like.join(","))
        : { items: [] };
      for (const x of j.items) by.set(x.id, x);
    } catch (e) {
      return say(e.message, true);
    }
    likeGrid();
  }
  function likeGrid() {
    const n = pick.like.length;
    G("sub").textContent = n
      ? `${n}장 · 끌어서 순서를 바꾸실 수 있습니다.`
      : "♡를 눌러 모아 두세요.";
    if (!n) {
      const z = el("div", "pk-empty");
      z.append(
        el("b", "", "아직 없습니다."),
        el("p", "", "행사 사진에서 ♡ 를 누르시면 여기에 모입니다."),
      );
      return G("body").replaceChildren(z);
    }
    const g = el("div", "pk-grid");
    pick.like.forEach((id, i) => {
      const c = el("div", "pk-card on"),
        x = by.get(id),
        b = B("", "pk-im", () => zoom(id, pick.like), "크게 보기");
      c.dataset.i = id;
      b.append(img(id), el("i", "pk-num", String(i + 1)));
      if (x?.k === "v") b.append(el("i", "pk-v", "▶ " + tm(x.d)));
      c.append(b);
      const f = el("div", "pk-act");
      f.append(
        B("◀", "", () => lmv(i, -1), "앞으로"),
        B("▶", "", () => lmv(i, 1), "뒤로"),
        B("맨 앞", "", () => {
          const A = pick.like.filter((q) => q !== id);
          lorder([id, ...A]);
        }),
        B("♥", "pk-h", () => like(id), "좋아하는 사진에서 빼기"),
      );
      f.lastChild.setAttribute("aria-pressed", true);
      c.append(f);
      g.append(c);
    });
    G("body").replaceChildren(g);
    Sortable.create(g, {
      animation: 120,
      delay: 180,
      delayOnTouchOnly: true,
      filter: ".pk-act",
      preventOnFilter: false,
      onEnd: () => lorder([...g.children].map((z) => z.dataset.i)),
    });
  }
  function lorder(ids) {
    pick.like = ids;
    likeGrid();
    send({ do: "likeorder", ids });
  }
  function lmv(i, d) {
    const I = [...pick.like],
      j = i + d;
    if (j < 0 || j >= I.length) return;
    [I[i], I[j]] = [I[j], I[i]];
    lorder(I);
  }
  // ---------- 크게 보기
  let bi = 0,
    bl = [],
    vw = 0,
    vr = null;
  function zoom(id, L) {
    bl = L;
    bi = Math.max(0, L.indexOf(id));
    if (window.P?.playing) P.pause();
    if (!$("pk-big").open) $("pk-big").showModal();
    put();
  }
  function put() {
    const id = bl[bi],
      x = by.get(id),
      S = G("bs");
    clearTimeout(vw);
    vr = null;
    pz?.destroy?.();
    pz = null;
    S.replaceChildren();
    S.className = "";
    if (!x) return;
    $("pk-bt").textContent =
      `${bi + 1} / ${bl.length} · ${x.t ? +x.t.slice(5, 7) + "월 " + +x.t.slice(8, 10) + "일 " + x.t.slice(11, 16) : "찍은 시각 모름"} · ${x.n}` +
      (x.s ? ` · ${x.s}` : "") +
      (x.u ? " · 지금 영상에 들어 있음" : "");
    G("bm").textContent = x.m || "";
    if (x.k === "p") {
      const w = el("div", "pk-pz"),
        i = el("img");
      i.alt = "";
      i.src = src(id);
      i.draggable = false;
      w.append(i);
      S.append(w);
      const b = new Image();
      b.onload = () => {
        if (bl[bi] === id) i.src = b.src;
      };
      b.src = src(id, "b");
      pz = Panzoom(w, {
        maxScale: 12,
        minScale: 1,
        contain: "outside",
        panOnlyWhenZoomed: true,
        cursor: "zoom-in",
      });
      let hi = false;
      w.addEventListener("panzoomchange", (e) => {
        S.classList.toggle("z", e.detail.scale > 1.02);
        if (e.detail.scale > 1.4 && !hi) {
          hi = true;
          $("pk-zt").textContent = "또렷한 그림을 불러오는 중";
          const h = new Image();
          h.onload = () => {
            if (bl[bi] === id) {
              i.src = h.src;
              $("pk-zt").textContent = "";
            }
          };
          h.onerror = () => ($("pk-zt").textContent = "");
          h.src = src(id, "z");
        }
      });
      S.onwheel = (e) => {
        e.preventDefault();
        pz.zoomWithWheel(e);
      };
      w.ondblclick = (e) =>
        pz.getScale() > 1.1
          ? pz.reset()
          : pz.zoomToPoint(3.2, e, { animate: true });
      for (const d of [-1, 1]) {
        const q = bl[bi + d];
        if (q && by.get(q)?.k === "p") new Image().src = src(q, "b");
      }
    } else video(id, x, S);
    bigBar();
  }
  async function video(id, x, S, n = 0) {
    const r = await fetch(src(id, "v"), {
      headers: { Range: "bytes=0-1" },
    }).catch(() => null);
    if (bl[bi] !== id || !$("pk-big").open) return;
    if (!r || !r.ok) {
      S.replaceChildren();
      const w = el("div", "pk-vw");
      const i = el("img");
      i.src = src(id);
      i.alt = "";
      w.append(
        i,
        el(
          "p",
          "",
          r?.status === 404
            ? "이 영상은 여기서 재생할 수 없습니다. 고르실 수는 있습니다."
            : "이 영상을 보실 수 있게 준비하고 있습니다. 되는 대로 나옵니다.",
        ),
      );
      S.append(w);
      if (r?.status !== 404)
        vw = setTimeout(() => video(id, x, S, n + 1), 3000);
      return;
    }
    const v = el("video");
    v.controls = true;
    v.playsInline = true;
    v.preload = "auto";
    v.src = src(id, "v");
    S.replaceChildren(v);
    const g = mine().find((q) => q.id === id)?.range;
    v.onloadedmetadata = () => {
      const cut = x.cuts?.[focusScene] || Object.values(x.cuts || {})[0];
      if (g || cut) v.currentTime = (g || cut)[0];
      v.play().catch(() => {});
    };
    v.ontimeupdate = () => {
      if (vr && v.currentTime >= vr[1]) {
        v.pause();
        vr = null;
      }
    };
    bigBar();
  }
  const V = () => G("bs").querySelector("video");
  function bigBar() {
    const id = bl[bi],
      x = by.get(id),
      A = G("bb");
    if (!x) return;
    const n = nOf(id),
      q = mine()[n],
      R = [];
    if (x.k === "v" && !D.old)
      for (const sid of x.u || [])
        if (D.media.sources?.[sid])
          R.push(
            B("구간 · 크롭 " + tm(L.at.get(sid)?.t0 || 0), "main", () =>
              CutEditor.open(sid),
            ),
          );
    if (cur) {
      const y = B(
        n >= 0 ? `✓ 고름 (${n + 1}번째)` : "이 행사에 고르기",
        "pk-y",
        () => toggle(id),
      );
      y.setAttribute("aria-pressed", n >= 0);
      R.push(y);
    }
    const h = B(liked(id) ? "♥ 좋아하는 사진" : "♡ 좋아하는 사진", "pk-h", () =>
      like(id, V()?.currentTime),
    );
    h.setAttribute("aria-pressed", liked(id));
    R.push(h);
    if (x.k === "p")
      R.push(
        B("크게", "", () => pz?.zoomIn({ step: 0.6 })),
        B("작게", "", () => pz?.zoomOut({ step: 0.6 })),
        B("처음 크기", "", () => pz?.reset()),
      );
    A.replaceChildren(...R);
    const g = G("br");
    g.hidden = !(x.k === "v" && cur);
    if (!g.hidden) {
      const r = q?.range,
        set = async (f) => {
          const t = V()?.currentTime ?? 0;
          if (nOf(id) < 0) await toggle(id);
          const m = mine()[nOf(id)],
            c = m.range || [0, x.d || t + 1],
            w =
              f === "a"
                ? [t, c[1] > t + 0.1 ? c[1] : x.d]
                : [c[0] < t - 0.1 ? c[0] : 0, t];
          if (w[1] - w[0] < 0.3)
            return say("구간은 0.3초 이상이어야 합니다.", true);
          m.range = w.map((z) => +z.toFixed(2));
          bigBar();
          tray();
          send({ do: "set", e: cur, id, range: m.range });
        };
      const O = [
        B("여기서 시작", "", () => set("a")),
        B("여기까지", "", () => set("b")),
        el(
          "span",
          "",
          r
            ? `쓸 구간 ${tm(r[0])} ~ ${tm(r[1])} (${(r[1] - r[0]).toFixed(1)}초)`
            : "구간을 정하지 않으면 영상 전체에서 고릅니다",
        ),
      ];
      if (r)
        O.push(
          B("구간만 재생", "", () => {
            const v = V();
            if (!v) return;
            v.currentTime = r[0];
            vr = r;
            v.play();
          }),
          B("구간 지우기", "quiet", () => {
            q.range = null;
            bigBar();
            tray();
            send({ do: "set", e: cur, id, range: null });
          }),
        );
      for (const [a, b, t] of [
        ...Object.values(x.cuts || {})
          .filter(Boolean)
          .map(([a, b]) => [a, b, "편집 구간"]),
        ...(x.x || []).slice(0, 4),
      ])
        O.push(
          B(`${tm(a)}~${tm(b)} ${t || ""}`.slice(0, 34), "quiet", () => {
            const v = V();
            if (v) {
              v.currentTime = a;
              vr = [a, b];
              v.play();
            }
          }),
        );
      g.replaceChildren(...O);
    }
    const m = G("memo");
    m.hidden = n < 0;
    if (n >= 0 && document.activeElement !== m) m.value = q.memo || "";
    G("prev").disabled = bi < 1;
    G("next").disabled = bi >= bl.length - 1;
  }
  let mtm = 0;
  function memo() {
    const id = bl[bi],
      q = mine().find((z) => z.id === id);
    if (!q) return;
    clearTimeout(mtm);
    q.memo = G("memo").value;
    const e = cur;
    const go = () => {
      memo.f = null;
      send({ do: "set", e, id, memo: q.memo });
    };
    memo.f = go;
    mtm = setTimeout(go, 700);
  }
  const flush = () => {
    if (memo.f) {
      clearTimeout(mtm);
      memo.f();
    }
  };
  const step = (d) => {
    const n = bi + d;
    if (n < 0 || n >= bl.length) return;
    flush();
    G("memo").blur();
    bi = n;
    put();
  };
  // ---------- 올리기
  const OK = /\.(jpe?g|png|webm|webp|mov|mp4|m4v)$/i;
  async function upload(F) {
    const e = cur;
    if (!e) return say("먼저 행사를 눌러 주세요.", true);
    const L = [...F];
    if (!L.length) return;
    for (const f of L)
      ups.push({
        f,
        e,
        p: 0,
        s: OK.test(f.name) ? "기다림" : "받을 수 없는 형식",
      });
    upDraw();
    if (upload.on) return;
    upload.on = true;
    const w = async () => {
      let u;
      while ((u = ups.find((q) => q.s === "기다림"))) await up1(u);
    };
    await Promise.all([w(), w()]);
    upload.on = false;
    if (ups.some((q) => q.s === "받음")) say("올리신 자료을 받았습니다.");
    upDraw();
  }

  async function inspect(file) {
    const url = URL.createObjectURL(file),
      video = /\.(mp4|m4v|webm|mov)$/i.test(file.name);
    const m = document.createElement(video ? "video" : "img");
    try {
      await new Promise((resolve, reject) => {
        m[video ? "onloadeddata" : "onload"] = resolve;
        m.onerror = () => reject(Error("브라우저에서 열 수 없는 파일입니다."));
        m.muted = true;
        m.src = url;
      });
      const w = m.videoWidth || m.naturalWidth,
        h = m.videoHeight || m.naturalHeight;
      if (
        !w ||
        !h ||
        (video &&
          (!Number.isFinite(m.duration) ||
            m.duration < 0.3 ||
            m.duration > 36000))
      )
        throw Error("파일 크기나 영상 길이를 확인하세요.");
      const c = document.createElement("canvas"),
        k = Math.min(1, 450 / w, 300 / h);
      c.width = Math.max(1, Math.round(w * k));
      c.height = Math.max(1, Math.round(h * k));
      c.getContext("2d").drawImage(m, 0, 0, c.width, c.height);
      return {
        duration: video ? m.duration : 0,
        thumb: c.toDataURL("image/jpeg", 0.84),
      };
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  async function up1(u) {
    u.s = "올리는 중";
    upDraw();
    try {
      const meta = await inspect(u.f);
      let j = await api("/ph/up/start", {
          e: u.e,
          name: u.f.name,
          size: u.f.size,
          mtime: u.f.lastModified,
        }),
        o = j.off,
        bad = 0;
      while (o < u.f.size) {
        try {
          const r = await fetch(`/ph/up/part?u=${j.u}&o=${o}`, {
            method: "POST",
            headers: { "Content-Type": "application/octet-stream" },
            body: u.f.slice(o, o + 8388608),
          });
          const k = await r.json();
          if (!r.ok)
            throw Object.assign(Error(k.error), {
              stop: r.status === 400 || r.status === 401,
            });
          o = k.off;
          bad = 0;
        } catch (x) {
          if (x.stop || ++bad > 6) throw x;
          await new Promise((z) => setTimeout(z, 1500 * bad));
        }
        u.p = o / u.f.size;
        upDraw();
      }
      u.s = "확인하는 중";
      upDraw();
      const d = await api("/ph/up/done", { u: j.u, ...meta });
      u.s = "받음";
      if (cur === u.e && mode === "ev" && !by.has(d.item.id)) {
        items.push(d.item);
        by.set(d.item.id, d.item);
        const n = shown,
          w = ev(cur);
        if (w) {
          w[d.item.k]++;
          w.ready++;
          head();
        }
        tools();
        draw();
        while (shown < n && shown < groups.length) more();
      }
    } catch (x) {
      u.s = "올리지 못함: " + x.message;
    }
    upDraw();
  }
  function upDraw() {
    const b = G("ups");
    b.hidden = !ups.length;
    if (!ups.length) return;
    const n = ups.filter((u) => u.s === "받음").length,
      h = el("div", "row");
    h.append(el("b", "", `올린 자료 ${n} / ${ups.length}`));
    if (!ups.some((u) => /중|기다림/.test(u.s)))
      h.append(
        B("닫기", "quiet", () => {
          ups = [];
          upDraw();
        }),
      );
    if (ups.some((u) => u.s.startsWith("올리지")))
      h.append(
        B("다시 올리기", "", () => {
          const F = ups.filter((u) => u.s.startsWith("올리지"));
          for (const u of F) u.s = "기다림";
          upload([]);
          if (!upload.on) {
            upload.on = true;
            (async () => {
              for (const u of F) await up1(u);
              upload.on = false;
            })();
          }
        }),
      );
    b.replaceChildren(
      h,
      ...ups
        .filter((u) => u.s !== "받음")
        .slice(0, 6)
        .map((u) => {
          const r = el("div", "pk-up"),
            z = el("i");
          z.style.width = u.p * 100 + "%";
          r.append(el("span", "", `${u.f.name} · ${u.s}`), z);
          return r;
        }),
    );
  }
  // ---------- 타임바와 잇기
  function goTime(id) {
    const e = ev(id);
    if (!e || !L) return;
    const x = L.on.find((q) => e.scenes.includes(q.id));
    if (!x) return;
    if (P.playing) P.pause();
    P.seek(x.t0 + 0.02);
    const [a, b] = W();
    if (x.t0 < a || x.t0 > b - 1)
      view(x.t0 - (b - a) * 0.15, x.t0 + (b - a) * 0.85);
    showScene(x);
  }
  async function fromTimeline(item, x) {
    const isEv = item.startsWith("ev");
    if (!isEv && !item.startsWith("s:")) return;
    if (x.s.type === "cel") return;
    if (!isEv && $("pk").hidden && ($("text").value.trim() || sel)) return; // 지시를 적으시는 중에는 화면을 바꾸지 않는다
    {
      if ($("pk").hidden) {
        show();
        G("tools").hidden = G("tray").hidden = G("back").hidden = true;
        G("body").replaceChildren(el("p", "pk-wait", "불러오는 중입니다"));
      }
      await pull();
    }
    const e = EV.find((q) => q.scenes.includes(x.id));
    if (e) event(e.id, false, x.id);
    else say("이 장면은 행사 리스트에 이어져 있지 않습니다.", true);
  }
  // ---------- 단추
  function init() {
    $("pk-open").onclick = () => ($("pk").hidden ? list() : hide());
    G("x").onclick = hide;
    G("back").onclick = list;
    G("likes").onclick = likes;
    G("bx").onclick = () => $("pk-big").close();
    $("pk-big").addEventListener("close", () => {
      flush();
      V()?.pause();
      G("bs").replaceChildren();
      clearTimeout(vw);
    });
    G("prev").onclick = () => step(-1);
    G("next").onclick = () => step(1);
    G("memo").oninput = memo;
    G("memo").onblur = flush;
    G("file").onchange = (e) => {
      upload(e.target.files);
      e.target.value = "";
    };
    addEventListener(
      "keydown",
      (e) => {
        if (!$("pk-big").open || $("cut-dialog")?.open) return;
        if (e.target.tagName === "INPUT") {
          e.stopImmediatePropagation();
          if (e.key === "Enter") {
            flush();
            e.target.blur();
          }
          return;
        }
        if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
          e.preventDefault();
          step(e.key === "ArrowLeft" ? -1 : 1);
        }
        if (e.key !== "Escape") e.stopImmediatePropagation();
      },
      true,
    );
    const pk = $("pk");
    let dg = 0;
    const has = (e) => [...(e.dataTransfer?.types || [])].includes("Files");
    pk.addEventListener("dragenter", (e) => {
      if (has(e) && mode === "ev") {
        dg++;
        pk.classList.add("drop");
      }
    });
    pk.addEventListener("dragleave", (e) => {
      if (has(e) && --dg < 1) pk.classList.remove("drop");
    });
    addEventListener("dragover", (e) => {
      if (has(e)) e.preventDefault();
    });
    addEventListener("drop", (e) => {
      if (!has(e)) return;
      e.preventDefault();
      dg = 0;
      pk.classList.remove("drop");
      if (mode === "ev" && pk.contains(e.target)) upload(e.dataTransfer.files);
    });
    addEventListener("beforeunload", (e) => {
      if (sv || memo.f || ups.some((u) => /중|기다림/.test(u.s)))
        e.preventDefault();
    });
    {
      let x0 = null,
        y0 = 0;
      const s = G("bs");
      s.addEventListener(
        "touchstart",
        (e) => {
          x0 =
            e.touches.length === 1 && !s.classList.contains("z") && !V()
              ? e.touches[0].clientX
              : null;
          y0 = e.touches[0].clientY;
        },
        { passive: true },
      );
      s.addEventListener(
        "touchend",
        (e) => {
          if (x0 === null) return;
          const d = e.changedTouches[0].clientX - x0,
            q = e.changedTouches[0].clientY - y0;
          x0 = null;
          if (Math.abs(d) > 60 && Math.abs(d) > Math.abs(q) * 1.5)
            step(d < 0 ? 1 : -1);
        },
        { passive: true },
      );
    }
  }
  init();
  return { list, event, fromTimeline, likes };
})();
