import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const script = await readFile(new URL('../docs/games.js', import.meta.url), 'utf8');

// --- DOM simulado mínimo -----------------------------------------------
function element(tag) {
  return {
    tag,
    children: [],
    attrs: {},
    listeners: {},
    className: '',
    textContent: '',
    hidden: false,
    disabled: false,
    href: '',
    append(...nodes) { this.children.push(...nodes); },
    replaceChildren(...nodes) { this.children = [...nodes]; },
    replaceWith(node) { this.replacedWith = node; },
    setAttribute(name, value) { this.attrs[name] = value; },
    getAttribute(name) { return name in this.attrs ? this.attrs[name] : null; },
    addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); },
    removeEventListener(type, fn) { this.listeners[type] = (this.listeners[type] ?? []).filter(f => f !== fn); },
    click() { for (const fn of this.listeners.click ?? []) fn({}); },
  };
}

function harness() {
  const doc = {
    createElement: tag => element(tag),
    visibilityState: 'visible',
    listeners: {},
    addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); },
    removeEventListener(type, fn) { this.listeners[type] = (this.listeners[type] ?? []).filter(f => f !== fn); },
    emit(type) { for (const fn of this.listeners[type] ?? []) fn({}); },
  };
  const context = {
    document: doc,
    URL,
    console,
    FangameI18n: { t: (key, vars, fallback) => fallback, getLang: () => 'es', onChange() {} },
  };
  vm.runInNewContext(script, context);
  return { api: context.FangameGames, doc };
}

function fakeWindow() {
  return {
    location: { href: '' },
    listeners: {},
    addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); },
    removeEventListener(type, fn) { this.listeners[type] = (this.listeners[type] ?? []).filter(f => f !== fn); },
    emit(type) { for (const fn of this.listeners[type] ?? []) fn({}); },
  };
}

function fakeTimers() {
  const pending = new Map();
  let nextId = 1;
  return {
    api: {
      setTimeout: (fn, ms) => { const id = nextId++; pending.set(id, { fn, ms }); return id; },
      clearTimeout: id => pending.delete(id),
    },
    runAll() { for (const { fn } of [...pending.values()]) fn(); pending.clear(); },
    size: () => pending.size,
  };
}

const rawGame = {
  id: 'pokemon-axon',
  title: 'Pokémon Axón',
  status: 'beta',
  development_state: 'active',
  authors: ['Jorgefptdc', '  ', 7],
  cover_url: 'https://makers-fangames-launcher.dpserver.es/media/covers/axon.webp',
};

// --- Normalización y datos ----------------------------------------------
test('normalizeGame conserva id, título, estado, makers, portada http(s) y fecha de subida', () => {
  const { api } = harness();
  const raw = { ...rawGame, updated_at: '2026-12-20T20:30:43.606622+00:00' };
  const game = api.normalizeGame(raw);
  assert.equal(game.id, 'pokemon-axon');
  assert.equal(game.title, 'Pokémon Axón');
  assert.equal(game.state, 'beta');
  assert.equal(game.makers, 'Jorgefptdc');
  assert.equal(game.cover, rawGame.cover_url);
  assert.equal(game.updatedAt, Date.parse(raw.updated_at));
  assert.equal(api.normalizeGame({ ...raw, updated_at: 'no-es-fecha' }).updatedAt, null);
  assert.equal(api.normalizeGame({ ...raw, updated_at: undefined }).updatedAt, null);
});

test('sortByUpload deja primero la fecha más reciente y al final las inválidas', () => {
  const { api } = harness();
  const a = api.normalizeGame({ ...rawGame, id: 'a', updated_at: '2026-12-19T10:00:00Z' });
  const b = api.normalizeGame({ ...rawGame, id: 'b', updated_at: '2026-12-21T10:00:00Z' });
  const c = api.normalizeGame({ ...rawGame, id: 'c', updated_at: '2026-12-19T10:00:00Z' });
  const d = api.normalizeGame({ ...rawGame, id: 'd', updated_at: null });
  const sorted = api.sortByUpload([d, a, b, c]);
  assert.equal(sorted.map(game => game.id).join(','), 'b,a,c,d');
});

test('normalizeGame descarta juegos sin id válido o sin título', () => {
  const { api } = harness();
  assert.equal(api.normalizeGame(null), null);
  assert.equal(api.normalizeGame({ ...rawGame, id: 'Pokemon X' }), null);
  assert.equal(api.normalizeGame({ ...rawGame, id: '../etc' }), null);
  assert.equal(api.normalizeGame({ ...rawGame, title: '   ' }), null);
  assert.equal(api.normalizeGame({ ...rawGame, title: 42 }), null);
});

test('normalizeGame usa authors y, sin ellos, el maker recortado', () => {
  const { api } = harness();
  assert.equal(api.normalizeGame({ ...rawGame, authors: ['Ana', 'Luis'], maker: 'cuenta' }).makers, 'Ana, Luis');
  assert.equal(api.normalizeGame({ ...rawGame, authors: [], maker: '  cuenta  ' }).makers, 'cuenta');
  assert.equal(api.normalizeGame({ ...rawGame, authors: ['  ', 7], maker: 'cuenta' }).makers, 'cuenta');
});

test('normalizeGame deja makers vacío si no hay maker utilizable', () => {
  const { api } = harness();
  const base = { ...rawGame, authors: [] };
  assert.equal(api.normalizeGame(base).makers, '');
  assert.equal(api.normalizeGame({ ...base, maker: null }).makers, '');
  assert.equal(api.normalizeGame({ ...base, maker: '' }).makers, '');
  assert.equal(api.normalizeGame({ ...base, maker: '   ' }).makers, '');
  assert.equal(api.normalizeGame({ ...base, maker: 42 }).makers, '');
  assert.equal(api.normalizeGame({ ...base, maker: ['cuenta'] }).makers, '');
});

test('normalizeGame descarta un maker con forma de correo', () => {
  const { api } = harness();
  assert.equal(api.normalizeGame({ ...rawGame, authors: [], maker: 'dueno@example.com' }).makers, '');
  assert.equal(api.normalizeGame({ ...rawGame, authors: [], maker: 'cuenta dueno@example.com' }).makers, '');
});

test('normalizeGame solo acepta portadas http(s) y respeta cover_adults_only', () => {
  const { api } = harness();
  assert.equal(api.normalizeGame({ ...rawGame, cover_url: 'javascript:alert(1)' }).cover, null);
  assert.equal(api.normalizeGame({ ...rawGame, cover_url: 'data:image/png;base64,x' }).cover, null);
  assert.equal(api.normalizeGame({ ...rawGame, cover_url: '/media/local.webp' }).cover, null);
  assert.equal(api.normalizeGame({ ...rawGame, cover_url: 'http://example.test/c.webp' }).cover, 'http://example.test/c.webp');
  assert.equal(api.normalizeGame({ ...rawGame, cover_adults_only: true }).cover, null);
  assert.equal(api.normalizeGame({ ...rawGame, cover_url: null }).cover, null);
});

test('stateKey prioriza pausa y abandono sobre el estado de la versión', () => {
  const { api } = harness();
  assert.equal(api.stateKey({ status: 'complete', development_state: 'on_hold' }), 'on_hold');
  assert.equal(api.stateKey({ status: 'beta', development_state: 'abandoned' }), 'abandoned');
  assert.equal(api.stateKey({ status: 'demo', development_state: 'active' }), 'demo');
  assert.equal(api.stateKey({ status: 'announced' }), 'announced');
  assert.equal(api.stateKey({ status: 'raro' }), null);
  assert.equal(api.stateKey({}), null);
});

test('deepLink solo construye el esquema para ids válidos', () => {
  const { api } = harness();
  assert.equal(api.deepLink('pokemon-axon'), 'fangame://game/pokemon-axon');
  assert.equal(api.deepLink('marea_roja-2'), 'fangame://game/marea_roja-2');
  assert.equal(api.deepLink('Pokemon X'), null);
  assert.equal(api.deepLink('x/y'), null);
  assert.equal(api.deepLink(''), null);
  assert.equal(api.deepLink(12), null);
});

test('listUrl pagina con limit y cursor codificado', () => {
  const { api } = harness();
  assert.equal(api.listUrl(null), 'https://makers-fangames-launcher.dpserver.es/api/v1/games/?limit=12');
  const url = new URL(api.listUrl('InBva2Ei:abc-_123'));
  assert.equal(url.searchParams.get('limit'), '12');
  assert.equal(url.searchParams.get('cursor'), 'InBva2Ei:abc-_123');
});

// --- Tarjetas ------------------------------------------------------------
test('buildCard inserta los textos de la API como texto, nunca como HTML', () => {
  const { api, doc } = harness();
  const hostile = api.normalizeGame({ ...rawGame, title: '<img src=x onerror=alert(1)>', authors: ['<script>'] });
  const { card } = api.buildCard(hostile, doc);
  const body = card.children[1];
  const title = body.children[0];
  assert.equal(title.tag, 'h3');
  assert.equal(title.textContent, '<img src=x onerror=alert(1)>');
  const maker = body.children[1].children.find(node => node.className === 'game-maker');
  assert.equal(maker.textContent, '<script>');
  assert.equal(maker.title, '<script>');
  assert.doesNotMatch(script, /innerHTML/);
});

test('buildCard pinta portada, estado, maker y un solo botón', () => {
  const { api, doc } = harness();
  const { card, action } = api.buildCard(api.normalizeGame(rawGame), doc);
  assert.equal(card.tag, 'article');
  const cover = card.children[0];
  assert.equal(cover.className, 'game-cover');
  assert.equal(cover.children[0].tag, 'img');
  assert.equal(cover.children[0].src, rawGame.cover_url);
  assert.equal(cover.children[0].alt, '');
  const body = card.children[1];
  const chip = body.children[1].children.find(node => node.className === 'game-state');
  assert.equal(chip.textContent, 'Beta');
  assert.equal(action.tag, 'button');
  assert.equal(action.textContent, 'Abrir en la app');
  assert.equal(card.children.length, 2);
});

test('buildCard usa la inicial como placeholder cuando no hay portada', () => {
  const { api, doc } = harness();
  const game = api.normalizeGame({ ...rawGame, cover_url: null });
  const { card } = api.buildCard(game, doc);
  const placeholder = card.children[0].children[0];
  assert.equal(placeholder.tag, 'span');
  assert.equal(placeholder.textContent, 'P');
  assert.equal(placeholder.getAttribute('aria-hidden'), 'true');
});

test('buildCard omite el chip si el estado es desconocido y el maker si está vacío', () => {
  const { api, doc } = harness();
  const game = api.normalizeGame({ ...rawGame, status: 'raro', authors: [] });
  const { card } = api.buildCard(game, doc);
  const body = card.children[1];
  assert.equal(body.children.length, 2);
  assert.equal(body.children[0].tag, 'h3');
  assert.equal(body.children[1].tag, 'button');
});

// --- Botón: esquema y fallback ------------------------------------------
function actionHarness(game = rawGame) {
  const { api, doc } = harness();
  const win = fakeWindow();
  const timers = fakeTimers();
  const { action } = api.buildCard(api.normalizeGame(game), doc);
  const controller = api.attachAction(action, api.normalizeGame(game), { win, doc, timers: timers.api, delayMs: 1500 });
  return { api, doc, win, timers, action, controller };
}

test('el botón intenta fangame://game/<id> y sin señales pasa a «Conseguir la app» tras 1,5 s', () => {
  const { doc, win, timers, action } = actionHarness();
  action.click();
  assert.equal(win.location.href, 'fangame://game/pokemon-axon');
  assert.equal(action.replacedWith, undefined);
  timers.runAll();
  const link = action.replacedWith;
  assert.equal(link.tag, 'a');
  assert.equal(link.href, '#descargar');
  assert.equal(link.textContent, 'Conseguir la app');
  assert.equal(win.listeners.blur.length, 0);
  assert.equal(doc.listeners.visibilitychange.length, 0);
});

test('blur, visibilitychange oculto y pagehide cancelan el fallback', () => {
  for (const signal of ['blur', 'visibility', 'pagehide']) {
    const { doc, win, timers, action } = actionHarness();
    action.click();
    if (signal === 'blur') win.emit('blur');
    if (signal === 'pagehide') win.emit('pagehide');
    if (signal === 'visibility') { doc.visibilityState = 'hidden'; doc.emit('visibilitychange'); }
    timers.runAll();
    assert.equal(action.replacedWith, undefined, `Señal: ${signal}`);
  }
});

test('visibilitychange visible no cuenta como salida', () => {
  const { doc, timers, action } = actionHarness();
  action.click();
  doc.emit('visibilitychange');
  timers.runAll();
  assert.equal(action.replacedWith.tag, 'a');
});

test('un id inválido ofrece «Conseguir la app» sin navegar', () => {
  const { api, doc } = harness();
  const win = fakeWindow();
  const timers = fakeTimers();
  const action = doc.createElement('button');
  api.attachAction(action, { id: 'NO VALIDO', title: 'X', state: null, makers: '', cover: null }, { win, doc, timers: timers.api, delayMs: 1500 });
  action.click();
  assert.equal(win.location.href, '');
  assert.equal(action.replacedWith.href, '#descargar');
  assert.equal(timers.size(), 0);
});

test('launchWatch limpia listeners y el temporizador al cancelar', () => {
  const { api, doc } = harness();
  const win = fakeWindow();
  const timers = fakeTimers();
  let fallbacks = 0;
  const watch = api.launchWatch({ win, doc, timers: timers.api, delayMs: 1500, onFallback: () => { fallbacks += 1; } });
  assert.equal(win.listeners.blur.length, 1);
  watch.cancel();
  assert.equal(win.listeners.blur.length, 0);
  assert.equal(win.listeners.pagehide.length, 0);
  assert.equal(doc.listeners.visibilitychange.length, 0);
  assert.equal(timers.size(), 0);
  timers.runAll();
  assert.equal(fallbacks, 0);
});

// --- Integración estática ------------------------------------------------
const html = await readFile(new URL('../docs/index.html', import.meta.url), 'utf8');

test('la sección juegos va entre capturas y descargas, oculta hasta que cargue', () => {
  const capturas = html.indexOf('id="capturas"');
  const juegos = html.indexOf('<section id="juegos" hidden>');
  const descargar = html.indexOf('id="descargar"');
  assert.ok(capturas > -1 && juegos > capturas && descargar > juegos);
  assert.match(html, /<a href="#juegos" id="nav-juegos" data-i18n="nav\.games" hidden>/);
  assert.match(html, /<button type="button" class="btn" id="games-more" data-i18n="games\.more" hidden>/);
  assert.match(html, /<script src="games\.js"><\/script>/);
  assert.ok(html.indexOf('src="games.js"') > html.indexOf('src="i18n.js"'));
});

test('el fallback enlaza a la sección de descargas real', () => {
  assert.match(script, /href = "#descargar"/);
  assert.ok(html.includes('id="descargar"'));
});