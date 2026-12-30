/* =========================================================
   Что поесть — interactions v6, без библиотек
   Скролл везде родной: колесо и палец не перехватываем. Со скроллом связаны две сцены —
   hero и заголовок отзывов; остальное — короткие появления один раз. Меню и окно доступа вытекают
   из своих кнопок (см. «ЖИДКОСТЬ» в конце файла).
   Двигаем только transform и opacity. Окна, слайды и появления — Web Animations: их ведёт
   видеокарта, они не ждут основной поток. Цикл requestAnimationFrame живёт, только пока
   что-то действительно движется.
   ========================================================= */
(() => {
  'use strict';

  const root = document.documentElement;
  const $ = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => [...c.querySelectorAll(s)];
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (t) => t * t * (3 - 2 * t);
  const easeOut = (t) => 1 - Math.pow(1 - t, 3);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const touch = matchMedia('(hover: none), (pointer: coarse)').matches;
  const deskMq = matchMedia('(min-width: 768px)');
  const isDesk = () => deskMq.matches;
  const passive = { passive: true };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const memo = {
    get: (k) => { try { return sessionStorage.getItem(k); } catch (e) { return null; } },
    set: (k, v) => { try { sessionStorage.setItem(k, v); } catch (e) { /* хранилище закрыто: обойдёмся */ } },
  };

  /* отдать управление браузеру между кусками работы, чтобы не было длинных задач */
  const pause = (() => {
    if (window.scheduler && scheduler.yield) return () => scheduler.yield();
    const q = [], ch = new MessageChannel();
    ch.port1.onmessage = () => q.shift()();
    return () => new Promise((r) => { q.push(r); ch.port2.postMessage(0); });
  })();

  /* следующий кадр; во вкладке в фоне кадров нет — идём дальше по таймеру */
  const frameDone = () => Promise.race([new Promise((r) => requestAnimationFrame(r)), sleep(400)]);

  /* ---------- короткие анимации ----------
     На элементе живёт одна: новая начинается с того места, где оборвалась прежняя. */
  const OUT = 'cubic-bezier(.2, .8, .2, 1)', IN = 'cubic-bezier(.5, 0, .8, .4)', INOUT = 'cubic-bezier(.65, 0, .35, 1)';
  const live = new WeakMap();
  const cur = (el) => { const c = getComputedStyle(el); return { transform: c.transform === 'none' ? 'translate(0px, 0px)' : c.transform, opacity: c.opacity }; };
  const stop = (el) => { const a = live.get(el); if (a) { live.delete(el); a.cancel(); } };
  const play = (el, frames, ms, easing, done, delay = 0) => {
    stop(el);
    if (!el.animate) { if (done) done(); return; }
    const a = el.animate(frames, { duration: reduce ? 1 : ms, delay: reduce ? 0 : delay, easing, fill: 'both' });
    live.set(el, a);
    a.onfinish = () => { if (live.get(el) !== a) return; if (done) done(); live.delete(el); a.cancel(); };
  };
  // стиль пишется, только если значение поменялось: меньше пересчёта стилей и записей для Вебвизора
  const css = (el, prop, v) => { const c = el._st || (el._st = {}); if (c[prop] !== v) { c[prop] = v; el.style[prop] = v; } };

  /* =====================================================
     СТАРТ. Пока на html стоит boot, части страницы [data-lay] скрыты, а поверх — заставка: логотип и «Что ——— поесть».
     Раньше браузер раскладывал всю страницу одним куском (на телефоне около секунды), и дважды: сначала
     системными шрифтами, потом нашими. Теперь по порядку: шрифты → раскладка по одной части → механика →
     кадр и видео первого экрана → заставка расходится. Линия прибавляет пятую часть, когда закончился
     настоящий этап, лишнего времени заставка не держит.
     ===================================================== */
  const pre = $('[data-pre]');
  const line = pre && $('[data-pre-line]', pre), STAGES = 5;
  const fast = root.classList.contains('boot-fast'); // в этой вкладке заставку уже видели
  const late = !root.classList.contains('boot');     // страховка из <head> открыла страницу раньше нас
  let filled = 0, fillAt = 0;
  const fill = () => {
    const n = ++filled, t = performance.now();
    if (!line || n > STAGES || fast || late) return;
    fillAt = Math.max(t, fillAt + 90); // этапы могут закончиться разом, а линия всё равно идёт, не прыгает
    setTimeout(() => { line.style.transform = `scaleX(${n / STAGES})`; pre.setAttribute('aria-valuenow', n); }, fillAt - t);
  };

  /* ---------- видео: сначала виден его же первый кадр картинкой, видео проявляется поверх,
     когда реально заиграло ---------- */
  const media = $('[data-hero-media]'), video = $('[data-hero-video]');
  let videoOn = false, inView = true, warming = false; // warming — идёт прогрев сцены под заставкой
  const playVideo = () => { if (!videoOn || !inView) return; const p = video.play(); if (p && p.catch) p.catch(() => {}); };
  if (video) video.addEventListener('playing', () => media.classList.add('is-playing'), { once: true });
  const loadVideo = () => new Promise((done) => {
    if (videoOn) { done(); return; }
    videoOn = true;
    video.addEventListener('playing', done, { once: true });
    video.addEventListener('error', done, { once: true });
    video.src = isDesk() ? 'assets/video/hero-face-wide.mp4' : 'assets/video/hero-face-640.mp4';
    video.preload = 'auto';
    playVideo();
  });
  /* стикеры вокруг карточки есть только на компьютере */
  const stickers = () => { if (isDesk()) $$('img[data-src]').forEach((im) => { im.src = im.dataset.src; delete im.dataset.src; }); };
  // экономия трафика или совсем медленная сеть: видео — только после первого действия человека
  const net = navigator.connection || {};
  const eager = !net.saveData && !/2g/.test(net.effectiveType || '');

  (video ? start() : init()).catch((err) => { console.error(err); if (window.krvFail) krvFail(); });

  async function start() {
    if (late) root.classList.add('js');
    // пусть заставка сначала нарисуется (во вкладке в фоне кадров нет — не ждём)
    const painted = () => Promise.race([new Promise((r) => requestAnimationFrame(() => setTimeout(r))), sleep(150)]);
    await painted();

    let fontsIn = false;
    const fonts = loadFonts().then(() => { fontsIn = true; });
    if (pre) Promise.race([loadFont('46px Lobster'), sleep(3000)]).then(() => pre.classList.add('is-type')); // слова заставки ждут только свой шрифт
    const im = $('.hero__poster img');
    const poster = im.decode ? im.decode().catch(() => {}) : Promise.resolve();
    await Promise.race([fonts, sleep(3000)]);
    fill();

    // Сначала первый экран: раскладываем его, сцена получает точные размеры, браузер рисует кадр. Потом видео
    // встаёт в очередь загрузки — раньше фотографий из блоков ниже: их браузер запросит, как только блоки появятся.
    // И только затем раскладываются остальные блоки
    const lay = async (list) => { for (const el of list) { el.classList.add('is-laid'); void el.offsetHeight; await pause(); } };
    const parts = late ? [] : $$('[data-lay]'), k = parts.findIndex((el) => el.matches('[data-steps]'));
    let started = Promise.resolve();
    await lay(parts.slice(0, k));
    const page = await init(async () => {
      if (late) return;
      if (!fast) await painted();
      if (!fast && eager) {
        const asked = new Promise((r) => video.addEventListener('loadstart', r, { once: true }));
        started = poster.then(loadVideo);
        await Promise.race([asked, sleep(150)]);
        stickers();
      }
      await lay(parts.slice(k));
      fill();
    });
    if (!fontsIn) fonts.then(page.resize);
    fill();

    await Promise.race([poster, sleep(2500)]);
    fill();
    // видео ждём недолго: пока не прошло 2 с от начала загрузки, но не меньше 0,4 с. Не успело — поверх кадра
    // проявится позже само. Это же время уходит на прогрев сцены; на компьютере начатый прогрев доводим до конца,
    // на это ещё до 0,9 с
    if (!fast && !late) {
      const wait = Math.max(400, 2000 - performance.now());
      await Promise.race([page.warm(Promise.race([started, sleep(wait)])), sleep(wait + (isDesk() ? 900 : 0))]);
    }
    fill();
    if (!fast && !late) { // линия доходит до конца
      const end = Math.max(performance.now(), fillAt + (reduce ? 60 : 560));
      await page.finish(end);
    }

    // окно cookie (consent.js) встаёт на место ещё под заставкой: первый экран открывается сразу вместе с ним
    root.classList.add('is-set');
    window.dispatchEvent(new Event('krv:set'));
    if (!fast && !late && pre) { pre.classList.add('is-done'); await sleep(reduce ? 1 : 170); } // логотип и строка гаснут

    page.enter();
    clearTimeout(window.krvTimer);
    memo.set('krv-seen', '1');
    root.classList.remove('boot');
    root.classList.add('ready');
    const theme = $('meta[name="theme-color"]');
    if (theme) theme.content = '#F7F5EC';
    if (pre) {
      pre.classList.add('is-lift');
      await sleep(reduce ? 60 : fast ? 260 : 820);
      pre.remove();
    }
    root.classList.add('is-open');
    window.dispatchEvent(new Event('krv:open')); // теперь можно запускать счётчик
    page.after();
  }

  function loadFont(f) { return document.fonts && document.fonts.load ? document.fonts.load(f, 'Что поесть Aa1«₽').catch(() => {}) : Promise.resolve(); }
  function loadFonts() {
    const noto = '40px "Noto Serif Display"';
    return Promise.all([noto, 'italic ' + noto, '16px Geist', '25px Lobster'].map(loadFont));
  }

  /* механика страницы; rest — раскладка блоков ниже первого экрана, когда сцена уже получила размеры */
  async function init(rest) {
    const nav = $('[data-nav]');
    const burger = $('[data-menu-open]');
    const menu = $('[data-menu]');
    const scrim = $('[data-scrim]');
    const dock = $('[data-dock]');
    const access = $('[data-access]');
    const rsheet = $('[data-rsheet]');
    const lb = $('[data-lb-modal]');
    const hero = $('[data-hero]');
    let menuOpen = false, accessOpen = false, rOpen = false, lbOpen = false;

    // пока открыто окно, страница под ним не листается (место под полосу прокрутки остаётся —
    // scrollbar-gutter в CSS, — поэтому ничего не прыгает вбок)
    const syncLock = () => {
      document.body.classList.toggle('is-locked', accessOpen || rOpen || lbOpen);
      root.classList.toggle('is-dim', accessOpen || rOpen);
      root.classList.toggle('is-dark', lbOpen);
    };

    let docked = !hero, up = 0;
    if (!hero) {
      // На внутренних страницах кнопка всегда внизу, без первого экрана и его прогрева.
      root.classList.add('ready', 'is-past');
      dock.classList.add('is-ready', 'is-docked');
      const back = $('[data-back]');
      back.addEventListener('click', (e) => {
        if (e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
        if (history.length > 1 && document.referrer && new URL(document.referrer).origin === location.origin) {
          e.preventDefault();
          history.back();
        }
      });
      const foot = $('[data-footer]');
      const tone = () => {
        const light = foot.getBoundingClientRect().top <= dock.offsetTop + dock.offsetHeight / 2 - up;
        dock.classList.toggle('is-light', light);
        dock.classList.toggle('is-foot', light);
      };
      window.addEventListener('scroll', tone, passive);
      window.addEventListener('resize', tone);
      window.addEventListener('krv:ck', ({ detail }) => {
        up = detail;
        document.body.style.setProperty('--up', -up + 'px');
        document.body.classList.toggle('dock-hidden', dock.offsetTop - up < nav.offsetTop + nav.offsetHeight + 12);
        tone();
      });
      tone();
      controls();
      tariffs();
      maker();
      return;
    }

    const heroSticky = $('[data-hero-sticky]');
    const frame = $('[data-hero-frame]');
    const shade = $('[data-hero-shade]');
    const content = $('[data-hero-content]');
    const ctaSlot = $('[data-cta-slot]');
    const floats = $$('[data-float]');
    const statement = $('[data-statement]');
    const [eyebrow, title, lead] = ['.hero__eyebrow', '.hero__title', '.hero__lead'].map((s) => $(s, content));
    const [hazeTop, hazeLow] = $$('body > .haze'), [inTop, inLow] = $$('.haze--in');
    /* =====================================================
       HERO-сцена: видео → карточка → улетает → фраза и текст
       Карточка — один блок со скруглением, двигается только его transform: ничего не перерисовывается,
       ни на компьютере, ни на телефоне (clip-path поверх видео давал рывки).
       Кадр внутри прижат к верху, поэтому лицо видно на всём пути.
       Всё считается в экранах прокрутки: u = 1 — прокручен один экран.
       ===================================================== */
    const spring = !touch && !reduce;
    const safeProbe = document.createElement('div');
    safeProbe.style.cssText = 'position:fixed;left:0;bottom:0;width:0;height:env(safe-area-inset-bottom);visibility:hidden;pointer-events:none';
    document.body.appendChild(safeProbe);
    const DOCK_GAP = 16;
    const H = { W: 1, H: 1, vh: 1, mob: false, cardW: 0, cardH: 0, cy: 0, bw: 1, over: 0, Fw: 1, fw1: 1, pad: 0, S1: 1, dy: 0, band: 0, air: 0, low: 0, s1: 1, f0: 0, f1: 1, dock: 1, full: 1, dist: 1, ctaY: 0, headY: 0, titleEnd: 0, dockH: 58, safe: 0 };
    // откуда выплывает стикер (x, y, поворот) и на сколько экранов улетает вверх
    const floatPath = [[-1, -0.6, -14, 0.95], [-1, 0.6, 12, 1.2], [1, -0.6, 12, 0.85], [1, 0.6, -12, 1.1]];
    // вылет карточки: мягко трогается и дальше идёт ровно, почти вровень с прокруткой — как обычное содержимое
    const RAMP = 0.35;
    const flight = (t) => (t < RAMP ? (t * t) / (2 * RAMP) : t - RAMP / 2) / (1 - RAMP / 2);

    const sizeHero = () => {
      // сначала все чтения, потом все записи
      const W = heroSticky.clientWidth || innerWidth;
      const h = heroSticky.clientHeight || innerHeight; // 100svh: не меняется, когда панель браузера прячется
      const last = statement.lastElementChild;          // фраза стоит на весь кадр, offsetTop без анимации
      const textEnd = last.offsetTop + last.offsetHeight;
      const under = lead.offsetTop + lead.offsetHeight + 6 - (innerHeight - hazeLow.offsetHeight); // на сколько размытие под кнопкой залезло бы на текст
      const band = hazeTop.offsetHeight, air = band - nav.offsetTop - nav.offsetHeight; // до какой линии размыто под шапкой и сколько это от её низа
      Object.assign(H, { W, H: h, vh: innerHeight, mob: !isDesk(), dockH: dock.offsetHeight || 58, safe: safeProbe.offsetHeight, ctaY: ctaSlot.offsetTop, headY: eyebrow.offsetTop, titleEnd: title.offsetTop + title.offsetHeight });
      let box, fr;
      if (H.mob) {
        // телефон: блок размером с итоговую карточку растянут на весь экран (углы — за его краями) и сжимается
        // к своему размеру, кадр внутри растянут обратно, поэтому сам не искажается.
        // Верх кадра (9%) — продолжение стены, в карточке его прячем
        const share = 112 / 1248, ar = 1248 / 640;
        H.cardW = Math.min(W * 0.84, h * 0.5); H.cardH = H.cardW * 1.34; H.cy = h * 0.5;
        H.bw = W + 64;                                                               // ширина блока на старте
        const k = Math.max(0, 1 - (32 * H.cardW) / (30 * H.bw));                     // сколько скругления (30px в CSS) осталось на экране:
        H.over = Math.ceil(((30 * h) / H.cardH) * (1 - Math.sqrt(1 - k * k))) + 2;   // на столько блок выше и ниже экрана
        H.fw1 = Math.max(H.cardW, H.cardH / (1 - share) / ar) * 1.01;                // ширина кадра в карточке
        const s0 = (H.bw - W) / (H.bw - H.cardW);                                    // в этот момент бока блока входят в экран:
        H.Fw = Math.ceil(Math.max(W + 2, (h + 2 * H.over) / ar, (W + 2 - s0 * H.fw1) / (1 - s0)));   // кадр к нему ещё шире экрана
        H.pad = H.fw1 * ar * share;
        H.s1 = 0.44; H.f0 = 0.4; H.f1 = 1.04; H.dock = 0.5;
        box = [(W - H.cardW) / 2, H.cy - H.cardH / 2, H.cardW, H.cardH];
        fr = { left: '50%', top: '0', width: H.Fw + 'px' };
      } else {
        // компьютер: карточка на высоту окна (на весь широкий экран исходник ~540 px рассыпался бы на пиксели),
        // дальше она уменьшается целиком, вместе с кадром. Верхние 5,5% кадра спрятаны за её краем
        const share = 78 / 1424, h0 = h - 32, w0 = Math.min(h0 * 0.8, W - 32);
        H.band = band; H.air = air; H.low = h - 16 - (H.ctaY - air); // размытие внутри карточки начинается над кнопкой там же, где общее
        css(inLow, 'height', H.low + 'px');
        H.S1 = Math.min(h * 0.66, 740) / h0;
        H.cardW = w0 * H.S1; H.cardH = h0 * H.S1; H.cy = h * 0.54; H.dy = H.cy - (16 + h0 / 2);
        // кадр на несколько пикселей заходит за края карточки: пока его край совпадал с краем карточки, он на ходу попадал
        // между пикселями, и видеокарта посреди первой прокрутки собирала сглаживание (0,15 с)
        const Fw = Math.max(w0 + 8, (((h0 + 6) / (1 - share)) * 1080) / 1424);
        H.s1 = 0.52; H.f0 = 0.46; H.f1 = 1.26; H.dock = 0.8;
        box = [(W - w0) / 2, 16, w0, h0];
        fr = { left: ((w0 - Fw) / 2).toFixed(1) + 'px', top: ((-Fw * 78) / 1080).toFixed(1) + 'px', width: Fw.toFixed(1) + 'px' };
        css(frame, 'transform', 'none');
      }
      H.dist = H.f1 * h;
      ['left', 'top', 'width', 'height'].forEach((k, i) => css(media, k, box[i].toFixed(1) + 'px'));
      Object.keys(fr).forEach((k) => css(frame, k, fr[k]));
      media.classList.add('is-card');
      hazeLow.style.setProperty('--text', Math.max(0, Math.ceil(under)) + 'px');
      // Ритм: лист шагов (margin-top: -100vh) выглядывает снизу, пока карточка уходит вверх, и к моменту, когда
      // фраза проявилась целиком (f = 0,92), стоит сразу под текстом. Там, где сцена догоняет прокрутку пружиной
      // (см. ниже), запас больше: лист едет вместе со страницей и на ходу опережает сцену
      H.full = H.f0 + (H.f1 - H.f0) * (0.92 * (1 - RAMP / 2) + RAMP / 2);
      const peek = clamp(textEnd + (spring ? 84 : 44), h * 0.6, h * 0.88);
      css(hero, 'height', Math.round(H.full * h + peek + h) + 'px');
      liftHero();
    };

    // кнопка: в hero её двигает JS (от верха кадра), внизу экрана — CSS (bottom), чтобы
    // она ехала вместе с панелью браузера и не «телепортировалась» после resize
    let first = null; // first — карточка с видео ещё под шапкой
    let dockY = 0; // up — на сколько она поднята над окном cookie, dockY — где стоит на первом экране
    const lowest = (n) => H.vh - H.dockH - DOCK_GAP - H.safe - n; // верх кнопки, когда она внизу экрана или над окном
    /* окно cookie закрыло низ первого экрана: текст поднимается вместе с кнопкой. Закрыл бы лицо — подзаголовок
       прячется, и заголовок встаёт сразу над кнопкой */
    const liftHero = () => {
      const y = lowest(up), face = 0.28 * (H.mob ? Math.max(H.H, H.W * 1.95) : H.H);
      let lift = up ? Math.max(0, H.ctaY - y) : 0;
      const tight = lift > 0 && H.headY - lift < face;
      if (tight) lift = Math.max(0, H.titleEnd + 20 - y);
      content.classList.toggle('is-tight', tight);
      content.classList.toggle('is-bare', tight && H.headY - lift < face);
      css(content, 'translate', lift ? `0 ${-Math.round(lift)}px` : '');
    };
    const setDocked = (v) => {
      if (v === docked) return;
      docked = v;
      // меняется точка отсчёта (была от верха кадра, стала от низа экрана), а место то же: переход transform на это время
      // выключаем, иначе кнопка на полсекунды улетает на экран вниз и выезжает обратно
      if (v) dock.style.transitionProperty = 'opacity, visibility, background-color, color';
      dock.classList.toggle('is-docked', v);
      if (v) { css(dock, 'transform', ''); void dock.offsetHeight; dock.style.transitionProperty = ''; }
    };

    /* Сама страница листается браузером как обычно, а сцена догоняет прокрутку пружиной без колебаний:
       щелчок колеса (100 px разом) превращается в одно плавное движение. Палец и «уменьшить движение» —
       без пружины: там прокрутка и так непрерывная. */
    let x = 0, v = 0, goal = 0, raf = 0, last = 0, w = 14;

    const renderHero = () => {
      let k = 1, edge = 0; // масштаб карточки и её верхний край на экране (компьютер)
      const u = x / H.H;
      const s = smooth(clamp(u / H.s1));
      const f = flight(clamp((u - H.f0) / (H.f1 - H.f0)));
      const lift = f * (H.cy + H.cardH / 2 + 40);
      if (H.mob) {
        const sx = lerp(H.bw, H.cardW, s) / H.cardW, sy = lerp(H.H + 2 * H.over, H.cardH, s) / H.cardH, fw = lerp(H.Fw, H.fw1, s);
        const top = lerp(-H.over, H.cy - H.cardH / 2 - H.pad, s);
        css(media, 'transform', `translate3d(0, ${(-lift).toFixed(1)}px, 0) scale(${sx.toFixed(5)}, ${sy.toFixed(5)})`);
        css(frame, 'transform', `translate3d(${(-fw / 2 / sx).toFixed(2)}px, ${((top - H.cy) / sy + H.cardH / 2).toFixed(2)}px, 0) scale(${(fw / H.Fw / sx).toFixed(5)}, ${(fw / H.Fw / sy).toFixed(5)})`);
      } else {
        k = lerp(1, H.S1, s);
        const dy = H.dy * s - lift;
        edge = 16 + dy + ((H.H - 32) * (1 - k)) / 2;
        css(media, 'transform', `translate3d(0, ${dy.toFixed(2)}px, 0) scale(${k.toFixed(5)})`);
        css(inTop, 'transform', `translate3d(0, ${((16 - edge) / k).toFixed(1)}px, 0)`); // размытие остаётся под шапкой
      }
      css(media, 'visibility', f >= 1 ? 'hidden' : 'visible');
      const under = H.mob ? u < 0.26 : u < H.s1 && edge < H.band;
      if (first !== under) { first = under; root.classList.toggle('is-first', first); root.classList.toggle('is-past', !first); } // какой блюр работает (.haze)
      css(shade, 'opacity', lerp(1, 0.2, s).toFixed(3));
      // фраза появляется, только когда карточка уже уходит вверх: за ней текст не просвечивает
      const t = clamp((f - 0.5) / 0.42);
      css(statement, 'visibility', t > 0 ? 'visible' : 'hidden');
      css(statement, 'opacity', t.toFixed(3));
      css(statement, 'transform', `translate3d(0, ${(44 * (1 - easeOut(t))).toFixed(1)}px, 0)`);
      const c = clamp(u / 0.2);
      css(content, 'opacity', (1 - c).toFixed(3));
      css(content, 'transform', `translate3d(0, ${(-50 * clamp(u / 0.3)).toFixed(1)}px, 0)`);
      css(content, 'visibility', c >= 1 ? 'hidden' : 'visible');
      if (!H.mob) floats.forEach((el, i) => {
        const e = easeOut(clamp((u - 0.1 - i * 0.04) / 0.36));
        const [dx, dy, rot, up] = floatPath[i];
        css(el, 'opacity', e.toFixed(3));
        css(el, 'transform', `translate3d(${((1 - e) * dx * H.W * 0.32).toFixed(1)}px, ${((1 - e) * dy * H.H * 0.25 - f * up * H.H).toFixed(1)}px, 0) rotate(${((1 - e) * rot).toFixed(2)}deg)`);
        css(el, 'visibility', e <= 0 || f >= 1 ? 'hidden' : 'visible');
      });
      if (!warming) setDocked(u >= H.dock);
      if (!docked) {
        const yDock = lowest(accessOpen ? 0 : up); // под открытое окно доступа она спускается на своё место
        // на телефоне кнопка сразу едет вниз экрана, чтобы не перекрывать карточку
        const yCard = H.mob ? yDock : Math.min(yDock, H.cy + H.cardH / 2 - H.dockH - 26);
        dockY = u < H.s1 ? lerp(Math.min(H.ctaY, yDock), yCard, s) : lerp(yCard, yDock, smooth(clamp((u - H.s1) / (H.dock - H.s1))));
        css(dock, 'transform', `translate3d(-50%, ${dockY.toFixed(1)}px, 0)`);
        // размытие под кнопкой идёт за ней вниз и выходит за край карточки
        if (!H.mob) css(inLow, 'transform', `translate3d(0, ${Math.max(0, (dockY - H.air - edge) / k - (H.H - 32) + H.low).toFixed(1)}px, 0)`);
      }
    };
    const step = (now) => {
      const dt = last ? clamp((now - last) / 1000, 0.001, 0.04) : 1 / 60;
      last = now;
      const d = x - goal, e = Math.exp(-w * dt), n = (v + w * d) * dt;
      x = goal + (d + n) * e;
      v = (v - w * n) * e;
      if (Math.abs(x - goal) < 0.3 && Math.abs(v) < 5) { x = goal; v = 0; raf = 0; } else raf = requestAnimationFrame(step);
      renderHero();
    };
    const follow = (jump) => {
      goal = clamp(scrollY, 0, H.dist);
      if (jump || !spring) { cancelAnimationFrame(raf); raf = 0; x = goal; v = 0; renderHero(); }
      else if (x !== goal && !raf) { last = 0; raf = requestAnimationFrame(step); }
    };
    sizeHero();
    follow(true);
    window.addEventListener('scroll', () => follow(false), passive);
    window.addEventListener('resize', () => { sizeHero(); follow(true); });
    // колесо со щелчками — мягче; тачпад и так отдаёт прокрутку мелкими порциями, там сцена держится ближе к пальцам
    if (spring) window.addEventListener('wheel', (e) => { w = e.deltaMode || (e.wheelDeltaY && e.wheelDeltaY % 120 === 0) ? 14 : 22; }, passive);
    new IntersectionObserver(([en]) => { inView = en.isIntersecting; if (inView) playVideo(); else if (videoOn) video.pause(); }).observe(media);
    dock.classList.add('is-ready');
    await rest();

    // кнопка на экране всегда; уходит она только в тарифах, там свои кнопки (rootMargin — полоса экрана, где блок считается текущим)
    new IntersectionObserver(([en]) => dock.classList.toggle('is-away', en.isIntersecting), { rootMargin: '-30% 0px -25% 0px' }).observe($('#pricing'));

    // над тёмным блоком она светлая. Какой блок под ней, говорят их верхние края: последний, кто поднялся выше её середины
    const tones = ['[data-steps]', '#app', '[data-footer]'].map((s) => $(s));
    let tone = null;
    const watchTone = () => {
      const above = new Set();
      if (tone) tone.disconnect();
      tone = new IntersectionObserver((list) => {
        list.forEach((en) => { if (en.isIntersecting) above.add(en.target); else above.delete(en.target); });
        const now = tones.filter((el) => above.has(el)).pop();
        dock.classList.toggle('is-light', !!now && now !== tones[1]);
        dock.classList.toggle('is-foot', now === tones[2]);
      }, { rootMargin: `0px 0px -${Math.round(DOCK_GAP + H.dockH / 2 + up)}px 0px` });
      tones.forEach((el) => tone.observe(el));
    };
    watchTone();

    // кромка тёмного блока или следующего за ним у самого верха экрана: размытие под шапкой гаснет, уехала — появляется.
    // Кромка самих шагов — значит, они стоят в экране: гаснет и размытие под кнопкой, рядом с ней их переключатель
    // На телефоне переключатель стоит у самой кнопки, поэтому размытие под ней ждёт, пока он не уйдёт из нижней части экрана
    const edges = new Set(), marks = $$('[data-edge]');
    let near = false;
    const calm = () => { nav.classList.toggle('is-still', edges.size > 0); nav.classList.toggle('is-stand', edges.has(marks[0]) || (near && !isDesk())); };
    const still = new IntersectionObserver((list) => {
      list.forEach((en) => { if (en.isIntersecting) edges.add(en.target); else edges.delete(en.target); });
      calm();
    }, { rootMargin: '0px 0px -92% 0px' });
    marks.forEach((el) => still.observe(el));
    new IntersectionObserver(([en]) => { near = en.isIntersecting; calm(); }, { rootMargin: '-72% 0px 0px 0px' }).observe($('[data-steps-tabs]'));

    // плавно на новое место, когда причина не прокрутка
    let gliding = 0;
    const glide = () => { if (docked) return; clearTimeout(gliding); dock.classList.add('is-gliding'); gliding = setTimeout(() => dock.classList.remove('is-gliding'), 520); renderHero(); };
    /* окно cookie встало внизу экрана или ушло (consent.js): кнопка и первый экран поднимаются над ним */
    window.addEventListener('krv:ck', ({ detail: n }) => {
      const room = lowest(n) > nav.offsetTop + nav.offsetHeight + 12;
      dock.classList.toggle('is-off', !room);
      if (!room || n === up) return;
      up = n;
      dock.style.setProperty('--up', -n + 'px');
      liftHero(); glide(); watchTone();
    });

    /* Размытие (.haze) дорогое, если видеокарта слабая или её нет совсем. Смотрим кадры первые шесть секунд после открытия
       (под размытием идёт видео) и во время прокрутки, отрезками по полторы секунды. Отрезок тяжёлый, если три четверти времени
       ушло на кадры дольше 50 мс и таких кадров не меньше 40% (под видео они чередуются с лёгкими). Два тяжёлых отрезка подряд
       или один, где кадры идут потоком и тяжёлых больше 70%, — размытие выключается до конца визита. Рывки холодного
       браузера (несколько очень долгих кадров), первый показ фото и 30 кадров в режиме экономии айфона сюда не попадают.
       Три нормальных отрезка в прокрутке — и проверка заканчивается */
    const checkHaze = () => {
      let on = false, rest = 0, was = false, at = 0, end = 0, n = 0, slow = 0, lag = 0, sum = 0, ok = 0;
      const tick = (t) => {
        const d = Math.min(t - at, 400); // дольше — это пауза страницы, а не отрисовка
        at = t;
        if (d > 0) { n++; sum += d; if (d > 50) { slow++; lag += d; } }
        if (sum > 1500) {
          const bad = lag > sum * 0.75 && slow > n * 0.4, off = bad && (was || (n > 12 && slow > n * 0.7));
          if (off) root.classList.add('no-haze');
          if (off || (!bad && !rest && ++ok === 3)) { window.removeEventListener('scroll', move); return; }
          was = bad;
          n = slow = lag = sum = 0;
          if (rest) rest--;
        }
        on = rest > 0 || t < end;
        if (on) requestAnimationFrame(tick);
      };
      const go = () => { if (!on) { on = true; at = performance.now(); requestAnimationFrame(tick); } };
      const move = () => { end = performance.now() + 150; go(); };
      window.addEventListener('scroll', move, passive);
      window.addEventListener('krv:open', () => { rest = 4; go(); }, { once: true });
    };
    checkHaze();

    const { menuFlow, accessFlow, placeAccess, showScrim, hideScrim, setMenu, openAccess, closeAccess } = controls();

    /* =====================================================
       Все отзывы — боттом-шит с колонками
       ===================================================== */
    const rbody = $('[data-rsheet-body]', rsheet);
    const rgrid = $('[data-rsheet-grid]', rsheet);
    const rItems = $$('.rsheet__item', rgrid);
    let rCols = 0, rOpener = null;
    const layoutReviews = () => {
      const wd = rgrid.clientWidth || innerWidth;
      const n = wd >= 900 ? 3 : wd >= 560 ? 2 : 1;
      if (n === rCols) return;
      rCols = n;
      const cols = [], hs = [];
      for (let i = 0; i < n; i++) { const c = document.createElement('div'); c.className = 'rsheet__col'; cols.push(c); hs.push(0); }
      // порядок важен (сильные отзывы сверху) → кладём в самую короткую колонку
      rItems.forEach((it) => {
        const im = $('img', it);
        const r = (+im.getAttribute('height') || 1) / (+im.getAttribute('width') || 1);
        const k = hs.indexOf(Math.min(...hs));
        cols[k].appendChild(it); hs[k] += r + 0.06;
      });
      rgrid.replaceChildren(...cols);
    };
    function openReviews(e) {
      if (rOpen) return;
      setMenu(false); closeAccess();
      const from = rsheet.hidden ? null : cur(rsheet);
      rOpen = true; rOpener = e && e.currentTarget ? e.currentTarget : null;
      syncLock(); showScrim();
      rsheet.hidden = false;
      layoutReviews();
      rbody.scrollTop = 0;
      play(rsheet, [from || { transform: `translateY(${rsheet.offsetHeight}px)` }, { transform: 'translateY(0px)' }], 480, OUT);
      setTimeout(() => { if (rOpen) $('.sheet__close', rsheet).focus({ preventScroll: true }); }, 300);
    }
    function closeReviews() {
      if (!rOpen) return Promise.resolve();
      rOpen = false;
      hideScrim();
      return new Promise((res) => {
        const from = cur(rsheet);
        rsheet.style.transform = '';
        play(rsheet, [from, { transform: `translateY(${rsheet.offsetHeight}px)` }], 340, IN, () => {
          rsheet.hidden = true; syncLock();
          if (rOpener) rOpener.focus({ preventScroll: true });
          res();
        });
      });
    }
    $$('[data-rsheet-open]').forEach((b) => b.addEventListener('click', openReviews));
    $('[data-close]', rsheet).addEventListener('click', () => closeReviews());
    $$('[data-open-access]').forEach((b) => b.addEventListener('click', () => { closeReviews().then(openAccess); }));
    window.addEventListener('resize', () => { if (rOpen) layoutReviews(); });
    await pause();

    /* =====================================================
       ОТЗЫВ НА ВЕСЬ ЭКРАН: крупное фото, снизу лента превью остальных.
       Листается стрелками, свайпом, клавишами и кликом по превью.
       ===================================================== */
    const lbStage = $('[data-lb-stage]', lb);
    const lbThumbs = $('[data-lb-thumbs]', lb);
    const shots = rItems.map((b) => ({ id: b.dataset.lb, alt: $('img', b).alt, small: $('img', b).getAttribute('src'), ar: b.dataset.fw / b.dataset.fh }));
    const fullSrc = (s) => `assets/img/rv/${s.id}-full.webp`;
    let lbI = -1, lbSlide = null, lbOpener = null, lbMoved = false, lbX = 0;
    const buildThumbs = () => {
      if (lbThumbs.children.length) return;
      shots.forEach((s, i) => {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'lb__thumb';
        b.setAttribute('aria-label', `Отзыв ${i + 1} из ${shots.length}`);
        const im = new Image(Math.round(168 * s.ar), 168); im.alt = ''; im.decoding = 'async'; im.src = `assets/img/rv/${s.id}-t.webp`;
        b.appendChild(im);
        b.addEventListener('click', () => showShot(i, Math.sign(i - lbI)));
        lbThumbs.appendChild(b);
      });
    };
    const showShot = (i, dir) => {
      const n = shots.length;
      i = (i + n) % n;
      if (i === lbI) return;
      lbI = i;
      const s = shots[i], old = lbSlide, x0 = lbX;
      const el = document.createElement('div');
      el.className = 'lb__slide';
      el.style.setProperty('--ar', s.ar.toFixed(4));
      const im = new Image();
      im.alt = s.alt; im.draggable = false;
      im.src = s.small; // уже загружена → видна сразу; большая подменяет её, когда готова
      el.appendChild(im);
      const big = new Image();
      big.src = fullSrc(s);
      (big.decode ? big.decode() : Promise.resolve()).then(() => { im.src = big.src; }, () => {});
      lbStage.appendChild(el);
      lbSlide = el; lbX = 0;
      if (old) play(old, [cur(old), { transform: `translateX(${x0 - dir * 60}px)`, opacity: 0 }], 200, 'ease-in', () => old.remove());
      play(el, [{ transform: `translateX(${dir * 80}px) scale(${dir ? 1 : 0.96})`, opacity: 0 }, { transform: 'translateX(0px) scale(1)', opacity: 1 }], 380, OUT);
      [...lbThumbs.children].forEach((b, k) => { if (k === i) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
      const th = lbThumbs.children[i];
      lbThumbs.scrollTo({ left: th.offsetLeft - (lbThumbs.clientWidth - th.offsetWidth) / 2, behavior: dir && !reduce ? 'smooth' : 'auto' });
      // соседние фото — заранее, чтобы листалось без ожидания
      [i + 1, i - 1].forEach((k) => { new Image().src = fullSrc(shots[(k + n) % n]); });
    };
    const openLb = (id, opener) => {
      const i = shots.findIndex((s) => s.id === id);
      if (i < 0 || lbOpen) return;
      setMenu(false);
      lbOpen = true; lbOpener = opener; lbI = -1;
      syncLock();
      lb.hidden = false;
      buildThumbs();
      lbStage.replaceChildren(); lbSlide = null; lbX = 0;
      showShot(i, 0);
      play(lb, [{ opacity: 0 }, { opacity: 1 }], 250, 'ease');
      $('[data-lb-close]', lb).focus({ preventScroll: true });
    };
    const closeLb = () => {
      if (!lbOpen) return;
      lbOpen = false;
      play(lb, [{ opacity: cur(lb).opacity }, { opacity: 0 }], 200, 'ease', () => { lb.hidden = true; lbStage.replaceChildren(); lbSlide = null; syncLock(); if (lbOpener) lbOpener.focus({ preventScroll: true }); });
    };
    document.addEventListener('click', (e) => { const b = e.target.closest('[data-lb]'); if (b) openLb(b.dataset.lb, b); });
    $('[data-lb-close]', lb).addEventListener('click', closeLb);
    $('[data-lb-prev]', lb).addEventListener('click', () => showShot(lbI - 1, -1));
    $('[data-lb-next]', lb).addEventListener('click', () => showShot(lbI + 1, 1));
    lbStage.addEventListener('click', (e) => { if (!lbMoved && e.target.tagName !== 'IMG') closeLb(); });
    lbThumbs.addEventListener('wheel', (e) => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { lbThumbs.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });
    swipe(lbStage, {
      start: () => { lbMoved = false; },
      move: (dx) => { lbMoved = true; if (!lbSlide) return; stop(lbSlide); lbX = dx; lbSlide.style.transform = `translateX(${dx}px)`; },
      end: (dx, quick) => {
        if (Math.abs(dx) > 70 || quick) showShot(lbI + (dx < 0 ? 1 : -1), dx < 0 ? 1 : -1);
        else if (lbSlide) { const from = cur(lbSlide); lbSlide.style.transform = ''; lbX = 0; play(lbSlide, [from, { transform: 'translateX(0px)', opacity: 1 }], 300, OUT); }
      },
    });

    /* ---------- свайп влево/вправо (вертикальный жест остаётся прокрутке) ---------- */
    function swipe(el, { start: begin, move, end }) {
      let x0 = 0, y0 = 0, dx = 0, t0 = 0, id = null, on = false;
      el.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse' && e.button) return; id = e.pointerId; x0 = e.clientX; y0 = e.clientY; dx = 0; on = false; t0 = performance.now(); if (begin) begin(); });
      el.addEventListener('pointermove', (e) => {
        if (e.pointerId !== id) return;
        dx = e.clientX - x0;
        if (!on) {
          if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(e.clientY - y0) * 1.2) return;
          on = true; el.setPointerCapture(id);
        }
        if (move) move(dx);
      });
      const fin = (e) => {
        if (e.pointerId !== id) return;
        id = null;
        if (on && end) end(dx, e.type === 'pointerup' && Math.abs(dx) > 28 && Math.abs(dx) / Math.max(1, performance.now() - t0) > 0.5);
        on = false;
      };
      el.addEventListener('pointerup', fin);
      el.addEventListener('pointercancel', fin);
    }

    /* ---------- шит отзывов на телефоне и окно доступа закрываются свайпом вниз в любом месте.
       Если содержимое под пальцем прокручено не до верха — палец просто листает его. Окно доступа не съезжает,
       а утекает обратно в кнопку вслед за пальцем (flow). ---------- */
    function draggable(sheet, close, scroller, flow) {
      const put = (dy) => { if (flow) flow.drag(dy); else sheet.style.transform = dy ? `translateY(${dy}px)` : ''; };
      let x0 = 0, y0 = 0, mode = 0; // 0 — ещё не ясно, 1 — тянем шит, -1 — обычный скролл
      let dy = 0, v = 0, at = 0;    // сколько протянули, скорость пальца сейчас (px/мс), когда он двигался в последний раз
      const grab = () => { dy = v = 0; stop(sheet); };
      const pull = (d) => { const n = performance.now(); d = Math.max(0, d); v = lerp(v, (d - dy) / Math.max(4, n - at), 0.6); at = n; dy = d; put(d); };
      const release = () => {
        // закрываем, если утянули далеко (и не ведут обратно) или резко смахнули в последний момент
        if ((dy > 110 && v > -0.3) || (dy > 24 && v > 0.5 && performance.now() - at < 90)) { close(); return; }
        if (flow) { flow.open(); return; }
        const from = cur(sheet); put(0); play(sheet, [from, { transform: 'translateY(0px)', opacity: 1 }], 340, OUT);
      };
      sheet.addEventListener('touchstart', (e) => {
        if ((isDesk() && !flow) || e.touches.length > 1) { mode = -1; return; }
        const t = e.touches[0]; x0 = t.clientX; y0 = t.clientY; at = performance.now();
        mode = scroller.contains(e.target) && scroller.scrollTop > 0 ? -1 : 0;
      }, passive);
      sheet.addEventListener('touchmove', (e) => {
        if (mode < 0) return;
        const t = e.touches[0];
        if (mode === 0) {
          const ddx = t.clientX - x0, ddy = t.clientY - y0;
          if (Math.abs(ddx) < 8 && Math.abs(ddy) < 8) { at = performance.now(); return; }
          if (ddy <= 0 || Math.abs(ddx) > Math.abs(ddy)) { mode = -1; return; }
          mode = 1; y0 += 8; grab(); // первые 8 px ушли на то, чтобы понять направление
        }
        e.preventDefault();
        pull(t.clientY - y0);
      }, { passive: false });
      const end = () => { const was = mode; mode = 0; if (was === 1) release(); };
      sheet.addEventListener('touchend', end);
      sheet.addEventListener('touchcancel', end);
      // мышью (узкое окно на компьютере) — за ручку сверху
      const handle = $('[data-drag-handle]', sheet);
      if (!handle) return;
      let on = false, my = 0;
      handle.addEventListener('pointerdown', (e) => { if (isDesk() || e.pointerType !== 'mouse') return; on = true; my = e.clientY; at = performance.now(); handle.setPointerCapture(e.pointerId); grab(); });
      handle.addEventListener('pointermove', (e) => { if (on) pull(e.clientY - my); });
      const mend = () => { if (!on) return; on = false; release(); };
      handle.addEventListener('pointerup', mend);
      handle.addEventListener('pointercancel', mend);
    }
    draggable(rsheet, closeReviews, rbody);

    /* ---------- якоря ---------- */
    const topOf = (t) => { let y = 0; for (let el = t; el; el = el.offsetParent) y += el.offsetTop; return y; }; // без учёта анимаций
    const stopAt = (t) => Math.max(0, topOf(t) - (parseFloat(getComputedStyle(t).scrollMarginTop) || 0)); // запас сверху — в стилях
    document.addEventListener('click', (e) => {
      const a = e.target.closest('a[href^="#"]');
      if (!a) return;
      const id = a.getAttribute('href');
      const t = id.length > 1 ? $(id) : null;
      if (!t) return;
      e.preventDefault();
      setMenu(false);
      Promise.all([closeAccess(), closeReviews()]).then(() => window.scrollTo({ top: stopAt(t), behavior: reduce ? 'auto' : 'smooth' }));
    });
    await pause();

    /* =====================================================
       ШАГИ: слайды переключают кнопки, внутри активной едет прогресс (CSS-анимация 6–10 с),
       по её окончании — следующий шаг. Страницу не держим, скролл обычный.
       ===================================================== */
    {
      const sec = $('[data-steps]');
      const slides = $$('[data-step]', sec), tabs = $$('[data-step-tab]', sec), strip = $('[data-steps-tabs]', sec);
      let now = 0;
      const show = (i) => {
        i = (i + slides.length) % slides.length;
        if (i === now) return;
        now = i;
        slides.forEach((s, k) => { s.classList.toggle('is-active', k === i); s.inert = k !== i; });
        tabs.forEach((b, k) => { b.classList.toggle('is-active', k === i); b.setAttribute('aria-selected', String(k === i)); b.tabIndex = k === i ? 0 : -1; });
        // на телефоне кнопки не помещаются в ряд и листаются вбок: активную подвозим в середину (страницу не трогаем)
        if (strip.scrollWidth > strip.clientWidth) strip.scrollTo({ left: tabs[i].offsetLeft - (strip.clientWidth - tabs[i].offsetWidth) / 2, behavior: reduce ? 'auto' : 'smooth' });
      };
      slides.forEach((s, k) => { s.inert = k !== 0; });
      // время на шаг — по длине текста (~20 знаков в секунду, от 6 до 10 с), чтобы успевали дочитать
      tabs.forEach((b, i) => b.style.setProperty('--dur', Math.min(10, Math.max(6, $('.step__copy', slides[i]).textContent.trim().length / 20)).toFixed(1) + 's'));
      // посетитель сам выбрал шаг — дальше шаги сами не листаются, чтобы не перебивать чтение
      const manual = (i) => { sec.classList.remove('is-auto'); show(i); };
      tabs.forEach((b, i) => {
        b.addEventListener('click', () => manual(i));
        b.addEventListener('keydown', (e) => {
          const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
          if (!d) return;
          e.preventDefault(); manual(now + d); tabs[now].focus();
        });
      });
      // прогресс идёт, только пока блок на экране, а на телефоне — пока видны кнопки и описание над ними: сверху 64px шапки
      // и 170px описания, снизу 72px кнопки доступа. При «уменьшить движение» шаги меняются лишь по клику
      if (!reduce) {
        sec.classList.add('is-auto', 'is-paused');
        sec.addEventListener('animationend', (e) => { if (e.animationName === 'step-fill') show(now + 1); });
        const part = isDesk() ? 0.45 : 0.8;
        new IntersectionObserver(([en]) => sec.classList.toggle('is-paused', en.intersectionRatio < part), { threshold: [0, part, 0.95], rootMargin: isDesk() ? '0px' : '-234px 0px -72px 0px' }).observe(isDesk() ? sec : strip);
      }
      // фото всех шагов — заранее, чтобы первая смена была без загрузки на глазах (на телефоне — вместе с их мягкими копиями)
      new IntersectionObserver(([en], ob) => {
        if (!en.isIntersecting) return;
        ob.disconnect();
        $$(isDesk() ? '.step__img img' : '.step__card img', sec).forEach((im) => { im.loading = 'eager'; if (im.decode) im.decode().catch(() => {}); });
      }, { rootMargin: '120% 0px' }).observe(sec);
      swipe($('[data-steps-stage]', sec), { end: (dx, quick) => { if (Math.abs(dx) > 50 || quick) manual(now + (dx < 0 ? 1 : -1)); } });
    }
    await pause();

    tariffs();

    /* ---------- КАРУСЕЛИ НА ТЕЛЕФОНЕ ----------
       Листает сам браузер (scroll-snap). Скрипт смотрит, сколько пролистано, и ведёт за пальцем точки под лентой. */
    const carousel = (track, cards) => {
      const n = cards.length, dots = document.createElement('div');
      dots.className = 'dots';
      dots.setAttribute('aria-hidden', 'true');
      const pips = cards.map(() => dots.appendChild(document.createElement('i')));
      track.after(dots);
      let max = 0, width = 0;
      const put = () => {
        if (isDesk() || max < 8) return;
        const p = clamp(track.scrollLeft / max) * (n - 1);
        pips.forEach((el, k) => {
          const a = Math.max(0, 1 - Math.abs(p - k)); // 1 — точка текущей карточки: белая и вытянутая
          css(el, 'width', (8 + 14 * a).toFixed(1) + 'px');
          css(el, 'opacity', (0.4 + 0.6 * a).toFixed(2));
        });
        // с крайней карточки можно начать листать только внутрь ленты: иначе Chrome примет свайп за «назад» и уйдёт с сайта
        css(track, 'touchAction', p < 0.02 ? 'pan-y pan-right pinch-zoom' : p > n - 1.02 ? 'pan-y pan-left pinch-zoom' : '');
      };
      track.addEventListener('scroll', put, passive);
      dots.addEventListener('click', (e) => {
        const at = pips.map((el) => { const r = el.getBoundingClientRect(); return Math.abs(r.left + r.width / 2 - e.clientX); });
        track.scrollTo({ left: (max * at.indexOf(Math.min(...at))) / (n - 1), behavior: reduce ? 'auto' : 'smooth' });
      });
      const measure = () => { width = track.clientWidth; max = track.scrollWidth - width; put(); };
      new ResizeObserver(() => { if (track.clientWidth !== width) measure(); }).observe(track);
    };
    carousel($('[data-feat]'), $$('[data-feat] > *'));
    carousel($('[data-about-pics]'), $$('[data-about-pics] > *'));
    carousel($('[data-rv]'), $$('[data-rv] .rv__item:not(.rv__item--desk), [data-rv] .rv__all'));
    carousel($('[data-tariffs-track]'), $$('[data-tariffs-track] > *'));

    /* ---------- ТЕ ЖЕ ЛЕНТЫ НА КОМПЬЮТЕРЕ ----------
       Тачпад и shift+колесо листают ленту сами. Здесь — стрелки, перетаскивание мышью и щелчок по карточке,
       которая выглядывает из-за края. data-arrows — id ленты. */
    $$('[data-arrows]').forEach((box) => {
      const track = document.getElementById(box.dataset.arrows), cards = [...track.children], [prev, next] = box.children;
      const at = () => cards.map((c) => c.offsetLeft - cards[0].offsetLeft), max = () => track.scrollWidth - track.clientWidth;
      const go = (left) => track.scrollTo({ left: clamp(left, 0, max()), behavior: reduce ? 'auto' : 'smooth' });
      // за одно нажатие — столько карточек, сколько видно целиком, минус одна: она остаётся на экране ориентиром
      const page = (d) => { const step = at()[1]; go((Math.round(track.scrollLeft / step) + d * Math.max(1, Math.floor(track.clientWidth / step) - 1)) * step); };
      const mark = () => { const x = track.scrollLeft; prev.setAttribute('aria-disabled', String(x < 4)); next.setAttribute('aria-disabled', String(x > max() - 4)); };
      prev.addEventListener('click', () => page(-1));
      next.addEventListener('click', () => page(1));
      track.addEventListener('scroll', mark, passive);
      new ResizeObserver(mark).observe(track);
      let id = null, moved = false, x0 = 0, s0 = 0, x = 0, v = 0, t = 0;
      track.addEventListener('pointerdown', (e) => {
        moved = false;
        if (e.pointerType !== 'mouse' || e.button || max() < 8) return;
        id = e.pointerId; x0 = x = e.clientX; s0 = track.scrollLeft; v = 0; t = performance.now();
      });
      track.addEventListener('pointermove', (e) => {
        if (e.pointerId !== id) return;
        if (!moved) {
          if (Math.abs(e.clientX - x0) < 6) return;
          moved = true; track.setPointerCapture(id); track.classList.add('is-drag');
        }
        const n = performance.now();
        v = lerp(v, (e.clientX - x) / Math.max(4, n - t), 0.5); x = e.clientX; t = n;
        track.scrollLeft = s0 - (x - x0);
      });
      const drop = (e) => {
        if (e.pointerId !== id) return;
        id = null;
        if (!moved) return;
        // отпустили — лента докатывается до ближайшей карточки по ходу движения, потом снова держится сама
        const to = track.scrollLeft - (performance.now() - t < 80 ? v * 240 : 0);
        go(at().reduce((a, b) => (Math.abs(b - to) < Math.abs(a - to) ? b : a)));
        setTimeout(() => { if (id === null) track.classList.remove('is-drag'); }, 650);
      };
      track.addEventListener('pointerup', drop);
      track.addEventListener('pointercancel', drop);
      track.addEventListener('dragstart', (e) => e.preventDefault());
      track.addEventListener('click', (e) => {
        const c = !moved && isDesk() && cards.find((el) => el.contains(e.target));
        if (!c) return;
        const r = c.getBoundingClientRect(), b = track.getBoundingClientRect();
        if (r.right > b.right + 8) page(1); else if (r.left < b.left - 8) page(-1);
      });
    });

    /* ---------- «ЧИТАТЬ ДАЛЬШЕ»: рассказ раскрывается один раз — блок растёт, размытые строки сменяет чёткий текст, кнопка гаснет ---------- */
    {
      const more = $('[data-more]'), text = $('[data-more-text]', more), btn = $('[data-more-btn]', more);
      const peek = text.firstElementChild.cloneNode(true); // размытая копия начала
      peek.classList.add('more__peek');
      peek.setAttribute('aria-hidden', 'true');
      more.prepend(peek);
      btn.addEventListener('click', () => {
        const from = more.offsetHeight;
        more.classList.add('is-open');
        btn.setAttribute('aria-expanded', 'true');
        text.focus({ preventScroll: true }); // кнопки сейчас не станет: с клавиатуры продолжаем с открывшегося текста
        play(more, [{ height: from + 'px' }, { height: more.offsetHeight + 'px' }], 720, INOUT, () => { btn.remove(); peek.remove(); });
      });
    }

    /* ---------- ТАРИФЫ НА ТЕЛЕФОНЕ: когда карточки впервые на экране, лента один раз чуть сдвигается и возвращается —
       видно, что её можно листать. Уже листали — подсказка не нужна ---------- */
    {
      const track = $('[data-tariffs-track]');
      if (!isDesk() && !reduce && track.animate) {
        const io = new IntersectionObserver(([en]) => {
          if (!en.isIntersecting) return;
          io.disconnect();
          if (track.scrollLeft < 2) [...track.children].forEach((c) => c.animate([{ transform: 'translateX(0px)' }, { transform: 'translateX(-34px)' }, { transform: 'translateX(0px)' }], { duration: 1000, delay: 700, easing: INOUT }));
        }, { threshold: 0.6 });
        io.observe(track);
      }
    }

    /* ---------- FAQ: ответы раскрываются независимо — соседние не схлопываются и страница не прыгает ---------- */
    $$('[data-faq] details').forEach((d) => {
      const s = $('summary', d), a = $('.faq__a', d);
      let closing = false;
      s.addEventListener('click', (e) => {
        e.preventDefault();
        const from = d.open ? a.offsetHeight : 0;
        stop(a);
        if (d.open && !closing) {
          closing = true;
          play(a, [{ height: from + 'px' }, { height: '0px' }], 300, INOUT, () => { d.open = false; closing = false; });
        } else {
          closing = false;
          d.open = true;
          play(a, [{ height: from + 'px' }, { height: a.offsetHeight + 'px' }], 380, OUT);
        }
      });
    });
    await pause();

    /* =====================================================
       Появление блоков при скролле: один раз, коротко, только opacity и transform
       ===================================================== */
    const seen = (els, rootMargin, fn) => {
      const io = new IntersectionObserver((list) => {
        let i = 0;
        list.forEach((en) => {
          const above = en.boundingClientRect.bottom < 0; // уже пролистали (возврат на середину страницы)
          if (!en.isIntersecting && !above) return;
          io.unobserve(en.target);
          fn(en.target, above ? -1 : i++);
        });
      }, { rootMargin });
      els.forEach((el) => io.observe(el));
    };
    {
      const els = [...$$('[data-reveal]'), ...$$('.why__card'), ...$$('.tariff'), ...(isDesk() ? $$('.rv__item') : [$('[data-rv]')])];
      els.forEach((el) => { el.style.opacity = reduce ? 1 : 0; });
      if (!reduce) seen(els, '0px 0px -12% 0px', (el, i) => {
        el.style.opacity = 1;
        if (i >= 0 && el.animate) el.animate([{ opacity: 0, transform: 'translateY(26px)' }, { opacity: 1, transform: 'translateY(0px)' }], { duration: 700, delay: i * 70, easing: OUT, fill: 'backwards' });
      });
    }

    /* цифры Кристины досчитываются один раз */
    if (!reduce) seen($$('[data-count]'), '0px 0px -10% 0px', (el, i) => {
      if (i < 0) return;
      const end = +el.dataset.count, text = el.textContent, space = el.dataset.format === 'space';
      let t0 = 0;
      const run = (t) => {
        t0 = t0 || t;
        const k = clamp((t - t0) / 1400), n = String(Math.round(end * (1 - Math.pow(1 - k, 4))));
        el.textContent = k >= 1 ? text : space ? n.replace(/\B(?=(\d{3})+$)/g, '\u00A0') : n;
        if (k < 1) requestAnimationFrame(run);
      };
      requestAnimationFrame(run);
    });

    /* отзывы: заголовок бледнеет, когда на него наезжают карточки, — тексты на фото читаются */
    {
      const title = $('[data-reviews-title]'), rv = $('[data-rv]');
      const fade = () => css(title, 'opacity', isDesk() ? lerp(1, 0.1, clamp((0.36 - rv.getBoundingClientRect().top / H.vh) / 0.24)).toFixed(3) : '1');
      new IntersectionObserver(([en]) => { window[en.isIntersecting ? 'addEventListener' : 'removeEventListener']('scroll', fade, passive); fade(); }).observe($('#reviews'));
    }

    maker();

    /* ---------- ленты: собираем, только когда блок близко ---------- */
    new IntersectionObserver(([en], ob) => { if (en.isIntersecting) { ob.disconnect(); initRibbons(); } }, { rootMargin: '100% 0px' }).observe($('[data-ribbons]'));

    const sheetEl = $('[data-steps]');
    const halves = pre ? $$('[data-pre-half]', pre) : [];
    const clock = (ms) => { if (sheetEl.getAnimations) sheetEl.getAnimations({ subtree: true }).forEach((a) => { a.currentTime = ms; }); }; // заливка активного шага
    // половины заставки на полтора пикселя навстречу друг другу: так видеокарта готовит и их сглаженный край
    const lid = (y) => halves.forEach((el, i) => css(el, 'transform', y ? `translate3d(0, ${i ? -y : y}px, 0)` : ''));
    // держим положение не меньше min кадров, а после долгого кадра — пока снова не пойдут ровно (но не больше max):
    // иначе следующее положение сменит это раньше, чем видеокарта его нарисует. Ровность меряем по самому устройству
    // (best — его лучший кадр). spent — сколько ушло на обычные кадры: слабый компьютер прогрев задерживать не должен.
    // Кадры дольше 80 мс сюда не идут: это видеокарта собирает новое, ради чего всё и затеяно
    let best = 1000, spent = 0;
    const hold = async (min, max) => {
      let t = performance.now(), calm = 0;
      for (let k = 1; k <= max && !(k > min && calm > 1); k++) {
        await frameDone();
        const n = performance.now(), d = n - t;
        t = n; best = Math.min(best, d); if (d < 80) spent += d;
        calm = d < Math.max(34, best * 1.8) ? calm + 1 : 0;
      }
    };
    // меню и окно доступа: показываем их под заставкой в трёх положениях; без номера — убираем
    let haunted = false, met = false; // met — хоть раз уже показывали
    const haunt = (i = -1) => {
      const on = haunted = i >= 0;
      met = true;
      [nav, dock].forEach((el) => el.classList.toggle('is-source', on));
      menu.classList.toggle('is-open', on);
      access.hidden = !on;
      if (i === 0) placeAccess();
      menuFlow.ghost(i); accessFlow.ghost(i);
    };
    /* Прогрев меню и окна доступа: без него первое нажатие на кнопку запиналось на 0,2 с. Идёт после сцены, пока ждём
       видео (на телефоне) и пока линия заставки доходит до конца, поэтому открытие не задерживает. Главное положение — первым. Каждое
       начинаем, только когда кадры снова пошли ровно и до раскрытия (until) есть запас: иначе видеокарта не успеет,
       и дёрнется сама заставка */
    let until = Infinity;
    const spill = async () => {
      await hold(1, 8);
      for (let i = 0; i < 3 && warming && !reduce && until - performance.now() > 330; i++) { haunt(i); await hold(2, 8); }
      if (!warming) return;
      if (haunted) haunt();
      warming = false;
      pre.classList.remove('is-warm');
    };
    const settle = () => { css(sheetEl, 'transform', ''); clock(0); lid(0); if (haunted) haunt(); follow(true); };
    return {
      resize: () => { sizeHero(); follow(true); },
      /* Прогрев: пока заставка закрывает экран, сцена проходит через свои главные положения, а лист шагов на мгновение
         въезжает на экран. Видеокарта заранее собирает всё, что понадобится на ходу: без этого первая прокрутка
         в «холодном» браузере замирала на 0,1–0,3 с. Телефону хватает трёх положений по два кадра. На компьютере
         замирало ещё в трёх местах, поэтому там положений больше, заливка кнопки шага стоит на середине пути, а карточка
         ходит дважды: с кадром-картинкой и с живым видео (для видеокарты это разные вещи). 0,007 — первый миг движения: карточка
         уже чуть сжата, а затемнение ещё непрозрачное; 0,17 — размытие под шапкой уже обрезано краем карточки. Самое дорогое —
         первым: время на прогрев ограничено. Сама страница не листается: иначе раньше времени грузились бы фото снизу. Чуть прозрачная
         заставка (.is-warm) нужна, чтобы браузер рисовал то, что под ней: полностью закрытое он пропускает */
      warm: async (film) => {
        if (document.visibilityState === 'hidden' || !pre) { await film; return; }
        const desk = isDesk(), live = () => media.classList.contains('is-playing'), had = live();
        warming = true;
        pre.classList.add('is-warm');
        const top = Math.round(sheetEl.getBoundingClientRect().top), rise = Math.round(top - H.H * 0.3);
        const pass = async (list) => {
          for (const [u, up, ms] of list) {
            if (!warming) return false;
            if (spent > 420) break;
            x = u * H.H; renderHero();
            css(sheetEl, 'transform', up ? `translate3d(0, ${-up}px, 0)` : '');
            if (desk) lid(1.5);
            if (ms) clock(ms);
            await hold(ms ? 4 : 2, desk ? 6 : 2);
          }
          if (warming) settle();
          return warming;
        };
        if (!(await pass(desk ? [[1.1, top, 3000], [1.1, rise], [0.007, 0], [0.17, 0], [0.5, 0]] : [[0.3, 0], [0.8, 0], [1.1, rise]]))) return;
        if (!desk) { spill(); await film; return; }
        await film;
        if (!warming) return;
        const again = live(); // видео ещё не пришло (медленная сеть) — второй проход ни к чему, открываемся
        if (again && !(await pass([...(had ? [] : [[0.007, 0], [0.17, 0], [0.5, 0]]), [1.1, top, 3000]]))) return;
        await (again ? hold(5, 14) : hold(2, 2));
        if (warming) spill();
      },
      /* заставка начнёт расходиться в момент ms — к нему прогрев должен закончиться. Если видеокарта ещё занята
         (кадры идут рывками), ждём её, но не дольше 0,4 с */
      finish: async (ms) => {
        until = ms;
        const wait = ms - performance.now();
        if (reduce) { await sleep(wait); return; }
        await sleep(wait - 34);
        await Promise.race([hold(1, 12), sleep(434)]);
      },
      /* последнее перед открытием: место на странице — после «назад», обновления или ссылки с якорем */
      enter: () => {
        if (warming || haunted) { warming = false; settle(); } // прогрев не успел закончиться
        if (pre) pre.classList.remove('is-warm');
        const nv = performance.getEntriesByType ? performance.getEntriesByType('navigation')[0] : null;
        const back = nv && nv.type !== 'navigate' ? +(memo.get('krv-y') || 0) : 0;
        let to = null;
        if (!back && location.hash.length > 1) { try { to = document.getElementById(decodeURIComponent(location.hash.slice(1))); } catch (e) { /* странный якорь */ } }
        if ((back || to) && scrollY < 2) window.scrollTo(0, back || stopAt(to)); // если страница открылась без нас, человек мог уже уйти ниже
        follow(true);
        window.addEventListener('pagehide', () => memo.set('krv-y', Math.round(scrollY)));
      },
      /* то, что не нужно для первого экрана */
      after: () => {
        const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 200));
        idle(stickers, { timeout: 1000 });
        // под заставкой на меню и окно не хватило времени — хотя бы разложим их, пока страница стоит (на экране это не видно)
        idle(() => { if (!met && !menuOpen && !accessOpen) { haunt(0); haunt(); } }, { timeout: 2000 });
        if (deskMq.addEventListener) deskMq.addEventListener('change', stickers);
        if (videoOn) return;
        if (eager) { loadVideo(); return; }
        const evs = ['scroll', 'touchstart', 'pointerdown', 'pointermove', 'keydown'];
        const go = () => { evs.forEach((ev) => window.removeEventListener(ev, go, passive)); loadVideo(); };
        evs.forEach((ev) => window.addEventListener(ev, go, passive));
      },
    };

    function controls() {
      /* =====================================================
         МЕНЮ: только по клику, панель вытекает из шапки
         ===================================================== */
      const menuFlow = liquid({ pill: nav, panel: menu, dir: 1, neck: 22, from: burger, top: () => nav.offsetTop, parts: $$('a', menu) });
      let menuY = 0;
      function setMenu(on) {
        if (on === menuOpen) return;
        menuOpen = on;
        menuY = scrollY;
        menu.inert = !on;
        burger.setAttribute('aria-expanded', String(on));
        $('[data-menu-label]').textContent = on ? 'Закрыть меню' : 'Открыть меню';
        if (on) { showScrim(); nav.classList.add('is-source'); menu.classList.add('is-open'); menuFlow.open(); }
        else { hideScrim(); menuFlow.close(() => { menu.classList.remove('is-open'); nav.classList.remove('is-source'); }); }
      }
      burger.addEventListener('click', () => setMenu(!menuOpen));
      document.addEventListener('pointerdown', (e) => { if (menuOpen && !menu.contains(e.target) && !nav.contains(e.target)) setMenu(false); });
      window.addEventListener('scroll', () => { if (menuOpen && Math.abs(scrollY - menuY) > 80) setMenu(false); }, passive);

      /* ---------- окна: затемнение и общие ходы ---------- */
      const showScrim = () => { const from = scrim.hidden ? 0 : cur(scrim).opacity; scrim.hidden = false; scrim.style.opacity = 1; play(scrim, [{ opacity: from }, { opacity: 1 }], 300, 'ease'); };
      const hideScrim = () => play(scrim, [{ opacity: cur(scrim).opacity }, { opacity: 0 }], 250, 'ease', () => { scrim.style.opacity = ''; if (!accessOpen && !rOpen && !menuOpen) scrim.hidden = true; });
      scrim.addEventListener('click', () => { closeAccess(); closeReviews(); });

      /* ---------- окно доступа: вытекает из кнопки, и она же его закрывает ---------- */
      const accessFlow = liquid({
        pill: dock, panel: access, dir: -1, neck: 34, top: () => (docked ? dock.offsetTop : dockY),
        parts: [...$$('.access__title, .term-switch, .offer, .access__note', access)].reverse(),
      });
      // окно стоит над кнопкой, где бы она сейчас ни была: на первом экране — на своём месте, дальше — внизу
      const placeAccess = () => {
        const top = accessFlow.top();
        access.style.bottom = (innerHeight - top + 8).toFixed(1) + 'px';
        access.style.maxHeight = (top - 20).toFixed(1) + 'px';
      };
      function openAccess() {
        if (accessOpen) return;
        setMenu(false);
        const fresh = access.hidden;
        accessOpen = true; syncLock(); showScrim();
        dock.setAttribute('aria-expanded', 'true');
        access.hidden = false;
        // кнопка спрятана (идут тарифы) или поднята над окном cookie — сначала она встаёт на своё место внизу
        const back = fresh && (up > 0 || (docked && dock.classList.contains('is-away')));
        dock.classList.add('is-source');
        if (hero && raf) follow(true); // сцена ещё догоняет прокрутку: ставим её на место, чтобы кнопка не уехала из-под окна
        if (hero && up) glide();
        if (fresh) { access.scrollTop = 0; placeAccess(); }
        accessFlow.open(back ? 240 : 40); // 40 мс кнопка светлеет
        setTimeout(() => { if (accessOpen) $('.sheet__close', access).focus({ preventScroll: true }); }, 250);
      }
      function closeAccess() {
        if (!accessOpen) return Promise.resolve();
        accessOpen = false;
        dock.setAttribute('aria-expanded', 'false');
        hideScrim();
        return new Promise((res) => accessFlow.close(() => {
          dock.classList.remove('is-source'); access.hidden = true;
          if (hero && up) glide();
          syncLock();
          if (access.contains(document.activeElement) || document.activeElement === document.body) dock.focus({ preventScroll: true });
          res();
        }));
      }
      dock.addEventListener('click', () => { if (accessOpen) closeAccess(); else openAccess(); });
      window.addEventListener('resize', () => { if (accessOpen) { placeAccess(); accessFlow.measure(); } if (menuOpen) menuFlow.measure(); });
      $('[data-close]', access).addEventListener('click', () => closeAccess());

      /* ---------- клавиатура: Esc закрывает верхнее окно, Tab не уходит под него ---------- */
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          if (lbOpen) closeLb();
          else if (menuOpen) { setMenu(false); burger.focus({ preventScroll: true }); }
          else { closeAccess(); closeReviews(); }
          return;
        }
        if (lbOpen && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) { e.preventDefault(); const d = e.key === 'ArrowRight' ? 1 : -1; showShot(lbI + d, d); return; }
        if (e.key !== 'Tab') return;
        const box = lbOpen ? lb : accessOpen ? access : rOpen ? rsheet : null;
        if (!box) return;
        const list = $$('a[href], button:not([disabled]), [tabindex="0"]', box).filter((el) => el.offsetParent !== null);
        if (!list.length) return;
        const first = list[0], end = list[list.length - 1], a = document.activeElement;
        if (!box.contains(a)) { e.preventDefault(); first.focus(); }
        else if (e.shiftKey && a === first) { e.preventDefault(); end.focus(); }
        else if (!e.shiftKey && a === end) { e.preventDefault(); first.focus(); }
      });

      draggable(access, closeAccess, access, accessFlow);
      return { menuFlow, accessFlow, placeAccess, showScrim, hideScrim, setMenu, openAccess, closeAccess };
    }

    /* ---------- ТАРИФЫ ----------
       Источник цен и ссылок — data-атрибуты карточек [data-tariff] в #pricing.
       Срок общий для блока и окна «Выбери доступ»; у каждого тарифа своя кнопка, она ведёт сразу в Telegram-бота. */
    function tariffs() {
      const box = $('[data-tariffs]'), sheet = $('[data-sheet-tariffs]');
      const offers = $$('[data-offer]', sheet);
      const cards = box ? $$('[data-tariff]', box) : [];
      const groups = [box, sheet].filter(Boolean);
      const TERM = { year: 'год', q: '3\u00A0месяца' };
      const rub = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, '\u00A0') + '\u00A0₽';
      let term = 'year';
      const put = (el, d) => {
        const price = rub(d[term + 'Price']), pay = $('[data-pay]', el);
        $('[data-price]', el).textContent = price;
        $('[data-part]', el).textContent = (d[term + 'Price'] / 4).toFixed(2).replace('.', ',').replace(',00', '') + '\u00A0₽'; // «Долями»: четыре равных платежа
        pay.href = d[term + 'Href'];
        pay.setAttribute('aria-label', `Оплатить в Telegram ${price}: ${TERM[term]}, ${d.name.toLowerCase()}`);
      };
      const render = () => {
        groups.forEach((sc) => $$('[data-term-btn]', sc).forEach((b) => {
          const on = b.dataset.termBtn === term;
          b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1;
        }));
        cards.forEach((c) => put(c, c.dataset));
        offers.forEach((o) => put(o, box ? cards.find((c) => c.dataset.tariff === o.dataset.offer).dataset : o.dataset));
      };
      groups.forEach((sc) => {
        $$('[data-term-btn]', sc).forEach((b) => b.addEventListener('click', () => { term = b.dataset.termBtn; render(); }));
        // стрелки переключают радиогруппу, как у нативных радио
        $$('[role="radiogroup"]', sc).forEach((g) => g.addEventListener('keydown', (e) => {
          const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
          if (!d) return;
          e.preventDefault();
          const items = $$('[role="radio"]', g), n = items[(items.indexOf(document.activeElement) + d + items.length) % items.length];
          n.click(); n.focus();
        }));
      });
      render();
    }

    /* ---------- плашка дизайнера в подвале: видео аватара грузится и играет, только когда подвал рядом ---------- */
    function maker() {
      const ava = $('[data-maker]');
      if (!reduce && eager) new IntersectionObserver(([en]) => {
        if (!en.isIntersecting) { ava.pause(); return; }
        if (!ava.src) ava.src = ava.dataset.src;
        const p = ava.play();
        if (p) p.catch(() => {});
      }, { rootMargin: '200px 0px' }).observe(ava);
    }
  }

  /* =====================================================
     ЖИДКОСТЬ. Меню вытекает из шапки, окно «Выбери доступ» — из кнопки: капля набухает под пальцем, наливается
     в панель, перемычка тянется и рвётся, края один раз качаются.
     Контур — один path в svg внутри самой кнопки (.goo). Его форма считается от одного числа p (0 — закрыто, 1 — открыто),
     поэтому движение можно оборвать на полпути или вести пальцем. Обычный для такого эффекта фильтр (размытие + контраст)
     не годится: в Safari он тормозит. Когда всё успокоилось, контур сменяет сама панель (.is-solid): те же края и цвет.
     Координаты: x — вбок, t — расстояние от края кнопки в сторону панели.
     ===================================================== */
  function seg(p, a, b) { return clamp((p - a) / (b - a)); }
  // пружина: трогается мягко, один раз чуть перелетает и садится
  function bounce(t, k, w) { return t <= 0 ? 0 : 1 - Math.exp(-k * t) * (Math.cos(w * t) + (k / w) * Math.sin(w * t)); }
  // докуда дотянулся дальний край панели
  function reach(g, p) {
    const end = g.gap + g.H, drop = 34 * smooth(seg(p, 0, 0.17)) * (1 - seg(p, 0.12, 0.4)); // первая капля, пока панель ещё не пошла
    return Math.max(drop, lerp(end * bounce(seg(p, 0.06, 1), 7.4, 5.6), end, smooth(seg(p, 0.7, 1))));
  }
  // где ближний край: сначала он отходит дальше, чем в покое, — видно, как тянется перемычка, — потом возвращается
  function lip(g, p, far) {
    return Math.min(far * 0.46, 22 * smooth(seg(p, 0.02, 0.5))) + (g.gap - 22) * smooth(seg(p, 0.5, 0.94)) - 2.4 * Math.sin(Math.PI * seg(p, 0.72, 1));
  }
  /* g: x0, x1 — края панели; H — высота; R — скругление; gap — зазор в покое; cx — откуда капля; n — полуширина шейки;
     fl, fr — плечи шейки на кнопке; at(x, t) — точка в координатах svg. tug — поправка дальнего края, когда его ведёт палец */
  function blob(g, p, tug) {
    const SNAP = 0.56, Q = 0.5523, A = 0.62, B = 0.34; // где рвётся перемычка; четверть круга; насколько плечо пологое и как круто входит в шейку
    const { cx } = g, fix = smooth(seg(p, 0.7, 1)), born = 0.35 + 0.65 * seg(p, 0, 0.12), joined = p < SNAP;
    const far = reach(g, p) + tug, near = lip(g, p, far), sx = lerp(bounce(seg(p, 0.1, 1), 8.2, 6.4), 1, fix);
    const n = joined ? g.n * born * (p < 0.2 ? 1 : Math.pow((SNAP - p) / (SNAP - 0.2), 0.7)) : 0;
    const l = cx - lerp(g.n * born, cx - g.x0, sx), r = cx + lerp(g.n * born, g.x1 - cx, sx), h = far - near;
    const big = lerp(130, g.R, smooth(seg(p, 0.12, 0.64))), small = lerp(64, g.R, smooth(seg(p, 0.2, 0.72))); // дальние и ближние углы
    const bow = p > 0.4 ? 9 * Math.exp(-7 * (p - 0.4)) * Math.sin(10 * (p - 0.4)) * (1 - fix) : 0;            // дальний край качается, как желе
    const grow = lerp(0.5, 1, seg(p, 0, 0.3)), fl = g.fl * grow, fr = g.fr * grow;
    const flat = smooth(seg(p, 0.17, 0.44));                               // 0 — капля висит грушей, 1 — у панели ровный ближний край
    const hang = near + h * lerp(0.06, 0.5, seg(p, 0.05, 0.18));
    // одна сторона панели: w — плечо у шейки, a и v — ближний угол вбок и вглубь, y — где бок становится прямым
    const half = (edge, dir) => {
      const d = Math.max(0, (edge - cx) * dir - n), w = Math.min(g.fl, d * 0.62), a = Math.min(small, d - w), v = Math.min(small, a * 1.5, h * 0.5);
      return { edge, dir, d, w, a, v, y: lerp(hang, near + v, flat) };
    };
    const lt = half(l, -1), rt = half(r, 1), rx = Math.min(big, (r - l) / 2), yl = Math.min(big, far - lt.y), yr = Math.min(big, far - rt.y);

    let o = '';
    const M = (x, t) => { o += 'M' + g.at(x, t); }, L = (x, t) => { o += 'L' + g.at(x, t); };
    const C = (a, b, c, d, e, f) => { o += 'C' + g.at(a, b) + ' ' + g.at(c, d) + ' ' + g.at(e, f); };
    const around = () => { // бок, дальний край, другой бок
      L(r, far - yr); C(r, far - yr * (1 - Q), r - rx * (1 - Q), far, r - rx, far);
      C(lerp(r - rx, l + rx, 0.33), far + bow, lerp(r - rx, l + rx, 0.67), far + bow, l + rx, far);
      C(l + rx * (1 - Q), far, l, far - yl * (1 - Q), l, far - yl); L(l, lt.y);
    };
    if (joined) {
      const tn = near * lerp(0.8, 0.5, flat); // самое узкое место шейки
      // от шейки до бока: форма груши и форма панели, между ними — flat; касательные общие, поэтому изломов нет
      const pour = ({ edge, dir, d, w, a, v, y }) => {
        const ax = cx + n * dir, D = d * dir, V = y - tn, P = (from, to) => lerp(from, to, flat), k = Math.hypot(D / 2, V / 4) || 1;
        const ux = P(D / 2 / k, dir), uy = P(V / 4 / k, 0), u = Math.hypot(ux, uy) || 1, tx = ux / u, ty = uy / u;
        const x = P(ax + D / 2, ax + dir * w), yy = P(tn + V / 2, near), s = P(k / 2, w * A), e = Math.max(0, d - w - a) * flat, q = e + P(k / 2, a * Q);
        return [[ax, P(tn + V / 4, tn + (near - tn) * B)], [x - tx * s, yy - ty * s], [x, yy], [x + tx * e, yy + ty * e], [x + tx * q, yy + ty * q], [edge, P(tn + (V * 3) / 4, near + v * (1 - Q))]];
      };
      let c = pour(rt);
      M(cx - n - fl, -4); L(cx + n + fr, -4); L(cx + n + fr, 0);
      C(cx + n + fr * (1 - A), 0, cx + n, tn * (1 - B), cx + n, tn);
      C(...c[0], ...c[1], ...c[2]); L(...c[3]); C(...c[4], ...c[5], r, rt.y);
      around();
      c = pour(lt);
      C(...c[5], ...c[4], ...c[3]); L(...c[2]); C(...c[1], ...c[0], cx - n, tn);
      C(cx - n, tn * (1 - B), cx - n - fl * (1 - A), 0, cx - n - fl, 0);
    } else {
      // перемычка порвалась: бугорки на кнопке и на панели втягиваются, один раз качнувшись
      const k = seg(p, SNAP, 0.92), b = near * 0.5 * Math.exp(-4.6 * k) * Math.cos(6 * k) * (1 - k), rd = smooth(clamp(k * 6)), tip = b * lerp(1 - B, 1, rd);
      M(cx - fl, -4); L(cx + fr, -4); L(cx + fr, 0);
      C(cx + fr * (1 - A), 0, cx + fr * 0.36 * rd, tip, cx, b);
      C(cx - fl * 0.36 * rd, tip, cx - fl * (1 - A), 0, cx - fl, 0);
      o += 'Z';
      M(cx, near - b);
      C(cx + rt.w * 0.36 * rd, near - tip, cx + rt.w * (1 - A), near, cx + rt.w, near);
      L(r - rt.a, near); C(r - rt.a * (1 - Q), near, r, near + rt.v * (1 - Q), r, near + rt.v);
      around();
      C(l, near + lt.v * (1 - Q), l + lt.a * (1 - Q), near, l + lt.a, near); L(cx - lt.w, near);
      C(cx - lt.w * (1 - A), near, cx - lt.w * 0.36 * rd, near - tip, cx, near - b);
    }
    return o + 'Z';
  }

  /* pill — кнопка, из которой течёт, panel — куда; dir — 1 вниз, -1 вверх; top — где у кнопки верх в покое (без сжатия
     под пальцем и выезда снизу); parts — содержимое панели, по порядку от кнопки */
  function liquid({ pill, panel, dir, neck, from, top, parts }) {
    const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), path = svg.appendChild(document.createElementNS(NS, 'path'));
    svg.setAttribute('class', 'goo');
    svg.setAttribute('aria-hidden', 'true');
    pill.prepend(svg);
    let g = null, p = 0, raf = 0, tug = 0;
    let ride = false, told = true; // ride — содержимое едет вместе с ближним краем панели, told — оно уже показано
    const draw = () => {
      path.setAttribute('d', blob(g, p, tug));
      if (ride) panel.style.transform = `translateY(${(dir * (lip(g, p, reach(g, p)) - g.gap)).toFixed(2)}px)`;
    };
    const measure = () => {
      panel.style.overflowY = panel.scrollHeight - panel.clientHeight > 1 ? 'auto' : ''; // листается, только если не помещается (почему — в стилях)
      const W = pill.offsetWidth, H = pill.offsetHeight, r = pill.getBoundingClientRect(), b = panel.getBoundingClientRect(), y = top();
      const left = r.left + (r.width - W) / 2, edge = dir > 0 ? y + H : y, gap = dir > 0 ? b.top - edge : edge - b.bottom, a0 = left + H / 2, a1 = left + W - H / 2;
      let cx = left + W / 2;
      if (from) { const f = from.getBoundingClientRect(); cx = Math.min(f.left + f.width / 2, a1 - neck - 24); }
      const bx = Math.min(left, b.left) - 8, by = dir > 0 ? edge - 8 : b.top - 28;
      Object.assign(svg.style, { left: bx - left + 'px', top: by - y + 'px', width: Math.max(left + W, b.right) + 8 - bx + 'px', height: b.height + gap + 36 + 'px' });
      g = {
        cx, gap, n: neck, fl: Math.min(60, cx - neck - a0), fr: Math.min(60, a1 - cx - neck), x0: b.left, x1: b.right, H: b.height, R: parseFloat(getComputedStyle(panel).borderTopLeftRadius) || 0,
        at: (x, t) => (x - bx).toFixed(2) + ' ' + ((dir > 0 ? edge + t : edge - t) - by).toFixed(2),
      };
    };
    const flow = () => { draw(); pill.classList.add('is-flow'); panel.classList.remove('is-solid'); };
    // содержимое проявляется по очереди, начиная от кнопки
    const tell = () => {
      told = true;
      parts.forEach((el, i) => {
        el.style.opacity = '';
        play(el, [{ opacity: 0, transform: `translateY(${-dir * 18}px) scale(.92)` }, { opacity: 1, transform: 'translateY(0px) scale(1)' }], 380, OUT, null, i * 28);
      });
    };
    const run = (to, ms, curve, wait, done) => {
      cancelAnimationFrame(raf);
      const p0 = p, tug0 = tug;
      let t = -wait, last = 0, spare = 160;
      const frame = (now) => {
        // долгий кадр не съедает движение, но всего оно растянется не больше чем на spare мс
        const d = last ? now - last : 16, late = Math.min(spare, Math.max(0, d - 34));
        last = now; spare -= late; t += d - late;
        if (!told && t > (from ? 240 : 190)) tell(); // панель уже почти во всю ширину; сбоку от кнопки ей ехать дольше
        const q = clamp(t / ms);
        p = lerp(p0, to, curve(q));
        tug = tug0 * (1 - smooth(clamp(q * 3)));
        draw();
        if (q < 1) raf = requestAnimationFrame(frame); else done();
      };
      raf = requestAnimationFrame(frame);
    };
    const solid = () => { p = 1; tug = 0; ride = false; panel.style.transform = ''; panel.classList.add('is-solid'); raf = requestAnimationFrame(() => pill.classList.remove('is-flow')); };
    const open = (wait = 0) => {
      const fresh = !p && !raf;
      if (fresh) measure();
      if (reduce) { solid(); return; }
      ride = fresh;
      flow();
      if (fresh) {
        stop(panel); panel.style.opacity = '';
        told = false;
        parts.forEach((el) => { stop(el); el.style.opacity = 0; });
      } else {
        const now = cur(panel);
        panel.style.opacity = panel.style.transform = '';
        play(panel, [now, { opacity: 1, transform: 'translateY(0px)' }], 260, OUT);
      }
      run(1, 680 * (1 - 0.55 * p), (q) => q, wait, solid);
    };
    const close = (done) => {
      const end = () => { p = 0; raf = 0; tug = 0; pill.classList.remove('is-flow'); panel.classList.remove('is-solid'); told = true; done(); [panel, ...parts].forEach((el) => { stop(el); el.style.opacity = el.style.transform = ''; }); };
      cancelAnimationFrame(raf);
      if (reduce || !g) { end(); return; }
      const now = cur(panel);
      ride = false;
      flow();
      panel.style.opacity = 0; panel.style.transform = '';
      play(panel, [now, { opacity: 0, transform: 'scale(.9)' }], 130, 'ease-out');
      run(0, 360 * Math.max(0.5, p), (q) => Math.pow(q, 0.72), 0, end);
    };
    // палец тянет панель к кнопке: дальний край идёт за ним, перемычка срастается, содержимое сжимается вместе с формой и тает
    const drag = (dy) => {
      cancelAnimationFrame(raf);
      ride = false;
      let a = 0, b = 0.5;
      for (let i = 0; i < 12; i++) { const m = (a + b) / 2; if (reach(g, m) < g.gap + g.H - dy) a = m; else b = m; }
      p = lerp(1, b, smooth(clamp(dy / 80)));
      tug = g.gap + g.H - dy - reach(g, p);
      flow();
      panel.style.opacity = clamp(1 - dy / 120).toFixed(3);
      panel.style.transform = `scale(${Math.max(0.5, 1 - dy / g.H).toFixed(4)})`;
    };
    /* прогрев под заставкой (см. warm): видеокарта заранее собирает контур, полупрозрачное содержимое и готовую панель,
       иначе первое раскрытие запинается на 0,1 с. Шаги 0–2 — положения, без номера — всё вернуть */
    const ghost = (i = -1) => {
      if (i === 0) measure();
      p = i === 0 ? 0.3 : i > 0 ? 1 : 0;
      if (i === 0 || i === 2) flow(); else pill.classList.remove('is-flow');
      panel.classList.toggle('is-solid', i === 1);
      panel.style.opacity = i === 2 ? 0.5 : '';
      parts.forEach((el) => { el.style.opacity = i === 0 ? 0.5 : ''; el.style.transform = i === 0 ? 'translateY(10.3px) scale(.96)' : ''; });
    };
    return { open, close, drag, top, ghost, measure: () => { measure(); if (p < 1) draw(); } };
  }

  /* =====================================================
     Ленты «паста ✦ пицца…»: canvas, буквы едут вдоль кривой («змейкой»).
     Лента рисуется один раз в кэш, каждый кадр — только ~150 букв из атласа.
     ===================================================== */
  function initRibbons() {
    const sec = $('[data-ribbons]');
    const cv = sec && $('[data-ribbons-canvas]', sec);
    if (!cv || !cv.getContext) return;
    const ctx = cv.getContext('2d');
    const VW = 1440, VH = 360, BAND = 62, FONT = 27, TRACK = 0.06;
    const defs = [
      { d: 'M-900,120 C-500,250 -200,90 200,170 C560,240 760,70 1060,170 C1300,250 1520,210 2340,140', band: '#2E3520', ink: '#DCE7A9', text: 'не грудка с гречкой ✦ не диета ✦ не марафон ✦ без запретов ✦ ', dir: -1 },
      { d: 'M-900,210 C-500,90 -200,260 180,150 C520,52 700,300 1000,200 C1260,112 1480,150 2340,170', band: '#CFE08A', ink: '#2E3520', text: 'паста ✦ пицца ✦ хачапури ✦ лазанья ✦ супы ✦ брауни ✦ креветки ✦ роллы с манго ✦ и да, шоколадки ✦ ', dir: 1 },
    ];
    // кривая → таблица «длина дуги → x, y, угол» с шагом 1 ед.
    const cubic = (a, b, c, d, t) => { const u = 1 - t; return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d; };
    const buildLUT = (dstr) => {
      const n = dstr.match(/-?\d+(\.\d+)?/g).map(Number);
      const P = []; for (let i = 0; i < n.length; i += 2) P.push([n[i], n[i + 1]]);
      const pts = [];
      for (let s = 0; s + 3 < P.length; s += 3) {
        const [p0, p1, p2, p3] = [P[s], P[s + 1], P[s + 2], P[s + 3]];
        for (let i = s ? 1 : 0; i <= 400; i++) { const t = i / 400; pts.push([cubic(p0[0], p1[0], p2[0], p3[0], t), cubic(p0[1], p1[1], p2[1], p3[1], t)]); }
      }
      const cum = [0];
      for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
      const L = cum[cum.length - 1], N = Math.ceil(L) + 1;
      const X = new Float32Array(N), Y = new Float32Array(N), CO = new Float32Array(N), SI = new Float32Array(N);
      let j = 0;
      for (let s = 0; s < N; s++) {
        while (j < cum.length - 2 && cum[j + 1] < s) j++;
        const seg = cum[j + 1] - cum[j] || 1, t = clamp((s - cum[j]) / seg);
        X[s] = lerp(pts[j][0], pts[j + 1][0], t); Y[s] = lerp(pts[j][1], pts[j + 1][1], t);
        const a = Math.atan2(pts[j + 1][1] - pts[j][1], pts[j + 1][0] - pts[j][0]);
        CO[s] = Math.cos(a); SI[s] = Math.sin(a);
      }
      return { L, N, X, Y, CO, SI };
    };
    const R = defs.map((d) => ({ ...d, lut: buildLUT(d.d), off: 0, glyphs: [], unit: 1, atlas: null, bandC: null, s0: 0, s1: 0 }));
    let dpr = 1, cw = 0, ch = 0, k = 1, ox = 0, oy = 0, ready = false, visible = false, speed = 1;
    const font = `600 ${FONT}px Geist, -apple-system, "Segoe UI", Arial, sans-serif`;
    const drawStar = (c, x, y, r) => {
      c.beginPath();
      for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4 - Math.PI / 2, rr = i % 2 ? r * 0.28 : r; c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
      c.closePath(); c.fill();
    };
    const build = () => {
      cw = sec.clientWidth; ch = sec.clientHeight;
      if (!cw || !ch) return;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      cv.width = Math.round(cw * dpr); cv.height = Math.round(ch * dpr);
      k = Math.max(cw / VW, ch / VH); ox = (cw - VW * k) / 2; oy = (ch - VH * k) / 2;
      const S = dpr * k; // пикселей устройства на 1 ед. макета
      R.forEach((r) => {
        // лента → кэш
        const bc = document.createElement('canvas'); bc.width = cv.width; bc.height = cv.height;
        const b = bc.getContext('2d');
        b.setTransform(S, 0, 0, S, ox * dpr, oy * dpr);
        b.strokeStyle = r.band; b.lineWidth = BAND; b.lineCap = 'butt'; b.lineJoin = 'round';
        b.stroke(new Path2D(r.d));
        r.bandC = bc;
        // атлас букв
        const txt = r.text.toUpperCase();
        const chars = [...new Set([...txt])];
        const m = document.createElement('canvas').getContext('2d');
        m.font = font;
        const adv = {}; chars.forEach((c) => { adv[c] = c === '✦' ? FONT * 0.95 : m.measureText(c).width + FONT * TRACK; });
        const cellH = Math.ceil(FONT * 1.5 * S), pad = Math.ceil(4 * S);
        const cs = {}; let x = 0;
        chars.forEach((c) => { const wd = Math.ceil((c === '✦' ? FONT : adv[c]) * S) + pad * 2; cs[c] = { x, w: wd }; x += wd; });
        const at = document.createElement('canvas'); at.width = Math.max(1, x); at.height = cellH;
        const a = at.getContext('2d');
        a.fillStyle = r.ink; a.textBaseline = 'middle'; a.textAlign = 'center';
        a.font = `600 ${FONT * S}px Geist, -apple-system, "Segoe UI", Arial, sans-serif`;
        chars.forEach((c) => {
          const cell = cs[c], cx = cell.x + cell.w / 2;
          if (c === '✦') drawStar(a, cx, cellH / 2, FONT * 0.36 * S);
          else if (c !== ' ') a.fillText(c, cx, cellH / 2 + FONT * 0.04 * S);
        });
        r.atlas = at;
        r.glyphs = [...txt].map((c) => ({ c, adv: adv[c], cell: cs[c] }));
        r.unit = r.glyphs.reduce((s, g) => s + g.adv, 0);
        r.cellH = cellH;
        // видимый кусок кривой (кривые монотонны по x) → рисуем только его
        const xl = -ox / k - 60, xr = (cw - ox) / k + 60, L = r.lut;
        let s0 = 0; while (s0 < L.N - 1 && L.X[s0] < xl) s0++;
        let s1 = L.N - 1; while (s1 > 0 && L.X[s1] > xr) s1--;
        r.s0 = s0; r.s1 = s1;
      });
      ready = true;
      draw();
    };
    const draw = () => {
      if (!ready) return;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, cv.width, cv.height);
      R.forEach((r) => {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.drawImage(r.bandC, 0, 0);
        const L = r.lut, U = r.unit;
        let s = (((r.off % U) + U) % U) - U + r.s0 - (r.s0 % U);
        while (s < r.s0 - U) s += U;
        let gi = 0;
        const G = r.glyphs, n = G.length;
        while (s < r.s1) {
          const g = G[gi];
          const mid = s + g.adv / 2;
          if (mid >= r.s0 && mid < r.s1 && g.c !== ' ') {
            const ii = mid | 0;
            const co = L.CO[ii], si = L.SI[ii];
            ctx.setTransform(co, si, -si, co, (L.X[ii] * k + ox) * dpr, (L.Y[ii] * k + oy) * dpr);
            ctx.drawImage(r.atlas, g.cell.x, 0, g.cell.w, r.cellH, -g.cell.w / 2, -r.cellH / 2, g.cell.w, r.cellH);
          }
          s += g.adv; gi++; if (gi === n) gi = 0;
        }
      });
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    };
    // ленты едут, только пока видны; быстрая прокрутка их разгоняет
    let id = 0, t0 = 0, y0 = 0, vel = 0;
    const tick = (t) => {
      id = visible ? requestAnimationFrame(tick) : 0;
      const dt = t0 ? clamp(t - t0, 1, 50) : 16, y = scrollY;
      vel += ((t0 ? ((y - y0) / dt) * 1000 : 0) - vel) * 0.2;
      t0 = t; y0 = y;
      speed += (1 + Math.min(Math.abs(vel) * 0.0045, 4) - speed) * 0.08;
      R.forEach((r) => { r.off += r.dir * 46 * speed * (dt / 1000); });
      draw();
    };
    new IntersectionObserver(([en]) => {
      visible = en.isIntersecting;
      if (visible && !id && !reduce) { t0 = 0; id = requestAnimationFrame(tick); }
    }, { rootMargin: '80px 0px' }).observe(sec);
    let rt;
    new ResizeObserver(() => { clearTimeout(rt); rt = setTimeout(build, 120); }).observe(sec);
    build();
  }
})();
