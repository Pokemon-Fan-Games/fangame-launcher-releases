// Catálogo público en la portada: rejilla de juegos con un solo botón por tarjeta.
// El botón intenta abrir la ficha en el launcher (fangame://game/<id>); si la
// página no pierde foco ni visibilidad en 1,5 s, el botón pasa a «Conseguir la app» y
// enlaza a #descargar. La API se recorre completa para ordenar por fecha de subida
// (la más reciente primero) y «Ver más» pagina en el cliente de 12 en 12. Si la API
// falla o no devuelve juegos, la sección entera se oculta sin errores. Todo el texto
// de la API se inserta con textContent.
(() => {
  const API_URL = "https://makers-fangames-launcher.dpserver.es/api/v1/games/";
  const PAGE_SIZE = 12;
  const FETCH_LIMIT = 100;
  const LAUNCH_DELAY_MS = 1500;
  const ID_PATTERN = /^[a-z0-9][a-z0-9_-]*$/;
  const EMAIL_PATTERN = /[^\s@]+@[^\s@]+/;

  function safeCoverUrl(value) {
    if (typeof value !== "string") return null;
    try {
      const url = new URL(value);
      return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
    } catch {
      return null;
    }
  }

  // Un solo estado por tarjeta: la pausa o el abandono importan más que la versión.
  function stateKey(raw) {
    if (raw.development_state === "on_hold" || raw.development_state === "abandoned") return raw.development_state;
    return ["complete", "demo", "beta", "announced"].includes(raw.status) ? raw.status : null;
  }

  // Sin autores, el crédito de respaldo es el usuario de la cuenta propietaria; nunca un correo.
  function fallbackMaker(raw) {
    if (typeof raw.maker !== "string") return "";
    const maker = raw.maker.trim();
    return maker && !EMAIL_PATTERN.test(maker) ? maker : "";
  }

  function uploadTime(raw) {
    if (typeof raw.updated_at !== "string") return null;
    const time = Date.parse(raw.updated_at);
    return Number.isFinite(time) ? time : null;
  }

  function normalizeGame(raw) {
    if (!raw || typeof raw !== "object") return null;
    const id = typeof raw.id === "string" ? raw.id : "";
    const title = typeof raw.title === "string" ? raw.title.trim() : "";
    if (!ID_PATTERN.test(id) || !title) return null;
    const authors = Array.isArray(raw.authors)
      ? raw.authors.filter(author => typeof author === "string" && author.trim()).map(author => author.trim())
      : [];
    return {
      id,
      title,
      state: stateKey(raw),
      makers: authors.length ? authors.join(", ") : fallbackMaker(raw),
      cover: raw.cover_adults_only === true ? null : safeCoverUrl(raw.cover_url),
      updatedAt: uploadTime(raw),
    };
  }

  // Más reciente primero; sin fecha válida queda al final y los empates mantienen el orden de la API.
  function sortByUpload(list) {
    return [...list].sort((a, b) => {
      const x = a.updatedAt ?? null;
      const y = b.updatedAt ?? null;
      if (x === y) return 0;
      if (x === null) return 1;
      if (y === null) return -1;
      return y - x;
    });
  }

  function deepLink(id) {
    return typeof id === "string" && ID_PATTERN.test(id) ? `fangame://game/${id}` : null;
  }

  function listUrl(cursor, limit = PAGE_SIZE) {
    const url = new URL(API_URL);
    url.searchParams.set("limit", String(limit));
    if (cursor) url.searchParams.set("cursor", cursor);
    return url.href;
  }

  function stateLabel(state) {
    switch (state) {
      case "complete": return FangameI18n.t("games.state.complete", undefined, "Completo");
      case "demo": return FangameI18n.t("games.state.demo", undefined, "Demo");
      case "beta": return FangameI18n.t("games.state.beta", undefined, "Beta");
      case "announced": return FangameI18n.t("games.state.announced", undefined, "Anunciado");
      case "on_hold": return FangameI18n.t("games.state.on_hold", undefined, "En pausa");
      case "abandoned": return FangameI18n.t("games.state.abandoned", undefined, "Abandonado");
      default: return "";
    }
  }

  function openLabel() {
    return FangameI18n.t("games.open", undefined, "Abrir en la app");
  }

  function downloadLabel() {
    return FangameI18n.t("games.download", undefined, "Conseguir la app");
  }

  function coverPlaceholder(game, doc) {
    const initial = doc.createElement("span");
    initial.className = "game-initial";
    initial.setAttribute("aria-hidden", "true");
    initial.textContent = Array.from(game.title)[0] || "?";
    return initial;
  }

  function coverNode(game, doc) {
    const wrap = doc.createElement("div");
    wrap.className = "game-cover";
    if (game.cover) {
      const img = doc.createElement("img");
      img.src = game.cover;
      img.alt = "";
      img.width = 640;
      img.height = 400;
      img.loading = "lazy";
      img.decoding = "async";
      img.addEventListener("error", () => {
        wrap.replaceChildren(coverPlaceholder(game, doc));
      });
      wrap.append(img);
    } else {
      wrap.append(coverPlaceholder(game, doc));
    }
    return wrap;
  }

  function buildCard(game, doc) {
    const card = doc.createElement("article");
    card.className = "card game-card";
    card.append(coverNode(game, doc));
    const body = doc.createElement("div");
    body.className = "game-body";
    const title = doc.createElement("h3");
    title.textContent = game.title;
    body.append(title);
    const meta = doc.createElement("p");
    meta.className = "game-meta";
    const label = stateLabel(game.state);
    if (label) {
      const chip = doc.createElement("span");
      chip.className = "game-state";
      // The badge takes the launcher's colour for this state.
      chip.setAttribute("data-state", game.state);
      chip.textContent = label;
      meta.append(chip);
    }
    if (game.makers) {
      const maker = doc.createElement("span");
      maker.className = "game-maker";
      maker.textContent = game.makers;
      maker.title = game.makers;
      meta.append(maker);
    }
    if (meta.children.length) body.append(meta);
    const action = doc.createElement("button");
    action.type = "button";
    action.className = "btn primary game-action";
    action.textContent = openLabel();
    body.append(action);
    card.append(body);
    return { card, action };
  }

  // Vigila si la página pierde foco/visibilidad tras intentar el esquema.
  function launchWatch({ win, doc, timers, delayMs, onFallback }) {
    let left = false;
    let done = false;
    const mark = () => { left = true; };
    const onVisibility = () => { if (doc.visibilityState === "hidden") mark(); };
    win.addEventListener("blur", mark);
    win.addEventListener("pagehide", mark);
    doc.addEventListener("visibilitychange", onVisibility);
    const timer = timers.setTimeout(() => {
      cleanup();
      if (!left) onFallback();
    }, delayMs);
    function cleanup() {
      if (done) return;
      done = true;
      timers.clearTimeout(timer);
      win.removeEventListener("blur", mark);
      win.removeEventListener("pagehide", mark);
      doc.removeEventListener("visibilitychange", onVisibility);
    }
    return { cancel: cleanup, pageLeft: () => left };
  }

  function attachAction(action, game, { win, doc, timers, delayMs = LAUNCH_DELAY_MS, onFallback }) {
    let fellBack = false;
    const toDownload = () => {
      if (fellBack) return;
      fellBack = true;
      if (onFallback) onFallback();
      const link = doc.createElement("a");
      link.className = "btn primary game-action";
      link.href = "#descargar";
      link.textContent = downloadLabel();
      action.replaceWith(link);
    };
    action.addEventListener("click", () => {
      const target = deepLink(game.id);
      if (!target) { toDownload(); return; }
      launchWatch({ win, doc, timers, delayMs, onFallback: toDownload });
      win.location.href = target;
    });
    return { toDownload, hasFallenBack: () => fellBack };
  }

  function init() {
    const section = document.getElementById("juegos");
    const grid = document.getElementById("games-grid");
    const more = document.getElementById("games-more");
    const navLink = document.getElementById("nav-juegos");
    if (!section || !grid || !more) return;

    let games = [];
    let shown = 0;
    const fallbackIds = new Set();
    // setTimeout exige this === window: se envuelve para poder pasarlo como objeto.
    const deps = { win: window, doc: document, timers: { setTimeout: (fn, ms) => setTimeout(fn, ms), clearTimeout: id => clearTimeout(id) } };

    function hide() {
      section.hidden = true;
      if (navLink) navLink.hidden = true;
    }

    function renderCards(list, append) {
      if (!append) grid.replaceChildren();
      for (const game of list) {
        const { card, action } = buildCard(game, document);
        const controller = attachAction(action, game, { ...deps, onFallback: () => fallbackIds.add(game.id) });
        if (fallbackIds.has(game.id)) controller.toDownload();
        grid.append(card);
      }
    }

    function renderNextPage() {
      const next = games.slice(shown, shown + PAGE_SIZE);
      renderCards(next, shown > 0);
      shown += next.length;
      more.hidden = shown >= games.length;
    }

    async function fetchPage(cursorValue) {
      const response = await fetch(listUrl(cursorValue, FETCH_LIMIT), { headers: { Accept: "application/json" } });
      if (!response.ok) throw new Error("games");
      const data = await response.json();
      const results = Array.isArray(data && data.results) ? data.results : [];
      const next = data && typeof data.next_cursor === "string" && data.next_cursor ? data.next_cursor : null;
      return { games: results.map(normalizeGame).filter(Boolean), next };
    }

    async function fetchAll() {
      const all = [];
      const seen = new Set();
      let cursorValue = null;
      do {
        const page = await fetchPage(cursorValue);
        for (const game of page.games) {
          if (seen.has(game.id)) continue;
          seen.add(game.id);
          all.push(game);
        }
        cursorValue = page.next;
      } while (cursorValue);
      return sortByUpload(all);
    }

    async function load() {
      try {
        games = await fetchAll();
        if (!games.length) { hide(); return; }
        shown = 0;
        renderNextPage();
        section.hidden = false;
        if (navLink) navLink.hidden = false;
      } catch {
        hide();
      }
    }

    more.addEventListener("click", () => {
      if (shown >= games.length) return;
      renderNextPage();
    });

    FangameI18n.onChange(() => {
      if (!section.hidden) renderCards(games.slice(0, shown), false);
    });

    load();
  }

  globalThis.FangameGames = { safeCoverUrl, stateKey, normalizeGame, sortByUpload, deepLink, listUrl, buildCard, attachAction, launchWatch };
  if (typeof document !== "undefined" && typeof fetch === "function") init();
})();