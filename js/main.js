/* BEST SHOTS: page interactions. Content comes from js/data.js (window.SITE). */
{
  const S = window.SITE;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const catName = Object.fromEntries(S.services.map((s) => [s.id, s.name]));
  const money = (n) => S.currency + Number(n).toLocaleString("en-IN");

  if (S.showSampleNotes) document.body.classList.add("show-sample");
  $("year").textContent = new Date().getFullYear();

  /* ---------- Header: solid on scroll, mobile menu, active link ---------- */
  const top = $("top"), menu = $("menu"), nav = $("nav");
  const onScroll = () => top.classList.toggle("solid", scrollY > 40);
  addEventListener("scroll", onScroll, { passive: true });
  onScroll();
  const setMenu = (open) => {
    nav.classList.toggle("open", open);
    menu.setAttribute("aria-expanded", open);
    menu.setAttribute("aria-label", open ? "Close menu" : "Open menu");
  };
  menu.addEventListener("click", () => setMenu(!nav.classList.contains("open")));
  nav.addEventListener("click", (e) => { if (e.target.closest("a")) setMenu(false); });
  addEventListener("keydown", (e) => { if (e.key === "Escape") setMenu(false); });

  const links = [...nav.querySelectorAll('a[href^="#"]:not(.btn)')];
  const spy = new IntersectionObserver((entries) => {
    for (const en of entries) {
      if (!en.isIntersecting) continue;
      links.forEach((a) => a.classList.toggle("on", a.getAttribute("href") === "#" + en.target.id));
    }
  }, { rootMargin: "-45% 0px -50% 0px" });
  ["work", "services", "compare", "packages", "updates", "book"].forEach((id) => spy.observe($(id)));

  /* ---------- Hero: slideshow, timecode, focus box ---------- */
  const slides = $("slides"), thumbs = $("thumbs");
  slides.innerHTML = S.hero.map((h, i) =>
    `<div class="slide${i ? "" : " on"}"><img src="${esc(h.src)}" alt="${esc(h.label)}" ${i ? 'loading="lazy"' : 'fetchpriority="high"'}></div>`).join("");
  thumbs.innerHTML = S.hero.map((h, i) =>
    `<button role="tab" aria-selected="${!i}" aria-label="${esc(h.label)}"><img src="${esc(h.src)}" alt=""></button>`).join("");
  let cur = 0, timer;
  const show = (i) => {
    cur = (i + S.hero.length) % S.hero.length;
    [...slides.children].forEach((s, k) => s.classList.toggle("on", k === cur));
    [...thumbs.children].forEach((b, k) => b.setAttribute("aria-selected", k === cur));
  };
  const play = () => { clearInterval(timer); if (!reduce) timer = setInterval(() => show(cur + 1), 6500); };
  thumbs.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (b) { show([...thumbs.children].indexOf(b)); play(); }
  });
  document.addEventListener("visibilitychange", () => (document.hidden ? clearInterval(timer) : play()));
  play();

  const tc = $("tc"), t0 = performance.now();
  const pad = (n) => String(n).padStart(2, "0");
  const tick = (now) => {
    const f = Math.floor((now - t0) / 40); // 25 fps
    tc.textContent = `${pad(Math.floor(f / 90000))}:${pad(Math.floor(f / 1500) % 60)}:${pad(Math.floor(f / 25) % 60)}:${pad(f % 25)}`;
    requestAnimationFrame(tick);
  };
  if (!reduce) requestAnimationFrame(tick);

  const hero = $("home"), focus = $("focus");
  let lockT;
  if (!reduce && matchMedia("(pointer: fine)").matches) {
    hero.addEventListener("pointermove", (e) => {
      const r = focus.offsetParent.getBoundingClientRect();
      const x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height * 0.42;
      focus.style.transform = `translate(${x}px, ${y}px)`;
      focus.classList.remove("lock");
      clearTimeout(lockT);
      lockT = setTimeout(() => focus.classList.add("lock"), 450);
    });
    hero.addEventListener("pointerleave", () => { focus.style.transform = ""; focus.classList.remove("lock"); });
  }

  /* ---------- Gallery: filters + lightbox ---------- */
  const grid = $("grid"), chips = $("chips");
  const RATIOS = [0.8, 1.5, 1, 1.33, 1.5, 0.8, 1.33, 1];
  let filter = "all", visible = S.gallery;
  try { filter = localStorage.getItem("bs-filter") || "all"; } catch {}
  if (filter !== "all" && !catName[filter]) filter = "all";
  const cats = ["all", ...S.services.map((s) => s.id).filter((id) => S.gallery.some((g) => g.cat === id))];
  const count = (c) => (c === "all" ? S.gallery.length : S.gallery.filter((g) => g.cat === c).length);
  const drawChips = () => {
    chips.innerHTML = cats.map((c) =>
      `<button class="chip" data-c="${c}" aria-pressed="${c === filter}">${c === "all" ? "All" : esc(catName[c])}<small>${count(c)}</small></button>`).join("");
  };
  const drawGrid = () => {
    visible = filter === "all" ? S.gallery : S.gallery.filter((g) => g.cat === filter);
    grid.innerHTML = visible.map((g, i) =>
      `<button class="tile" data-i="${i}" style="--ar:${RATIOS[i % RATIOS.length]}" aria-label="Open ${esc(g.title)}"><img src="${esc(g.src)}" alt="${esc(g.title)}" loading="lazy"><span class="cap"><span>${esc(g.title)}</span><small>${esc(catName[g.cat] || "")}</small></span></button>`).join("");
  };
  chips.addEventListener("click", (e) => {
    const b = e.target.closest(".chip");
    if (!b) return;
    filter = b.dataset.c;
    try { localStorage.setItem("bs-filter", filter); } catch {}
    drawChips(); drawGrid();
  });
  drawChips(); drawGrid();

  const lb = $("lb"), track = $("lb-track"), lbCount = $("lb-count");
  let lbIndex = 0;
  const go = (i, smooth = true) => {
    lbIndex = Math.max(0, Math.min(visible.length - 1, i));
    track.scrollTo({ left: lbIndex * track.clientWidth, behavior: smooth && !reduce ? "smooth" : "auto" });
    lbCount.textContent = `${lbIndex + 1} / ${visible.length}`;
  };
  const openLb = (i) => {
    track.innerHTML = visible.map((g) =>
      `<figure><img src="${esc(g.src)}" alt="${esc(g.title)}"><figcaption><b>${esc(g.title)}</b>${esc(catName[g.cat] || "")}</figcaption></figure>`).join("");
    lb.showModal();
    requestAnimationFrame(() => go(i, false));
  };
  grid.addEventListener("click", (e) => {
    const t = e.target.closest(".tile");
    if (t) openLb(+t.dataset.i);
  });
  $("lb-close").addEventListener("click", () => lb.close());
  $("lb-prev").addEventListener("click", () => go(lbIndex - 1));
  $("lb-next").addEventListener("click", () => go(lbIndex + 1));
  lb.addEventListener("keydown", (e) => {
    if (e.key === "ArrowRight") { e.preventDefault(); go(lbIndex + 1); }
    if (e.key === "ArrowLeft") { e.preventDefault(); go(lbIndex - 1); }
  });
  lb.addEventListener("click", (e) => { if (e.target === lb) lb.close(); });
  let st;
  track.addEventListener("scroll", () => {
    clearTimeout(st);
    st = setTimeout(() => {
      lbIndex = Math.round(track.scrollLeft / track.clientWidth);
      lbCount.textContent = `${lbIndex + 1} / ${visible.length}`;
    }, 80);
  }, { passive: true });

  /* ---------- Services: pick one, preview swaps ---------- */
  const svcList = $("svc-list"), svcImg = $("svc-img"), svcCap = $("svc-cap");
  svcList.innerHTML = S.services.map((s, i) => `
    <div class="svc-item" data-i="${i}">
      <button class="t" aria-expanded="false" aria-controls="svc-${s.id}">${esc(s.name)}<i aria-hidden="true">+</i></button>
      <div class="more" id="svc-${s.id}"><div>
        <p>${esc(s.text)}</p><ul>${s.gets.map((g) => `<li>${esc(g)}</li>`).join("")}</ul>
        <button class="link" data-book="${i}">Book ${esc(s.name.toLowerCase())}</button>
      </div></div>
    </div>`).join("");
  let openSvc = 0;
  const preview = (i) => {
    const s = S.services[i];
    svcCap.textContent = s.name;
    if (svcImg.getAttribute("src") === s.img) return;
    svcImg.classList.add("fade");
    setTimeout(() => { svcImg.src = s.img; svcImg.alt = s.name; svcImg.classList.remove("fade"); }, reduce ? 0 : 250);
  };
  const pickSvc = (i) => {
    openSvc = i;
    [...svcList.children].forEach((d, k) => {
      d.classList.toggle("open", k === i);
      d.querySelector(".t").setAttribute("aria-expanded", k === i);
    });
    preview(i);
  };
  svcList.addEventListener("click", (e) => {
    const bk = e.target.closest("[data-book]");
    if (bk) {
      $("f-type").value = S.services[+bk.dataset.book].name;
      $("f-type").dispatchEvent(new Event("input", { bubbles: true }));
      $("book").scrollIntoView({ behavior: reduce ? "auto" : "smooth" });
      return;
    }
    const t = e.target.closest(".t");
    if (t) pickSvc(+t.parentElement.dataset.i);
  });
  // Hovering a service previews its photo; the open panel only changes on click.
  if (matchMedia("(pointer: fine)").matches) {
    svcList.addEventListener("pointerover", (e) => {
      const d = e.target.closest(".svc-item");
      if (d) preview(+d.dataset.i);
    });
    svcList.addEventListener("pointerleave", () => preview(openSvc));
  }
  pickSvc(0);

  /* ---------- Before / after ---------- */
  const ba = $("ba"), range = $("ba-range");
  $("ba-after").src = S.compare.after;
  $("ba-before").src = S.compare.before;
  $("ba-l").textContent = S.compare.beforeLabel;
  $("ba-r").textContent = S.compare.afterLabel;
  const setPos = () => ba.style.setProperty("--pos", range.value + "%");
  range.addEventListener("input", setPos);
  setPos();

  /* ---------- Packages ---------- */
  const pk = $("pk"), tabs = [...document.querySelectorAll(".tabs [role=tab]")];
  const kindName = { photo: "Photo", video: "Video", combo: "Photo + video" };
  let kind = "photo";
  const drawPk = () => {
    tabs.forEach((t) => t.setAttribute("aria-selected", t.dataset.k === kind));
    pk.setAttribute("aria-labelledby", "tab-" + kind);
    pk.innerHTML = S.packages[kind].map((p, i) => `
      <article class="card${p.pick ? " pick" : ""}">
        ${p.pick ? '<span class="badge">Most booked</span>' : ""}
        <h3>${esc(p.name)}</h3><span class="hrs">${esc(p.hours)}</span>
        <div class="price">${esc(money(p.price))}<small>from</small></div>
        <ul>${p.items.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
        <button class="btn${p.pick ? "" : " ghost"} wide" data-p="${kind}:${i}">Choose ${esc(p.name)}</button>
      </article>`).join("");
  };
  tabs.forEach((t) => t.addEventListener("click", () => { kind = t.dataset.k; drawPk(); }));
  tabs.forEach((t, i) => t.addEventListener("keydown", (e) => {
    const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!d) return;
    const n = tabs[(i + d + tabs.length) % tabs.length];
    n.focus(); n.click();
  }));
  drawPk();

  /* ---------- Updates panel ---------- */
  const feed = $("feed"), q = $("upd-q"), uchips = $("upd-chips"), empty = $("feed-empty");
  const tags = ["All", ...new Set(S.updates.map((u) => u.tag))];
  let tag = "All";
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const parseDay = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const fmt = (s) => parseDay(s).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  const hl = (text, term) => {
    const t = esc(text);
    if (!term) return t;
    const re = new RegExp("(" + esc(term).replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + ")", "gi");
    return t.replace(re, "<mark>$1</mark>");
  };
  let shownUpdates = S.updates;
  const drawFeed = () => {
    const term = q.value.trim();
    const lc = term.toLowerCase();
    uchips.innerHTML = tags.map((t) => `<button class="chip" data-t="${esc(t)}" aria-pressed="${t === tag}">${esc(t)}</button>`).join("");
    shownUpdates = S.updates.filter((u) => (tag === "All" || u.tag === tag) &&
      (!lc || (u.title + " " + u.text + " " + u.tag).toLowerCase().includes(lc)));
    feed.innerHTML = shownUpdates.map((u) => {
      const fresh = (today - parseDay(u.date)) / 864e5 <= 14;
      return `<li class="${fresh ? "new" : ""}"><time datetime="${esc(u.date)}">${esc(fmt(u.date))}</time>
        <div><h3>${hl(u.title, term)}</h3><p>${hl(u.text, term)}</p></div>
        <span class="pill">${esc(u.tag)}</span></li>`;
    }).join("");
    empty.hidden = shownUpdates.length > 0;
  };
  q.addEventListener("input", drawFeed);
  uchips.addEventListener("click", (e) => { const b = e.target.closest(".chip"); if (b) { tag = b.dataset.t; drawFeed(); } });
  drawFeed();
  addEventListener("claude:export", (e) => {
    e.detail.setRows("#feed", S.updates.map((u) => ({ Date: u.date, Tag: u.tag, Title: u.title, Update: u.text })));
    e.detail.setRows("#grid", S.gallery.map((g) => ({ Title: g.title, Category: catName[g.cat] || g.cat, Image: g.src })));
  });

  /* ---------- Booking form ---------- */
  const form = $("form"), done = $("done"), err = $("f-err");
  const fType = $("f-type"), fPkg = $("f-pkg"), fDate = $("f-date");
  fType.innerHTML = S.services.map((s) => `<option value="${esc(s.name)}">${esc(s.name)}</option>`).join("") + '<option value="Something else">Something else</option>';
  fPkg.innerHTML += Object.entries(S.packages).map(([k, list]) =>
    `<optgroup label="${esc(kindName[k])}">${list.map((p) => `<option value="${esc(kindName[k] + ": " + p.name)}">${esc(p.name)} (${esc(money(p.price))})</option>`).join("")}</optgroup>`).join("");
  const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  fDate.min = iso(today);

  pk.addEventListener("click", (e) => {
    const b = e.target.closest("[data-p]");
    if (!b) return;
    const [k, i] = b.dataset.p.split(":");
    fPkg.value = kindName[k] + ": " + S.packages[k][+i].name;
    fPkg.dispatchEvent(new Event("input", { bubbles: true }));
    $("book").scrollIntoView({ behavior: reduce ? "auto" : "smooth" });
    setTimeout(() => $("f-name").focus({ preventScroll: true }), reduce ? 0 : 600);
  });
  const fields = ["f-name", "f-phone", "f-date"].map($);
  fields.forEach((f) => f.addEventListener("input", () => f.removeAttribute("aria-invalid")));
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const name = $("f-name").value.trim(), phone = $("f-phone").value.trim(), date = fDate.value;
    const problems = [];
    if (!name) problems.push(["f-name", "Add your name."]);
    if ((phone.match(/\d/g) || []).length < 7) problems.push(["f-phone", "Add a phone or WhatsApp number we can reach."]);
    if (date && parseDay(date) < today) problems.push(["f-date", "Pick a date from today onwards."]);
    fields.forEach((f) => f.removeAttribute("aria-invalid"));
    if (problems.length) {
      problems.forEach(([id]) => $(id).setAttribute("aria-invalid", "true"));
      err.textContent = problems.map((p) => p[1]).join(" ");
      $(problems[0][0]).focus();
      return;
    }
    err.textContent = "";
    const place = $("f-place").value.trim(), msg = $("f-msg").value.trim();
    const text = [
      "Hi BEST SHOTS, I'd like to book a shoot.",
      "",
      `Name: ${name}`,
      `Phone: ${phone}`,
      `Shoot: ${fType.value}`,
      `Date: ${date ? fmt(date) : "Flexible"}`,
      `Package: ${fPkg.value || "Not sure yet"}`,
      place ? `Location: ${place}` : null,
      msg ? `\n${msg}` : null
    ].filter((l) => l !== null).join("\n");
    $("out").textContent = text;
    const num = (S.contact.whatsapp || "").replace(/\D/g, "");
    $("wa").href = `https://wa.me/${num}?text=${encodeURIComponent(text)}`;
    const mail = $("mail"), mailText = $("mail-text");
    if (S.contact.email) {
      mail.hidden = false; mailText.hidden = false;
      mail.href = `mailto:${S.contact.email}?subject=${encodeURIComponent("Shoot enquiry from " + name)}&body=${encodeURIComponent(text)}`;
      mailText.textContent = "Email: " + S.contact.email;
    }
    form.hidden = true; done.hidden = false; done.focus();
  });
  $("copy").addEventListener("click", async (e) => {
    const b = e.currentTarget;
    try { await navigator.clipboard.writeText($("out").textContent); b.textContent = "Copied"; }
    catch { b.textContent = "Select the text above to copy"; }
    setTimeout(() => (b.textContent = "Copy message"), 2200);
  });
  $("again").addEventListener("click", () => {
    form.reset();
    form.querySelectorAll("input,select,textarea").forEach((f) => f.dispatchEvent(new Event("input", { bubbles: true })));
    done.hidden = true; form.hidden = false; $("f-name").focus();
  });

  /* ---------- Footer contact ---------- */
  const c = S.contact, out = [];
  if (c.phone) out.push(`<a href="tel:${esc(c.phone.replace(/[^\d+]/g, ""))}">${esc(c.phone)}</a>`);
  if (c.email) out.push(`<a href="mailto:${esc(c.email)}">${esc(c.email)}</a>`);
  if (c.instagram) out.push(`<a href="${esc(c.instagram)}" target="_blank" rel="noopener">Instagram</a>`);
  if (c.youtube) out.push(`<a href="${esc(c.youtube)}" target="_blank" rel="noopener">YouTube</a>`);
  if (c.city) out.push(`<span>${esc(c.city)}</span>`);
  if (!out.length) out.push('<a href="#book">Send an enquiry</a>');
  $("contact").innerHTML = out.join("");
}
