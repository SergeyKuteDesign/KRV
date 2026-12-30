/* =========================================================
   Окно cookie и Яндекс Метрика — один файл на все страницы сайта.

   Пока человек не нажал «Принять все» (или не включил «Аналитические cookie» в настройках), к Яндексу
   не уходит ни одного запроса. Отказ и отзыв согласия выключают счётчик и стирают его cookie.
   Выбор лежит в localStorage: cookie-consent = {v, a: 1 — можно, 0 — нельзя, t: когда выбрали};
   через год спрашиваем снова. Меняется состав cookie или текст согласия → поднять VER, спросим всех заново.
   Открыть настройки можно с любой страницы: кнопка с атрибутом data-cookie-settings.
   ========================================================= */
(() => {
  'use strict';

  const YM = 115276254; // номер счётчика Яндекс Метрики
  const TAG = `https://mc.yandex.ru/metrika/tag.js?id=${YM}`;
  const KEY = 'cookie-consent', VER = 1, YEAR = 365 * 864e5;
  const POLICY = '/privacy';
  const root = document.documentElement;
  const hero = document.querySelector('[data-hero]'); // есть только на главной
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- выбор ---------- */
  let memory = null; // если хранилище закрыто, выбор живёт до закрытия страницы
  const read = () => {
    try { const c = JSON.parse(localStorage.getItem(KEY)); if (c && c.v === VER && Date.now() - c.t < YEAR) return c; } catch (e) { /* нет или испорчено */ }
    return memory;
  };
  const allowed = () => { const c = read(); return !!c && c.a === 1; };
  const save = (a) => { memory = { v: VER, a: a ? 1 : 0, t: Date.now() }; try { localStorage.setItem(KEY, JSON.stringify(memory)); } catch (e) { /* только в памяти */ } };

  /* ---------- Метрика с Вебвизором ---------- */
  let running = false, waiting = false;
  const run = () => {
    if (running || !allowed()) return;
    running = true;
    const ym = window.ym = window.ym || function () { (window.ym.a = window.ym.a || []).push(arguments); };
    ym.l = Date.now();
    const s = document.createElement('script');
    s.async = true; s.src = TAG;
    document.head.appendChild(s);
    ym(YM, 'init', { ssr: true, webvisor: true, clickmap: true, referrer: document.referrer, url: location.href, accurateTrackBounce: true, trackLinks: true });
  };
  /* При старте Метрика занимает процессор примерно на 1 с (снимок страницы для Вебвизора). На главной это не должно
     попасть на прокрутку, поэтому tag.js скачивается заранее, а запускается, когда человек замер и ничего не трогает:
     0,7 с, если на экране есть кнопка тарифа (в блоке или в окне доступа): она уводит в Telegram, и к нажатию счётчик
     уже должен работать; 2 с, если пройден первый экран или открыто окно с отзывами; 5 с где угодно.
     Или сразу, если ушёл со вкладки. */
  const start = () => {
    if (running || waiting) return;
    if (!hero) {
      if (document.readyState === 'complete') run(); else { window.addEventListener('load', run); setTimeout(run, 3000); }
      return;
    }
    waiting = true;
    const evs = ['scroll', 'wheel', 'touchstart', 'touchmove', 'pointerdown', 'keydown'], opt = { passive: true, capture: true };
    let timer;
    const pays = [...document.querySelectorAll('a[data-pay]')]; // у закрытого окна размеры нулевые
    const atPay = () => pays.some((a) => { const r = a.getBoundingClientRect(); return r.width > 0 && r.top < innerHeight && r.bottom > 0; });
    const past = () => document.body.classList.contains('is-locked') || scrollY >= hero.offsetTop + hero.offsetHeight - innerHeight;
    const steps = [[700, atPay], [1300, past], [3000, () => true]]; // сколько ещё ждать покоя и что проверить
    const go = () => {
      clearTimeout(timer); waiting = false;
      evs.forEach((e) => window.removeEventListener(e, wait, opt));
      document.removeEventListener('visibilitychange', gone);
      run();
    };
    const rest = (i) => { timer = setTimeout(() => { if (steps[i][1]()) go(); else rest(i + 1); }, steps[i][0]); };
    const wait = () => { clearTimeout(timer); rest(0); };
    const gone = () => { if (document.visibilityState === 'hidden') go(); };
    const link = document.createElement('link');
    link.rel = 'prefetch'; link.href = TAG;
    document.head.appendChild(link);
    evs.forEach((e) => window.addEventListener(e, wait, opt));
    document.addEventListener('visibilitychange', gone);
    wait();
  };
  /* Кнопка тарифа уводит в Telegram прямо отсюда. Работающий счётчик видит переход сам (trackLinks). Если он ещё не готов,
     запускаем и передаём ему ссылку: на телефоне Telegram открывается поверх, страница живёт, и счётчик успеет её отправить. */
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[data-pay]');
    if (a && allowed() && !window['yaCounter' + YM]) { run(); window.ym(YM, 'extLink', a.href); }
  });
  /* стереть всё, что Метрика оставила в браузере */
  const forget = () => {
    const old = 'expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/', parts = location.hostname.split('.');
    document.cookie.split(';').map((c) => c.split('=')[0].trim()).filter((n) => /^_ym|^gdpr$/.test(n)).forEach((n) => {
      document.cookie = `${n}=; ${old}`;
      for (let i = 0; i < parts.length - 1; i++) document.cookie = `${n}=; ${old}; domain=.${parts.slice(i).join('.')}`;
    });
    ['localStorage', 'sessionStorage'].forEach((s) => { try { Object.keys(window[s]).filter((k) => /^_ym/.test(k)).forEach((k) => window[s].removeItem(k)); } catch (e) { /* закрыто */ } });
  };
  const choose = (yes) => {
    save(yes);
    window['disableYaCounter' + YM] = !yes; // штатный выключатель Метрики
    if (yes) { hide(); start(); return; }
    forget();
    // счётчик уже работает на этой странице: перезагрузка — единственный способ убрать его целиком
    if (running) location.reload(); else hide();
  };

  /* ---------- окно ---------- */
  const CSS = `
.ck { position: fixed; z-index: 70; left: 16px; bottom: calc(16px + env(safe-area-inset-bottom)); width: min(480px, calc(100vw - 32px)); max-height: calc(100vh - 32px); max-height: calc(100dvh - 32px); overflow-y: auto; overscroll-behavior: contain; padding: 24px; border-radius: 30px; background: #1D1B14; color: #F7F5EC; font: 400 15px/1.5 "Geist", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; box-shadow: 0 30px 70px -26px rgba(20, 18, 11, .75); transition: opacity .3s, transform .5s cubic-bezier(.2, .8, .2, 1); }
.ck.is-off { opacity: 0; transform: translate3d(0, 28px, 0); }
.ck p { margin: 0; color: rgba(247, 245, 236, .84); text-wrap: pretty; } .ck p + p { margin-top: 8px; }
.ck a { color: #DCE7A9; text-underline-offset: 3px; text-decoration-color: rgba(220, 231, 169, .5); }
.ck button { margin: 0; border: 0; font: inherit; color: inherit; cursor: pointer; -webkit-tap-highlight-color: transparent; }
.ck :focus-visible { outline: 2px solid #DCE7A9; outline-offset: 2px; }
.ck__row { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 18px; }
.ck .ck__b { flex: 1 1 auto; height: 46px; padding: 0 18px; border-radius: 99px; background: rgba(247, 245, 236, .16); font-weight: 500; line-height: 1; white-space: nowrap; transition: background-color .25s, color .25s; }
.ck .ck__b--main { background: #FFFDF6; color: #1D1B14; } .ck .ck__b--text { padding: 0 10px; background: none; font-weight: 600; }
@media (hover: hover) { .ck .ck__b:hover { background: rgba(247, 245, 236, .26); } .ck .ck__b--main:hover { background: #DCE7A9; } .ck .ck__b--text:hover { background: none; color: #DCE7A9; } }
.ck .ck__back { display: grid; place-items: center; width: 44px; height: 44px; margin: -8px 0 6px -10px; padding: 0; border-radius: 50%; background: none; transition: background-color .25s; }
@media (hover: hover) { .ck .ck__back:hover { background: rgba(247, 245, 236, .16); } }
.ck__back svg { display: block; width: 24px; height: 24px; }
.ck h2 { margin: 0 0 12px; font: 400 32px/1 "Noto Serif Display", "Times New Roman", Georgia, serif; font-stretch: 62.5%; letter-spacing: -.01em; text-wrap: balance; }
.ck__cats { display: grid; gap: 8px; margin-top: 18px; }
.ck__cat { padding: 14px 16px; border-radius: 22px; background: rgba(247, 245, 236, .09); }
.ck__line { display: flex; align-items: center; gap: 12px; }
.ck .ck__more { flex: 1; display: grid; grid-template-columns: 16px minmax(0, 1fr); align-items: center; gap: 0 12px; padding: 0; background: none; text-align: left; line-height: 1.35; }
.ck__more b { font-weight: 500; } .ck__more small { grid-column: 2; font-size: 13px; color: rgba(247, 245, 236, .7); }
.ck__more i { position: relative; grid-row: span 2; width: 16px; height: 16px; }
.ck__more i::before, .ck__more i::after { content: ""; position: absolute; left: 0; top: 7px; width: 16px; height: 1.6px; border-radius: 2px; background: currentColor; transition: transform .3s; }
.ck__more i::after { transform: rotate(90deg); } .ck__more[aria-expanded="true"] i::after { transform: none; }
.ck p.ck__info { margin: 10px 0 2px 28px; font-size: 14px; line-height: 1.45; } .ck [hidden] { display: none !important; }
.ck .ck__sw { flex: none; position: relative; width: 52px; height: 30px; padding: 0; border-radius: 99px; background: rgba(247, 245, 236, .24); transition: background-color .25s; }
.ck .ck__sw::before { content: ""; position: absolute; inset: -8px; }
.ck__sw i { position: absolute; left: 4px; top: 4px; width: 22px; height: 22px; border-radius: 50%; background: #F7F5EC; transition: transform .25s cubic-bezier(.2, .8, .2, 1), background-color .25s; }
.ck .ck__sw[aria-checked="true"] { background: #DCE7A9; } .ck__sw[aria-checked="true"] i { background: #2E3520; transform: translateX(22px); }
.ck__set .ck__b { display: block; width: 100%; margin-top: 16px; }
/* на главной окно встаёт рядом с карточкой видео, а не поверх неё */
@media (min-width: 768px) {
  .ck__row { gap: 6px; container-type: inline-size; } .ck .ck__row .ck__b { padding: 0 15px; } .ck .ck__row .ck__b--text { padding: 0 6px; }
  .ck--hero { width: clamp(336px, calc(50% - (100vh - 32px) * .4 - 28px), 480px); padding: 20px; font-size: 14.5px; }
  .ck--hero .ck__row .ck__b { padding: 0 11px; } .ck--hero .ck__row .ck__b--text { padding: 0 2px; }
  /* сбоку места нет (планшет, узкое окно): окно низкое и широкое, чтобы заголовок остался виден */
  .ck--low { --w: min(800px, 100% - 32px); left: calc(50% - var(--w) / 2); width: var(--w); padding: 18px; font-size: 13.5px; line-height: 1.45; }
  .ck--low.is-set { --w: 480px; }
  .ck--low p + p { margin-top: 4px; } .ck--low .ck__row { margin-top: 14px; } .ck--low .ck__row .ck__b { flex: none; padding: 0 22px; }
}
/* рядом с видео на ноутбуке чуть тесно: кнопки компактнее, зато все три в ряд */
@container (min-width: 337px) and (max-width: 379px) { .ck--hero .ck__row .ck__b { padding: 0 9px; font-size: 13px; } .ck--hero .ck__row .ck__b--text { padding: 0 2px; } }
@media (max-width: 767px) {
  .ck { left: 8px; right: 8px; bottom: calc(8px + env(safe-area-inset-bottom)); width: auto; max-height: calc(100vh - 16px); max-height: calc(100dvh - 16px); padding: 16px; border-radius: 26px; font-size: 13px; line-height: 1.38; }
  .ck p + p { margin-top: 4px; } .ck__main p { text-wrap: wrap; } .ck__row { gap: 6px; margin-top: 12px; } .ck .ck__b { height: 44px; padding: 0 9.5px; font-size: 13px; } .ck .ck__b--text { padding: 0 2px; }
  /* на главной сверху ещё шапка: окно под неё не заходит */
  .ck--hero { max-height: calc(100vh - 84px); max-height: calc(100dvh - 84px); }
  .ck h2 { font-size: 30px; } .ck__cats { margin-top: 14px; } .ck .ck__more { font-size: 15px; } .ck__set p { font-size: 14px; } .ck .ck__set .ck__b { margin-top: 12px; font-size: 15px; }
}
@media (prefers-reduced-motion: reduce) { .ck, .ck * { transition-duration: .01ms !important; } }
.boot .ck { transition: none; }
@media print { .ck { display: none; } }`;

  const HTML = `
<div class="ck__main">
  <p>Мы&nbsp;используем файлы cookie и&nbsp;сервисы веб-аналитики для&nbsp;корректной работы сайта, анализа посещаемости и&nbsp;улучшения сервиса.</p>
  <p>Обязательные cookie работают всегда, аналитические&nbsp;— только с&nbsp;твоего согласия.</p>
  <p>Подробнее&nbsp;— в&nbsp;<a href="/cookies">Согласии на&nbsp;использование файлов cookie</a> и&nbsp;<a href="${POLICY}">Политике обработки персональных данных</a>.</p>
  <div class="ck__row">
    <button class="ck__b ck__b--main" type="button" data-ck="all">Принять все</button>
    <button class="ck__b" type="button" data-ck="min">Только обязательные</button>
    <button class="ck__b ck__b--text" type="button" data-ck="set">Настроить</button>
  </div>
</div>
<div class="ck__set" hidden>
  <button class="ck__back" type="button" data-ck="back"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
  <h2 id="ck-title" tabindex="-1">Настройки использования файлов cookie</h2>
  <p>Ты&nbsp;можешь выбрать, какие категории cookie разрешаешь использовать. Обязательные cookie необходимы для&nbsp;работы сайта и&nbsp;не&nbsp;могут быть отключены через&nbsp;это&nbsp;окно. Аналитические cookie используются только&nbsp;при&nbsp;твоём согласии.</p>
  <div class="ck__cats">
    <div class="ck__cat">
      <div class="ck__line"><button class="ck__more" type="button" aria-expanded="false" aria-controls="ck-i1"><i aria-hidden="true"></i><b>Обязательные cookie</b><small>Всегда разрешено</small></button></div>
      <p class="ck__info" id="ck-i1" hidden>Помнят твой выбор в&nbsp;этом окне и&nbsp;место на&nbsp;странице, чтобы&nbsp;сайт не&nbsp;спрашивал одно и&nbsp;то&nbsp;же. Никуда не&nbsp;передаются.</p>
    </div>
    <div class="ck__cat">
      <div class="ck__line"><button class="ck__more" type="button" aria-expanded="false" aria-controls="ck-i2"><i aria-hidden="true"></i><b>Аналитические cookie</b><small data-ck-state>Запрещено</small></button>
        <button class="ck__sw" type="button" role="switch" aria-checked="false" aria-label="Аналитические cookie" data-ck="toggle"><i aria-hidden="true"></i></button></div>
      <p class="ck__info" id="ck-i2" hidden>Яндекс Метрика с&nbsp;Вебвизором: какие страницы открывают, куда нажимают и&nbsp;где уходят.</p>
    </div>
  </div>
  <button class="ck__b ck__b--main" type="button" data-ck="save">Сохранить настройки</button>
</div>`;

  const ARROW = 'M19 12H5M11 6l-6 6 6 6', CROSS = 'M6 6l12 12M18 6L6 18';
  let card = null, shown = false, over = false, opener = null, off = 0;
  const q = (s) => card.querySelector(s);
  const toggle = (on) => { q('[data-ck="toggle"]').setAttribute('aria-checked', String(on)); q('[data-ck-state]').textContent = on ? 'Разрешено' : 'Запрещено'; };
  const view = (settings) => { q('.ck__main').hidden = settings; q('.ck__set').hidden = !settings; card.classList.toggle('is-set', settings); card.scrollTop = 0; };
  // на сколько поднять кнопку «получить доступ», чтобы она стояла в 8px над окном (внизу экрана у неё отступ 16px)
  const tell = () => window.dispatchEvent(new CustomEvent('krv:ck', { detail: shown && over ? card.offsetHeight + (window.innerWidth > 767 ? 8 : 0) : 0 }));
  // то же условие, что в ширине .ck--hero: хватает ли места слева от карточки видео. Не хватает — окно стоит внизу, на месте кнопки
  const fit = () => {
    const phone = window.innerWidth < 768, low = !!hero && !phone && window.innerWidth / 2 - (window.innerHeight - 32) * 0.4 - 28 < 336;
    card.classList.toggle('ck--low', low);
    // На внутренних страницах проверяем, осталось ли слева от кнопки «Назад» место под окно.
    const backButton = document.querySelector('[data-back]');
    over = hero ? phone || low : !!backButton && (phone || card.offsetLeft + card.offsetWidth + 8 > backButton.offsetLeft);
    root.classList.toggle('ck-over', shown && over);
    tell();
  };
  const sizes = window.ResizeObserver ? new ResizeObserver(fit) : null; // экран настроек выше, чем вопрос
  const build = () => {
    const style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);
    card = document.createElement('section');
    card.className = 'ck is-off' + (hero ? ' ck--hero' : '');
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-label', 'Файлы cookie');
    card.innerHTML = HTML;
    card.addEventListener('click', (e) => {
      const more = e.target.closest('.ck__more');
      if (more) { const open = more.getAttribute('aria-expanded') !== 'true'; more.setAttribute('aria-expanded', String(open)); document.getElementById(more.getAttribute('aria-controls')).hidden = !open; return; }
      const b = e.target.closest('[data-ck]');
      if (!b) return;
      const on = q('[data-ck="toggle"]').getAttribute('aria-checked') === 'true';
      ({ all: () => choose(true), min: () => choose(false), set: () => settings(false), toggle: () => toggle(!on), save: () => choose(on), back })[b.dataset.ck]();
    });
    card.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !q('.ck__set').hidden) { e.stopPropagation(); back(); } });
  };
  const show = () => {
    if (!card) build();
    clearTimeout(off);
    if (!shown) {
      shown = true;
      document.body.prepend(card); // первым в странице: с клавиатуры до него один Tab
      fit();
      window.addEventListener('resize', fit);
      if (sizes) sizes.observe(card);
      card.getBoundingClientRect(); // начальное положение — до перехода
    }
    card.classList.remove('is-off');
  };
  const hide = () => {
    if (!shown) return;
    shown = false;
    card.classList.add('is-off');
    window.removeEventListener('resize', fit);
    if (sizes) sizes.disconnect();
    fit();
    if (opener) { opener.focus({ preventScroll: true }); opener = null; }
    off = setTimeout(() => card.remove(), reduce ? 0 : 320);
  };
  // сам по себе (из подвала) экран настроек закрывается, из окна с вопросом — возвращает к вопросу
  const settings = (alone) => {
    if (!card) build();
    toggle(allowed());
    q('.ck__back path').setAttribute('d', alone ? CROSS : ARROW);
    q('.ck__back').setAttribute('aria-label', alone ? 'Закрыть' : 'Назад');
    card.toggleAttribute('data-alone', alone);
    view(true); show();
    q('#ck-title').focus({ preventScroll: true });
  };
  const back = () => {
    if (card.hasAttribute('data-alone') && read()) { hide(); return; }
    view(false);
    q('[data-ck="set"]').focus({ preventScroll: true });
  };
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-cookie-settings]');
    if (b) { opener = b; settings(true); }
  });

  /* ---------- старт: выбора ещё нет — спрашиваем, есть — выполняем. На главной окно встаёт под закрытой заставкой (krv:set),
     а счётчик ждёт, пока она разойдётся (krv:open): оба события шлёт main.js ---------- */
  const when = (stage, fn) => {
    if (!hero || root.classList.contains('is-' + stage)) { fn(); return; }
    let done = false;
    const once = () => { if (!done) { done = true; fn(); } };
    window.addEventListener('krv:' + stage, once, { once: true });
    setTimeout(once, 11000); // скрипт главной не запустился
  };
  if (!allowed()) forget();
  if (!read()) when('set', show); else if (allowed()) when('open', start);
})();
