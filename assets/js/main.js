/* =========================================================
   Что поесть — interactions v5
   GSAP + ScrollTrigger. Скролл везде родной: колесо и палец не перехватываем.
   Со скроллом связаны две сцены: hero и заголовок отзывов. Остальное — короткие
   появления один раз и обычный скролл страницы, без «залипаний».
   Анимируем только transform, opacity и clip-path.
   ========================================================= */
(() => {
  'use strict';

  const root = document.documentElement;
  const $ = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => [...c.querySelectorAll(s)];
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const easeIO = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const easeOut = (t) => 1 - Math.pow(1 - t, 3);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isDesk = () => matchMedia('(min-width: 768px)').matches;
  const touch = matchMedia('(hover: none), (pointer: coarse)').matches;

  typograph(document.body);

  if (!window.gsap || !window.ScrollTrigger) { root.classList.remove('js'); return; }
  try {
    gsap.registerPlugin(ScrollTrigger);
    init();
    root.classList.add('ready');
  } catch (err) {
    console.error(err);
    root.classList.remove('js');
  }

  /* после загрузки страницы и в свободное время — то, что не нужно для первого экрана */
  function afterLoad(fn, timeout = 2000) {
    const run = () => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout }) : setTimeout(fn, 200));
    if (document.readyState === 'complete') run(); else window.addEventListener('load', run, { once: true });
  }

  /* ---------- типограф: без висячих предлогов и союзов ----------
     Основная работа сделана заранее в index.html (tools/typograph.py) — здесь страховка
     для текста, который появляется из JS. Неразрывный пробел — только через \u00A0:
     «невидимый» символ прямо в коде однажды уже превратился в обычный пробел. */
  function typograph(scope) {
    const NB = '\u00A0';
    const short = 'а|в|во|и|к|ко|о|об|обо|с|со|у|я|ты|мы|вы|он|она|они|не|ни|но|на|по|за|из|от|до|для|без|под|над|при|про|через|перед|или|как|что|это|то|так|уже|ещё|еще|где|кто|чем|все|всё|мой|моя|мои|твой|твоя|твои|раз|два|три|её|его|их|если|когда|чтобы|ведь|лишь|даже|только';
    const reAfter = new RegExp('(^|[\\s\\u00A0(«"„])(' + short + ')[ \\t\\n\\r]+', 'gi');
    const reParticle = /[ \t\n\r]+(же|ли|бы)(?=[\s\u00A0.,!?…»]|$)/gi;
    const reDash = /[ \t\n\r]+([—–])/g;
    const reNum = /(\d)[ \t\n\r]+(?=[\dА-Яа-яЁёA-Za-z₽%+≈])/g;
    const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT, {
      acceptNode(n) {
        const p = n.parentElement;
        if (!p || p.closest('script, style, textarea, svg, code, pre')) return NodeFilter.FILTER_REJECT;
        return /\S/.test(n.nodeValue) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
      },
    });
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach((n) => {
      const t = n.nodeValue.replace(reAfter, '$1$2' + NB).replace(reAfter, '$1$2' + NB)
        .replace(reParticle, NB + '$1').replace(reDash, NB + '$1').replace(reNum, '$1' + NB);
      if (t !== n.nodeValue) n.nodeValue = t;
    });
    $$('h1, h2, h3', scope).forEach((h) => {
      const texts = [];
      const w = document.createTreeWalker(h, NodeFilter.SHOW_TEXT);
      while (w.nextNode()) if (/\S/.test(w.currentNode.nodeValue)) texts.push(w.currentNode);
      const last = texts[texts.length - 1];
      if (!last) return;
      const v = last.nodeValue.replace(/\s+$/, '');
      const i = v.lastIndexOf(' ');
      const tail = v.slice(i + 1);
      if (i > 0 && tail.length <= 9 && !tail.includes(NB)) last.nodeValue = v.slice(0, i) + NB + tail + last.nodeValue.slice(v.length);
    });
  }

  function init() {
    ScrollTrigger.config({ ignoreMobileResize: true });

    // пока открыто окно, страница под ним не листается (место под полосу прокрутки
    // остаётся — scrollbar-gutter в CSS, — поэтому ничего не прыгает вбок)
    let locks = 0;
    const lock = () => { if (++locks === 1) document.body.classList.add('is-locked'); };
    const unlock = () => { if (locks > 0 && --locks === 0) document.body.classList.remove('is-locked'); };

    /* скорость скролла (px/с) — для лент */
    let scrollVel = 0;
    {
      let lastY = scrollY, lastT = performance.now();
      gsap.ticker.add(() => {
        const now = performance.now(), y = scrollY, dt = Math.max(8, now - lastT);
        const v = ((y - lastY) / dt) * 1000;
        scrollVel += (v - scrollVel) * 0.2;
        lastY = y; lastT = now;
      });
    }

    const nav = $('[data-nav]');
    const burger = $('[data-menu-open]');
    const menu = $('[data-menu]');
    const scrim = $('[data-scrim]');
    const dock = $('[data-dock]');
    const access = $('[data-access]');
    const rsheet = $('[data-rsheet]');
    const hero = $('[data-hero]');
    const heroSticky = $('[data-hero-sticky]');
    const media = $('[data-hero-media]');
    const frame = $('[data-hero-frame]');
    const video = $('[data-hero-video]');
    const shade = $('[data-hero-shade]');
    const content = $('[data-hero-content]');
    const ctaSlot = $('[data-cta-slot]');
    const floats = $$('[data-float]');
    const statement = $('[data-statement]');
    let menuOpen = false, accessOpen = false, rOpen = false, lbOpen = false, heroP = 0;

    /* ---------- видео: первый экран — кадр-картинка (виден сразу), видео грузится
       после загрузки страницы и проявляется поверх, когда реально заиграло ---------- */
    let videoOn = false, mediaInView = true;
    const playVideo = () => { if (!videoOn || !mediaInView) return; const p = video.play(); if (p && p.catch) p.catch(() => {}); };
    video.addEventListener('playing', () => media.classList.add('is-playing'), { once: true });
    // видео стартует при первом действии человека (скролл, касание, мышь, клавиша) или через 6 с:
    // до этого виден его же кадр, а канал и процессор свободны для первого экрана
    const startVideo = () => {
      if (videoOn) return;
      videoOn = true;
      evs.forEach((ev) => window.removeEventListener(ev, startVideo, opts));
      video.src = isDesk() ? 'assets/video/hero-face-wide.mp4' : 'assets/video/hero-face-640.mp4';
      video.preload = 'auto';
      playVideo();
    };
    const evs = ['scroll', 'wheel', 'touchstart', 'pointerdown', 'pointermove', 'keydown'], opts = { passive: true };
    afterLoad(() => {
      evs.forEach((ev) => window.addEventListener(ev, startVideo, opts));
      setTimeout(startVideo, 6000);
    }, 1200);
    /* стикеры hero и прочие отложенные картинки */
    afterLoad(() => $$('img[data-src]').forEach((im) => { im.src = im.dataset.src; delete im.dataset.src; }), 1500);

    /* =====================================================
       HERO-сцена: видео → карточка → улетает → фраза и текст
       Кадр не обрезается по центру: рамка видео прижата к верху и уменьшается целиком
       вместе с карточкой, поэтому лицо видно на всём пути.
       ===================================================== */
    const safeProbe = document.createElement('div');
    safeProbe.style.cssText = 'position:fixed;left:0;bottom:0;width:0;height:env(safe-area-inset-bottom);visibility:hidden;pointer-events:none';
    document.body.appendChild(safeProbe);
    const DOCK_GAP = 16;
    const H = { W: 0, H: 0, cardW: 0, cardH: 0, cy: 0, dist: 1, ctaY: 0, dockH: 58, safe: 0, Fw: 1, k0: 1, k1: 1, pad0: 0, pad: 0, top0: 0, bot0: 0, side0: 0, r0: 0 };
    const floatDir = [[-1, -0.6, -14], [-1, 0.6, 12], [1, -0.6, 12], [1, 0.6, -12]];
    const floatSpeed = [1.25, 1.55, 1.1, 1.45];
    // стиль пишется, только если значение поменялось: меньше пересчёта стилей и записей для Вебвизора
    const css = (el, prop, v) => { const c = el._st || (el._st = {}); if (c[prop] !== v) { c[prop] = v; el.style[prop] = v; } };
    const measureHero = () => {
      H.W = heroSticky.clientWidth || innerWidth;
      // кадр сцены = 100svh: не меняется, когда панель браузера прячется
      H.H = heroSticky.clientHeight || innerHeight;
      if (isDesk()) { H.cardH = Math.min(H.H * 0.66, 740); H.cardW = H.cardH * 0.8; H.cy = H.H * 0.54; H.dist = H.H * 1.25; }
      else { H.cardW = Math.min(H.W * 0.84, H.H * 0.5); H.cardH = H.cardW * 1.34; H.cy = H.H * 0.5; H.dist = H.H * 1.1; }
      // телефон: media — блок размером с итоговую карточку, со скруглением (класс is-card), сцену делает
      // только transform. Рамке кадра ширину задаём сами: в CSS она считалась от ширины media (= экрана)
      H.mob = !isDesk();
      media.classList.toggle('is-card', H.mob);
      if (H.mob) {
        frame.style.width = Math.ceil(Math.max(H.W + 2, H.H * 640 / 1248)) + 'px';
        Object.assign(media.style, { left: ((H.W - H.cardW) / 2).toFixed(1) + 'px', top: (H.cy - H.cardH / 2).toFixed(1) + 'px', width: H.cardW.toFixed(1) + 'px', height: H.cardH.toFixed(1) + 'px' });
        css(media, 'clipPath', '');
      } else {
        frame.style.width = '';
        Object.assign(media.style, { left: '', top: '', width: '', height: '' });
      }
      // верх кадра (доля share) — продолжение стены под шапку; в карточке эту полосу прячем
      const Fh = frame.offsetHeight, share = isDesk() ? 78 / 1424 : 112 / 1248;
      H.Fw = frame.offsetWidth;
      H.k1 = Math.max(H.cardW / H.Fw, H.cardH / (Fh * (1 - share)));
      H.pad = Fh * share * H.k1;
      // на компьютере видео стартует не на весь экран, а большой карточкой по высоте окна:
      // исходник ~540 px в ширину, растянутый на весь экран он превращался в пиксели
      if (isDesk()) {
        const h0 = H.H - 32, w0 = Math.min(h0 * 0.8, H.W - 32);
        H.k0 = Math.max(w0 / H.Fw, h0 / (Fh * (1 - share)));
        H.pad0 = Fh * share * H.k0; H.top0 = 16; H.bot0 = H.H - 16 - h0; H.side0 = (H.W - w0) / 2; H.r0 = 30;
      } else { H.k0 = 1; H.pad0 = 0; H.top0 = 0; H.bot0 = 0; H.side0 = 0; H.r0 = 0; }
      H.dockH = dock.offsetHeight || 58;
      H.safe = safeProbe.offsetHeight;
      H.ctaY = ctaSlot.offsetTop;
    };

    // кнопка: в hero её двигает JS (от верха кадра), внизу экрана — CSS (bottom), чтобы
    // она ехала вместе с панелью браузера и не «телепортировалась» после resize
    let docked = false;
    const dockAt = (y) => css(dock, 'transform', `translate3d(-50%, ${y.toFixed(1)}px, 0)`);
    const setDocked = (v) => {
      if (v === docked) return;
      docked = v;
      dock.classList.toggle('is-docked', v);
      if (v) css(dock, 'transform', '');
    };
    const renderHero = () => {
      const P = heroP;
      const { W, cardW, cardH, cy } = H;
      const Hh = H.H;
      const s = easeIO(clamp(P / 0.42));
      const f = easeIO(clamp((P - 0.5) / 0.46));
      const topIn = lerp(H.top0, cy - cardH / 2, s);
      const lift = (-f * (cy + cardH / 2 + 40)).toFixed(1);
      const k = lerp(H.k0, H.k1, s);
      if (H.mob) {
        // Телефон: только transform. Карточка растянута на высоту экрана (лишняя ширина и скруглённые углы
        // за краями экрана) и сжимается к своему размеру; кадр внутри масштабируется обратно, чтобы на экране
        // стоять там же, где раньше. Раньше рамку резал clip-path, а его Safari на iPhone перерисовывает
        // каждый кадр поверх видео: сцена шла рывками, ~15 кадров/с.
        const S = lerp(Hh, cardH, s) / cardH, kl = k / S;
        css(media, 'transform', `translate3d(0, ${lift}px, 0) scale(${S.toFixed(4)})`);
        css(frame, 'transform', `translate3d(${(-H.Fw * kl / 2).toFixed(2)}px, ${((topIn - lerp(H.pad0, H.pad, s) - cy) / S + cardH / 2).toFixed(2)}px, 0) scale(${kl.toFixed(5)})`);
      } else {
        const botIn = lerp(H.bot0, Hh - cy - cardH / 2, s), sideIn = lerp(H.side0, (W - cardW) / 2, s);
        css(media, 'clipPath', `inset(${topIn.toFixed(1)}px ${sideIn.toFixed(1)}px ${botIn.toFixed(1)}px ${sideIn.toFixed(1)}px round ${lerp(H.r0, 30, s).toFixed(1)}px)`);
        css(media, 'transform', `translate3d(0, ${lift}px, 0)`);
        css(frame, 'transform', `translate3d(${(-H.Fw * k / 2).toFixed(2)}px, ${(topIn - lerp(H.pad0, H.pad, s)).toFixed(1)}px, 0) scale(${k.toFixed(5)})`);
      }
      css(media, 'visibility', f >= 1 ? 'hidden' : 'visible');
      css(shade, 'opacity', lerp(1, 0.2, s).toFixed(3));
      // фраза появляется, только когда карточка уже уходит вверх: за ней текст не просвечивает
      const t = clamp((f - 0.5) / 0.42);
      css(statement, 'visibility', t > 0 ? 'visible' : 'hidden');
      css(statement, 'opacity', t.toFixed(3));
      css(statement, 'transform', `translate3d(0, ${(44 * (1 - easeOut(t))).toFixed(1)}px, 0)`);
      const c = clamp(P / 0.16);
      css(content, 'opacity', (1 - c).toFixed(3));
      css(content, 'transform', `translate3d(0, ${(-50 * clamp(P / 0.24)).toFixed(1)}px, 0)`);
      css(content, 'visibility', c >= 1 ? 'hidden' : 'visible');
      floats.forEach((el, i) => {
        if (el.offsetParent === null) return;
        const e = easeOut(clamp((P - 0.1 - i * 0.045) / 0.3));
        const [dx, dy, rot] = floatDir[i];
        const x = (1 - e) * dx * W * 0.32;
        const y = (1 - e) * dy * Hh * 0.25 - f * Hh * floatSpeed[i];
        css(el, 'opacity', e.toFixed(3));
        css(el, 'transform', `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) rotate(${((1 - e) * rot).toFixed(2)}deg)`);
        css(el, 'visibility', e <= 0 || f >= 1 ? 'hidden' : 'visible');
      });
      if (P >= 0.7) setDocked(true);
      else {
        setDocked(false);
        const yDock = innerHeight - H.dockH - DOCK_GAP - H.safe;
        // на телефоне кнопка сразу едет вниз экрана, чтобы не перекрывать карточку
        const yCard = isDesk() ? cy + cardH / 2 - H.dockH - 26 : yDock;
        const d = easeIO(clamp((P - 0.5) / 0.2));
        dockAt(P < 0.5 ? lerp(H.ctaY, yCard, s) : lerp(yCard, yDock, d));
      }
    };
    measureHero(); renderHero();
    // Ритм без подмены скролла: лист шагов (margin-top: -100vh) начинает выглядывать снизу, пока карточка
    // уходит вверх, и к моменту, когда фраза проявилась целиком, стоит сразу под текстом. Поэтому от карточки
    // до фразы и от фразы до шагов прокрутки примерно поровну. Высоту сцены считаем от низа текста фразы.
    const stFullP = (() => { let a = 0.5, b = 1; for (let i = 0; i < 24; i++) { const m = (a + b) / 2; if ((easeIO(clamp((m - 0.5) / 0.46)) - 0.5) / 0.42 >= 1) b = m; else a = m; } return b; })();
    const sizeHero = () => {
      measureHero();
      const last = statement.lastElementChild; // фраза — absolute на весь кадр, offsetTop без анимации
      const peek = clamp(last.offsetTop + last.offsetHeight + 44, H.H * 0.6, H.H * 0.88);
      hero.style.height = Math.round(stFullP * H.dist + peek + H.H) + 'px';
    };
    sizeHero();
    ScrollTrigger.addEventListener('refreshInit', sizeHero);
    ScrollTrigger.create({
      trigger: hero, start: 'top top', end: () => '+=' + Math.round(H.dist),
      onUpdate: (self) => { heroP = self.progress; renderHero(); },
      onRefresh: (self) => { measureHero(); heroP = self.progress; renderHero(); },
    });
    window.addEventListener('resize', () => { measureHero(); renderHero(); });

    new IntersectionObserver(([en]) => { mediaInView = en.isIntersecting; if (mediaInView) playVideo(); else video.pause(); }).observe(media);
    dock.classList.add('is-ready');

    // где внизу экрана своя кнопка или управление, общая кнопка уходит (причин может быть несколько сразу)
    const away = new Set();
    const setAway = (key, on) => { if (on) away.add(key); else away.delete(key); dock.classList.toggle('is-away', away.size > 0); };

    /* =====================================================
       МЕНЮ: только по клику. Вся анимация — CSS (.is-open), страница и шапка не двигаются.
       ===================================================== */
    let menuY = 0;
    function setMenu(v) {
      if (v === menuOpen) return;
      menuOpen = v;
      menuY = scrollY;
      menu.classList.toggle('is-open', v);
      menu.inert = !v;
      burger.setAttribute('aria-expanded', String(v));
      $('[data-menu-label]').textContent = v ? 'Закрыть меню' : 'Открыть меню';
    }
    burger.addEventListener('click', () => setMenu(!menuOpen));
    document.addEventListener('pointerdown', (e) => { if (menuOpen && !menu.contains(e.target) && !nav.contains(e.target)) setMenu(false); });
    window.addEventListener('scroll', () => { if (menuOpen && Math.abs(scrollY - menuY) > 80) setMenu(false); }, { passive: true });

    /* ---------- окна: затемнение и общие ходы ---------- */
    const T = (d) => (reduce ? 0.01 : d);
    const showScrim = () => { scrim.hidden = false; gsap.to(scrim, { opacity: 1, duration: T(0.3), overwrite: true }); };
    const hideScrim = () => gsap.to(scrim, { opacity: 0, duration: T(0.25), overwrite: true, onComplete: () => { if (!accessOpen && !rOpen) scrim.hidden = true; } });
    scrim.addEventListener('click', () => { closeAccess(); closeReviews(); });

    /* ---------- шит доступа ---------- */
    function openAccess() {
      if (accessOpen) return;
      setMenu(false);
      accessOpen = true; lock(); showScrim();
      dock.setAttribute('aria-expanded', 'true');
      access.hidden = false;
      gsap.killTweensOf(access);
      if (isDesk()) gsap.fromTo(access, { y: 36, yPercent: 0, opacity: 0 }, { y: 0, opacity: 1, duration: T(0.4), ease: 'power3.out' });
      else gsap.fromTo(access, { y: 0, yPercent: 100, opacity: 1 }, { yPercent: 0, duration: T(0.45), ease: 'power3.out' });
      setTimeout(() => { if (accessOpen) $('.sheet__close', access).focus({ preventScroll: true }); }, 250);
    }
    function closeAccess() {
      if (!accessOpen) return Promise.resolve();
      accessOpen = false;
      dock.setAttribute('aria-expanded', 'false');
      hideScrim();
      return new Promise((res) => {
        gsap.killTweensOf(access);
        gsap.to(access, {
          ...(isDesk() ? { y: 36, opacity: 0 } : { yPercent: 100 }), duration: T(0.28), ease: 'power2.in',
          onComplete: () => { access.hidden = true; gsap.set(access, { clearProps: 'all' }); unlock(); res(); },
        });
      });
    }
    dock.addEventListener('click', openAccess);
    $('[data-close]', access).addEventListener('click', () => closeAccess());

    /* =====================================================
       Все отзывы — боттом-шит с колонками
       ===================================================== */
    const rbody = $('[data-rsheet-body]', rsheet);
    const rgrid = $('[data-rsheet-grid]', rsheet);
    const rItems = $$('.rsheet__item', rgrid);
    let rCols = 0, rOpener = null;
    const layoutReviews = () => {
      const w = rgrid.clientWidth || innerWidth;
      const n = w >= 900 ? 3 : w >= 560 ? 2 : 1;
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
      rOpen = true; rOpener = e && e.currentTarget ? e.currentTarget : null;
      lock(); showScrim();
      rsheet.hidden = false;
      layoutReviews();
      rbody.scrollTop = 0;
      gsap.killTweensOf(rsheet);
      gsap.fromTo(rsheet, { yPercent: 100, y: 0 }, { yPercent: 0, duration: T(0.5), ease: 'power3.out' });
      setTimeout(() => { if (rOpen) $('.sheet__close', rsheet).focus({ preventScroll: true }); }, 300);
    }
    function closeReviews() {
      if (!rOpen) return Promise.resolve();
      rOpen = false;
      hideScrim();
      return new Promise((res) => {
        gsap.killTweensOf(rsheet);
        gsap.to(rsheet, {
          yPercent: 100, duration: T(0.35), ease: 'power2.in',
          onComplete: () => {
            rsheet.hidden = true; gsap.set(rsheet, { clearProps: 'transform' });
            unlock();
            if (rOpener) rOpener.focus({ preventScroll: true });
            res();
          },
        });
      });
    }
    $$('[data-rsheet-open]').forEach((b) => b.addEventListener('click', openReviews));
    $('[data-close]', rsheet).addEventListener('click', () => closeReviews());
    $$('[data-open-access]').forEach((b) => b.addEventListener('click', () => { closeReviews().then(openAccess); }));
    window.addEventListener('resize', () => { if (rOpen) layoutReviews(); });

    /* =====================================================
       ОТЗЫВ НА ВЕСЬ ЭКРАН: крупное фото, снизу лента превью остальных.
       Листается стрелками, свайпом, клавишами и кликом по превью.
       ===================================================== */
    const lb = $('[data-lb-modal]');
    const lbStage = $('[data-lb-stage]', lb);
    const lbThumbs = $('[data-lb-thumbs]', lb);
    const shots = rItems.map((b) => ({ id: b.dataset.lb, alt: $('img', b).alt, small: $('img', b).getAttribute('src'), ar: b.dataset.fw / b.dataset.fh }));
    const fullSrc = (s) => `assets/img/rv/${s.id}-full.webp`;
    let lbI = -1, lbSlide = null, lbOpener = null, lbMoved = false;
    const buildThumbs = () => {
      if (lbThumbs.children.length) return;
      shots.forEach((s, i) => {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'lb__thumb';
        b.setAttribute('aria-label', `Отзыв ${i + 1} из ${shots.length}`);
        const im = new Image(160, 160); im.alt = ''; im.decoding = 'async'; im.src = `assets/img/rv/${s.id}-s.webp`;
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
      const s = shots[i], old = lbSlide;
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
      lbSlide = el;
      if (old) { gsap.killTweensOf(old); gsap.to(old, { x: `-=${dir * 60}`, opacity: 0, duration: T(0.2), ease: 'power1.in', onComplete: () => old.remove() }); }
      gsap.fromTo(el, { x: dir * 80, opacity: 0, scale: dir ? 1 : 0.96 }, { x: 0, opacity: 1, scale: 1, duration: T(0.4), ease: 'power3.out' });
      [...lbThumbs.children].forEach((b, k) => { if (k === i) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
      const cur = lbThumbs.children[i];
      lbThumbs.scrollTo({ left: cur.offsetLeft - (lbThumbs.clientWidth - cur.offsetWidth) / 2, behavior: dir && !reduce ? 'smooth' : 'auto' });
      // соседние фото — заранее, чтобы листалось без ожидания
      [i + 1, i - 1].forEach((k) => { new Image().src = fullSrc(shots[(k + n) % n]); });
    };
    const openLb = (id, opener) => {
      const i = shots.findIndex((s) => s.id === id);
      if (i < 0 || lbOpen) return;
      setMenu(false);
      lbOpen = true; lbOpener = opener; lbI = -1;
      lock();
      lb.hidden = false;
      buildThumbs();
      lbStage.replaceChildren(); lbSlide = null;
      showShot(i, 0);
      gsap.killTweensOf(lb);
      gsap.fromTo(lb, { opacity: 0 }, { opacity: 1, duration: T(0.25), ease: 'power1.out' });
      $('[data-lb-close]', lb).focus({ preventScroll: true });
    };
    const closeLb = () => {
      if (!lbOpen) return;
      lbOpen = false;
      gsap.killTweensOf(lb);
      gsap.to(lb, { opacity: 0, duration: T(0.2), onComplete: () => { lb.hidden = true; lbStage.replaceChildren(); lbSlide = null; unlock(); if (lbOpener) lbOpener.focus({ preventScroll: true }); } });
    };
    document.addEventListener('click', (e) => { const b = e.target.closest('[data-lb]'); if (b) openLb(b.dataset.lb, b); });
    $('[data-lb-close]', lb).addEventListener('click', closeLb);
    $('[data-lb-prev]', lb).addEventListener('click', () => showShot(lbI - 1, -1));
    $('[data-lb-next]', lb).addEventListener('click', () => showShot(lbI + 1, 1));
    lbStage.addEventListener('click', (e) => { if (!lbMoved && e.target.tagName !== 'IMG') closeLb(); });
    lbThumbs.addEventListener('wheel', (e) => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { lbThumbs.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });
    swipe(lbStage, {
      start: () => { lbMoved = false; },
      move: (dx) => { lbMoved = true; if (lbSlide) gsap.set(lbSlide, { x: dx }); },
      end: (dx, fast) => {
        if (Math.abs(dx) > 70 || fast) showShot(lbI + (dx < 0 ? 1 : -1), dx < 0 ? 1 : -1);
        else if (lbSlide) gsap.to(lbSlide, { x: 0, duration: T(0.3), ease: 'power2.out' });
      },
    });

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
      const first = list[0], last = list[list.length - 1], a = document.activeElement;
      if (!box.contains(a)) { e.preventDefault(); first.focus(); }
      else if (e.shiftKey && a === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && a === last) { e.preventDefault(); first.focus(); }
    });

    /* ---------- свайп влево/вправо (вертикальный жест остаётся прокрутке) ---------- */
    function swipe(el, { start, move, end }) {
      let x0 = 0, y0 = 0, dx = 0, t0 = 0, id = null, on = false;
      el.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse' && e.button) return; id = e.pointerId; x0 = e.clientX; y0 = e.clientY; dx = 0; on = false; t0 = performance.now(); if (start) start(); });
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

    /* ---------- боттом-шиты на телефоне: закрываются свайпом вниз в любом месте шита.
       Если содержимое под пальцем прокручено не до верха — палец просто листает его. ---------- */
    function draggable(sheet, close, scroller) {
      let x0 = 0, y0 = 0, dy = 0, t0 = 0, mode = 0; // 0 — ещё не ясно, 1 — тянем шит, -1 — обычный скролл
      sheet.addEventListener('touchstart', (e) => {
        if (isDesk() || e.touches.length > 1) { mode = -1; return; }
        const t = e.touches[0]; x0 = t.clientX; y0 = t.clientY; dy = 0;
        mode = scroller.contains(e.target) && scroller.scrollTop > 0 ? -1 : 0;
      }, { passive: true });
      sheet.addEventListener('touchmove', (e) => {
        if (mode < 0) return;
        const t = e.touches[0];
        if (mode === 0) {
          const ddx = t.clientX - x0, ddy = t.clientY - y0;
          if (Math.abs(ddx) < 8 && Math.abs(ddy) < 8) return;
          if (ddy <= 0 || Math.abs(ddx) > Math.abs(ddy)) { mode = -1; return; }
          mode = 1; y0 = t.clientY; t0 = performance.now();
          gsap.killTweensOf(sheet); gsap.set(sheet, { yPercent: 0 });
        }
        e.preventDefault();
        dy = Math.max(0, t.clientY - y0);
        gsap.set(sheet, { y: dy });
      }, { passive: false });
      const end = () => {
        const was = mode; mode = 0;
        if (was !== 1) return;
        const v = dy / Math.max(1, performance.now() - t0);
        if (dy > 110 || (dy > 30 && v > 0.6)) close(); else gsap.to(sheet, { y: 0, duration: T(0.35), ease: 'power3.out' });
      };
      sheet.addEventListener('touchend', end);
      sheet.addEventListener('touchcancel', end);
      // мышью (узкое окно на компьютере) — за ручку сверху
      const handle = $('[data-drag-handle]', sheet);
      if (!handle) return;
      let on = false, my = 0, md = 0, mt = 0;
      handle.addEventListener('pointerdown', (e) => { if (isDesk() || e.pointerType !== 'mouse') return; on = true; my = e.clientY; md = 0; mt = performance.now(); handle.setPointerCapture(e.pointerId); gsap.killTweensOf(sheet); gsap.set(sheet, { yPercent: 0 }); });
      handle.addEventListener('pointermove', (e) => { if (!on) return; md = Math.max(0, e.clientY - my); gsap.set(sheet, { y: md }); });
      const mend = () => {
        if (!on) return; on = false;
        const v = md / Math.max(1, performance.now() - mt);
        if (md > 110 || (md > 30 && v > 0.6)) close(); else gsap.to(sheet, { y: 0, duration: T(0.35), ease: 'power3.out' });
      };
      handle.addEventListener('pointerup', mend);
      handle.addEventListener('pointercancel', mend);
    }
    draggable(access, closeAccess, access);
    draggable(rsheet, closeReviews, rbody);

    /* ---------- якоря ---------- */
    const goTo = (t) => {
      const y = t === hero ? 0 : t.getBoundingClientRect().top + scrollY;
      window.scrollTo({ top: y, behavior: reduce ? 'auto' : 'smooth' });
    };
    document.addEventListener('click', (e) => {
      const a = e.target.closest('a[href^="#"]');
      if (!a) return;
      const id = a.getAttribute('href');
      const t = id.length > 1 ? $(id) : null;
      if (!t) return;
      e.preventDefault();
      setMenu(false);
      Promise.all([closeAccess(), closeReviews()]).then(() => goTo(t));
    });

    /* =====================================================
       ШАГИ: слайды переключают кнопки, внутри активной едет прогресс (CSS-анимация 7 с),
       по её окончании — следующий шаг. Страницу не держим, скролл обычный.
       ===================================================== */
    {
      const sec = $('[data-steps]');
      const slides = $$('[data-step]', sec), tabs = $$('[data-step-tab]', sec), strip = $('[data-steps-tabs]', sec);
      let cur = 0;
      const show = (i) => {
        i = (i + slides.length) % slides.length;
        if (i === cur) return;
        cur = i;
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
          e.preventDefault(); manual(cur + d); tabs[cur].focus();
        });
      });
      // прогресс идёт, только пока блок на экране; при «уменьшить движение» шаги меняются лишь по клику
      if (!reduce) {
        sec.classList.add('is-auto', 'is-paused');
        sec.addEventListener('animationend', (e) => { if (e.animationName === 'step-fill') show(cur + 1); });
        new IntersectionObserver(([en]) => sec.classList.toggle('is-paused', en.intersectionRatio < 0.45), { threshold: [0, 0.45, 0.9] }).observe(sec);
      }
      // фото всех шагов — заранее, чтобы первая смена была без загрузки на глазах
      new IntersectionObserver(([en], ob) => {
        if (!en.isIntersecting) return;
        ob.disconnect();
        $$('.step__img img', sec).forEach((im) => { im.loading = 'eager'; if (im.decode) im.decode().catch(() => {}); });
      }, { rootMargin: '120% 0px' }).observe(sec);
      swipe($('[data-steps-stage]', sec), { end: (dx, fast) => { if (Math.abs(dx) > 50 || fast) manual(cur + (dx < 0 ? 1 : -1)); } });
    }

    /* =====================================================
       Старт без прелоадера: первый экран виден сразу (кадр видео + заголовок).
       Остальное создаём следующей задачей — главный поток не занят одним длинным куском.
       ===================================================== */
    setTimeout(setupScroll, 0);

    /* ---------- ленты: собираем, только когда блок близко ---------- */
    {
      const rs = $('[data-ribbons]');
      if (rs) new IntersectionObserver(([en], ob) => { if (en.isIntersecting) { ob.disconnect(); initRibbons(); } }, { rootMargin: '100% 0px' }).observe(rs);
    }

    /* ---------- ТАРИФЫ ----------
       Источник цен и ссылок — data-атрибуты карточек [data-tariff] в #pricing.
       Срок общий для блока и окна «Выбери доступ»; у каждого тарифа своя кнопка оплаты. */
    {
      const box = $('[data-tariffs]'), sheet = $('[data-sheet-tariffs]');
      const cards = $$('[data-tariff]', box), offers = $$('[data-offer]', sheet);
      const TERM = { year: 'год', q: '3\u00A0месяца' };
      const rub = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, '\u00A0') + '\u00A0₽';
      let term = 'year';
      const fill = (el, d) => {
        const price = rub(d[term + 'Price']), pay = $('[data-pay]', el);
        $('[data-price]', el).textContent = price;
        pay.href = d[term + 'Href'];
        pay.setAttribute('aria-label', `Оплатить ${price}: ${TERM[term]}, ${d.name.toLowerCase()}`);
      };
      const render = () => {
        [box, sheet].forEach((sc) => $$('[data-term-btn]', sc).forEach((b) => {
          const on = b.dataset.termBtn === term;
          b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1;
        }));
        cards.forEach((c) => fill(c, c.dataset));
        offers.forEach((o) => fill(o, cards.find((c) => c.dataset.tariff === o.dataset.offer).dataset));
      };
      [box, sheet].forEach((sc) => {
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

    /* ---------- FAQ: ответы раскрываются независимо — соседние не схлопываются и страница не прыгает ---------- */
    $$('[data-faq] details').forEach((d) => {
      const s = $('summary', d), a = $('.faq__a', d);
      s.addEventListener('click', (e) => {
        e.preventDefault();
        gsap.killTweensOf(a);
        if (d.open && !d.dataset.closing) {
          d.dataset.closing = '1';
          gsap.to(a, { height: 0, duration: T(0.3), ease: 'power2.inOut', onComplete: () => { d.open = false; delete d.dataset.closing; a.style.height = ''; ScrollTrigger.refresh(); } });
        } else {
          const from = d.open ? a.offsetHeight : 0;
          delete d.dataset.closing;
          d.open = true;
          gsap.fromTo(a, { height: from }, { height: 'auto', duration: T(0.4), ease: 'power3.out', onComplete: () => { a.style.height = ''; ScrollTrigger.refresh(); } });
        }
      });
    });

    /* =====================================================
       Появление блоков при скролле: один раз, коротко, только opacity и transform
       ===================================================== */
    function setupScroll() {
      const reveal = (els, start = 'top 88%') => {
        if (!els.length) return;
        if (reduce) { gsap.set(els, { opacity: 1 }); return; }
        gsap.set(els, { opacity: 0, y: 26 });
        ScrollTrigger.batch(els, { start, once: true, onEnter: (b) => gsap.to(b, { opacity: 1, y: 0, duration: 0.7, stagger: 0.07, ease: 'power3.out', clearProps: 'transform' }) });
      };
      reveal([...$$('[data-reveal]'), ...$$('.why__card'), ...$$('.tariff'), ...$$('.rv__item').filter((it) => it.offsetParent !== null)]);
      if (isDesk()) reveal($$('.feat__item'));

      /* цифры Кристины досчитываются один раз */
      if (!reduce) $$('[data-count]').forEach((el) => {
        const end = +el.dataset.count, text = el.textContent, o = { v: 0 };
        const fmt = (v) => (el.dataset.format === 'space' ? String(Math.round(v)).replace(/\B(?=(\d{3})+$)/g, '\u00A0') : Math.round(v));
        ScrollTrigger.create({ trigger: el, start: 'top 90%', once: true, onEnter: () => gsap.to(o, { v: end, duration: 1.4, ease: 'power3.out', onUpdate: () => { el.textContent = fmt(o.v); }, onComplete: () => { el.textContent = text; } }) });
      });

      /* отзывы: заголовок бледнеет, когда на него наезжают карточки, — тексты на фото читаются */
      gsap.fromTo('[data-reviews-title]', { opacity: 1 }, {
        opacity: () => (isDesk() ? 0.1 : 1), ease: 'none',
        scrollTrigger: { trigger: '[data-rv]', start: () => (isDesk() ? 'top 36%' : 'top 34%'), end: () => (isDesk() ? 'top 12%' : 'top 14%'), scrub: true, invalidateOnRefresh: true },
      });

      /* общая кнопка внизу не нужна там, где есть свои: шаги, тарифы; подвал не перекрываем */
      ScrollTrigger.create({ trigger: '#how', start: 'top 90%', end: 'bottom 65%', onToggle: (self) => setAway('how', self.isActive) });
      ScrollTrigger.create({ trigger: '#pricing', start: 'top 75%', end: 'bottom 30%', onToggle: (self) => setAway('pricing', self.isActive) });
      ScrollTrigger.create({ trigger: '[data-footer]', start: 'top bottom-=30', end: 'bottom top', onToggle: (self) => setAway('footer', self.isActive) });

      if (document.fonts) document.fonts.ready.then(() => afterLoad(() => ScrollTrigger.refresh(), 1500));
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
          const cells = {}; let x = 0;
          chars.forEach((c) => { const w = Math.ceil((c === '✦' ? FONT : adv[c]) * S) + pad * 2; cells[c] = { x, w }; x += w; });
          const at = document.createElement('canvas'); at.width = Math.max(1, x); at.height = cellH;
          const a = at.getContext('2d');
          a.fillStyle = r.ink; a.textBaseline = 'middle'; a.textAlign = 'center';
          a.font = `600 ${FONT * S}px Geist, -apple-system, "Segoe UI", Arial, sans-serif`;
          chars.forEach((c) => {
            const cell = cells[c], cx = cell.x + cell.w / 2;
            if (c === '✦') drawStar(a, cx, cellH / 2, FONT * 0.36 * S);
            else if (c !== ' ') a.fillText(c, cx, cellH / 2 + FONT * 0.04 * S);
          });
          r.atlas = at;
          r.glyphs = [...txt].map((c) => ({ c, adv: adv[c], cell: cells[c] }));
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
        const S = dpr * k;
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
              const X = (L.X[ii] * k + ox) * dpr, Y = (L.Y[ii] * k + oy) * dpr;
              ctx.setTransform(co, si, -si, co, X, Y);
              ctx.drawImage(r.atlas, g.cell.x, 0, g.cell.w, r.cellH, -g.cell.w / 2, -r.cellH / 2, g.cell.w, r.cellH);
            }
            s += g.adv; gi++; if (gi === n) gi = 0;
          }
        });
        ctx.setTransform(1, 0, 0, 1, 0, 0);
      };
      const tick = (time, dt) => {
        if (!visible || !ready) return;
        const target = 1 + Math.min(Math.abs(scrollVel) * 0.0045, 4);
        speed += (target - speed) * 0.08;
        const step = 46 * speed * (Math.min(dt, 50) / 1000);
        R.forEach((r) => { r.off += r.dir * step; });
        draw();
      };
      new IntersectionObserver(([en]) => { visible = en.isIntersecting; }, { rootMargin: '80px 0px' }).observe(sec);
      if (!reduce) gsap.ticker.add(tick);
      let rt;
      const ro = new ResizeObserver(() => { clearTimeout(rt); rt = setTimeout(build, 120); });
      ro.observe(sec);
      const fl = document.fonts && document.fonts.load ? document.fonts.load(`600 ${FONT}px Geist`, 'ПАСТА') : Promise.resolve();
      Promise.race([fl, new Promise((r) => setTimeout(r, 1500))]).then(build, build);
    }
  }
})();
