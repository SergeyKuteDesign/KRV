"""Отдельные страницы сайта: оформление доступа /buy/ (все тарифы), /buy/1tarif … 4tarif
(та же страница с выбранным тарифом), /buy/thanks, /buy/fail, поддержка /support и согласие /cookies.

Тарифы — server/tariffs.json (общий с обработчиком оплаты server/pay.py). Запуск после правки:
    python tools/build_buy.py
Прогоняет страницы через tools/typograph.py. nginx отдаёт их по правилам tools/nginx-buy.conf.

PUBLIC_MODE — как платят на публичных страницах:
  "link" — кнопка ведёт по ссылке Toolsy выбранного тарифа (без формы);
  "form" — форма (почта, ник в Telegram, согласие) → /api/pay/init → оплата Т-Банком.
Страница /buy/test всегда в режиме формы с тестовым терминалом (для проверки, не индексируется).
"""
import html
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PUBLIC_MODE = "form"

TARIFFS = json.loads((ROOT / "server" / "tariffs.json").read_text(encoding="utf-8"))["tariffs"]
BY_N = {t["n"]: t for t in TARIFFS}
# порядок на странице: сначала годовые
ROWS = [("Год", [3, 4]), ("3 месяца", [1, 2])]
DEFAULT_N = 3

# состав тот же, что в блоке «Выбери свой доступ» на главной
INCLUDED = [
    "Приложение и закрытый Telegram-канал",
    "Все рационы и видеорецепты",
    "Списки покупок и трекер питания",
    "Новые рационы по мере выхода",
]
CHAT = ["Общий чат с участницами", "Отвечаю на вопросы о готовке и питании"]
OFERTA = "https://telegra.ph/Publichnaya-oferta-na-zaklyuchenie-abonentskogo-dogovora-na-okazanie-uslug-po-dostupu-k-informacionnym-materialam-v-Telegram-kan-08-24-3"
POLICY = "https://telegra.ph/Politika-obrabotki-personalnyh-dannyh-politika-konfidencialnosti-10-29"

NB = "\u00a0"
CHECK = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10.5l4 4 8-9" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>'


def rub(n: int) -> str:
    s = f"{n:,}".replace(",", NB)
    return f"{s}{NB}₽"


def variant(t) -> str:
    return "с чатом" if t["chat"] else "без чата"


def label(t) -> str:
    return f"{t['term']} · {variant(t)}"


def checkout(sel: int, mode: str) -> str:
    """mode: link | form | test"""
    t = BY_N[sel]
    form = mode in ("form", "test")
    path = "/buy/" if sel == DEFAULT_N and mode != "test" else f"/buy/{sel}tarif"
    rows = []
    for title, ns in ROWS:
        cards = []
        for n in ns:
            x = BY_N[n]
            old = f'<s aria-label="прежняя цена {rub(x["old"])}">{rub(x["old"])}</s>' if x["old"] else ""
            cards.append(f"""            <label class="opt">
              <input type="radio" name="tariff" value="{n}" {"checked " if n == sel else ""}data-label="{label(x)}" data-price="{rub(x['price'])}" data-old="{rub(x['old']) if x['old'] else ''}" {'data-chat ' if x["chat"] else ''}{f'data-href="{x["toolsy"]}" ' if not form else ''}data-path="/buy/{n}tarif">
              <span class="opt__name">{variant(x).capitalize()}</span>
              <span class="opt__mark">{CHECK}</span>
              <span class="opt__price"><b>{rub(x['price'])}</b> {old}</span>
            </label>""")
        rows.append(f"""        <div class="term" role="group" aria-label="{title}">
          <p class="term__t">{title}</p>
          <div class="term__opts">
{chr(10).join(cards)}
          </div>
        </div>""")
    incl = "\n".join(f"          <li>{CHECK}{html.escape(x)}</li>" for x in INCLUDED)
    incl += "\n" + "\n".join(f'          <li data-chat-only{"" if t["chat"] else " hidden"}>{CHECK}{html.escape(x)}</li>' for x in CHAT)

    if form:
        contacts = f"""
        <fieldset class="box">
          <legend class="box__t">Куда прислать доступ</legend>
          <div class="fields">
            <label class="field"><span class="field__l">Почта</span>
              <input class="ym-disable-keys" type="email" name="email" required maxlength="64" autocomplete="email" inputmode="email" placeholder="you@mail.ru"></label>
            <label class="field"><span class="field__l">Ник в{NB}Telegram</span>
              <input class="ym-disable-keys" type="text" name="tg" required maxlength="33" pattern="@?[A-Za-z0-9_]{{5,32}}" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="@nickname" title="Ник в Telegram: латиница, цифры и _, от 5 символов"></label>
          </div>
          <p class="hint">Доступ к{NB}приложению и{NB}закрытому каналу пришлём на{NB}почту и{NB}в{NB}Telegram в{NB}течение 24{NB}часов после оплаты. Чек придёт на{NB}почту.</p>
        </fieldset>"""
        agree = f"""
        <label class="agree"><input type="checkbox" name="consent" value="1" required>
          <span>Принимаю условия <a href="{OFERTA}" target="_blank" rel="noopener">оферты</a> и{NB}даю согласие на{NB}обработку персональных данных по{NB}<a href="{POLICY}" target="_blank" rel="noopener">политике</a></span></label>"""
        pay = '<button class="pay pay--lime" type="submit"><span>Оплатить</span></button>'
        note = f"Оплата картой на{NB}защищённой странице <span class='nw'>Т-Банка</span>. Вопросы{NB}— <a href=\"/support\">в{NB}поддержку</a>"
        open_form = f'<form class="buy" method="post" action="/api/pay/init" data-buy data-mode="{mode}">' + ('\n      <input type="hidden" name="test" value="1">' if mode == "test" else "")
    else:
        contacts = agree = ""
        pay = f'<a class="pay pay--lime" href="{t["toolsy"]}" data-pay><span>Оплатить</span></a>'
        note = f"Вопросы по{NB}оплате и{NB}доступу{NB}— <a href=\"/support\">в{NB}поддержку</a>"
        open_form = '<form class="buy" action="#" data-buy data-mode="link">'
    test_banner = '\n    <p class="banner banner--test">Тестовый режим: оплата через тестовый терминал Т-Банка, деньги не списываются.</p>' if mode == "test" else ""
    title = "Оформление доступа · Что поесть" if path == "/buy/" else f"{label(t)} — {rub(t['price'])} · Что поесть"
    robots = "noindex, nofollow" if mode == "test" else "noindex, follow"
    head = HEAD.format(title=html.escape(title), desc="Тарифы «Что поесть»: приложение и закрытый Telegram-канал на год или 3 месяца, с чатом или без. Выбери тариф и оплати на сайте.",
                       robots=robots, path=path, css=CSS + BUY_CSS, back_href="/support", back="Поддержка")
    return head + f"""
  <main class="wrap">
    <h1 class="name">Оформление <em>доступа</em></h1>{test_banner}
    <p class="banner banner--err" data-err role="alert" hidden></p>

    {open_form}
      <div class="buy__main">
        <fieldset class="box">
          <legend class="box__t">Выбери тариф</legend>
          <p class="box__sub">Приложение, закрытый канал и{NB}все рационы есть в{NB}любом тарифе. С{NB}чатом ещё отвечаю на{NB}твои вопросы.</p>
{chr(10).join(rows)}
        </fieldset>{contacts}
      </div>

      <aside class="total" aria-label="Твой заказ">
        <p class="total__pick" data-pick aria-live="polite">{label(t)}</p>
        <p class="total__price"><b data-total>{rub(t['price'])}</b> <s data-total-old{'' if t['old'] else ' hidden'}>{rub(t['old']) if t['old'] else ''}</s></p>
        <ul class="total__incl">
{incl}
        </ul>{agree}
        {pay}
        <p class="note">{note}</p>
      </aside>
    </form>
  </main>

  <script>
{JS}
  </script>
""" + FOOT + """</body>
</html>
"""


def result_page(kind: str) -> str:
    ok = kind == "thanks"
    head = HEAD.format(title=("Оплата прошла" if ok else "Оплата не прошла") + " · Что поесть", desc="Что поесть — оплата доступа.",
                       robots="noindex, nofollow", path=f"/buy/{kind}", css=CSS + SUP_CSS + BUY_CSS, back_href="/support", back="Поддержка")
    if ok:
        body = f"""      <h1 class="name">Спасибо! <em>Оплата прошла</em></h1>
      <p class="sup__lead">Доступ к{NB}приложению и{NB}закрытому каналу пришлём на{NB}почту и{NB}в{NB}Telegram, которые ты указала, в{NB}течение 24{NB}часов. Чек уже отправлен на{NB}почту.</p>
      <div class="sup__tip">
        <p class="sup__tip-t">Если за{NB}сутки ничего не{NB}пришло</p>
        <ul><li>проверь папку «Спам» в{NB}почте;</li><li>напиши <a href="/support">в{NB}поддержку</a>{NB}— укажи почту и{NB}ник, которые вводила при оплате.</li></ul>
      </div>
      <p class="res__go"><a class="pay" href="/"><span>На{NB}главную</span></a></p>"""
    else:
        body = f"""      <h1 class="name">Оплата <em>не{NB}прошла</em></h1>
      <p class="sup__lead">Деньги не{NB}списаны. Попробуй ещё раз или другой картой. Если не{NB}получается{NB}— напиши <a href="/support">в{NB}поддержку</a>, поможем.</p>
      <p class="res__go"><a class="pay" href="/buy/"><span>Попробовать ещё раз</span></a></p>"""
    return head + f"""
  <main class="wrap">
    <section class="sup res">
{body}
    </section>
  </main>

""" + FOOT + """</body>
</html>
"""


CSS = r"""    @font-face { font-family: "Lobster"; font-display: swap; src: url("/assets/fonts/lobster-logo.woff2") format("woff2"); unicode-range: U+0020, U+0415, U+041E, U+041F, U+0421, U+0422, U+0427, U+042C, U+0435, U+043E, U+043F, U+0441, U+0442, U+044C; }
    @font-face { font-family: "Noto Serif Display"; font-stretch: 62.5%; font-display: swap; src: url("/assets/fonts/noto-rub.woff2") format("woff2"); unicode-range: U+20BD; }
    @font-face { font-family: "Noto Serif Display"; font-stretch: 62.5%; font-display: swap; src: url("/assets/fonts/noto-lat.woff2") format("woff2"); unicode-range: U+0020-007E, U+00A0-00BD, U+2009-2026; }
    @font-face { font-family: "Noto Serif Display"; font-stretch: 62.5%; font-display: swap; src: url("/assets/fonts/noto-cyrillic.woff2") format("woff2"); unicode-range: U+0400-045F; }
    @font-face { font-family: "Noto Serif Display"; font-style: italic; font-stretch: 62.5%; font-display: swap; src: url("/assets/fonts/noto-italic-lat.woff2") format("woff2"); unicode-range: U+0020-007E, U+00A0-00BD, U+2009-2026; }
    @font-face { font-family: "Noto Serif Display"; font-style: italic; font-stretch: 62.5%; font-display: swap; src: url("/assets/fonts/noto-italic-cyrillic.woff2") format("woff2"); unicode-range: U+0400-045F; }
    @font-face { font-family: "Geist"; font-weight: 400 600; font-display: swap; src: url("/assets/fonts/geist-rub.woff2") format("woff2"); unicode-range: U+20BD; }
    @font-face { font-family: "Geist"; font-weight: 400 600; font-display: swap; src: url("/assets/fonts/geist-lat.woff2") format("woff2"); unicode-range: U+0020-007E, U+00A0-00BD, U+2009-2026; }
    @font-face { font-family: "Geist"; font-weight: 400 600; font-display: swap; src: url("/assets/fonts/geist-cyrillic.woff2") format("woff2"); unicode-range: U+0400-045F; }
    :root { --milk: #F7F5EC; --paper: #FFFDF6; --cream: #EEE9DA; --ink: #1D1B14; --ink-2: #4B483B; --ink-3: #6B6754; --olive: #5E6A3A; --olive-deep: #2E3520; --lime: #DCE7A9; --clay: #96583F; --clay-deep: #7A4632;
      --display: "Noto Serif Display", "Times New Roman", Georgia, serif; --sans: "Geist", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; --g: clamp(16px, 4vw, 40px); --w: 1120px; }
    *, *::before, *::after { box-sizing: border-box; }
    html { -webkit-text-size-adjust: 100%; }
    body { margin: 0; min-height: 100svh; display: flex; flex-direction: column; background: var(--cream); color: var(--ink); font: 400 16px/1.5 var(--sans); -webkit-font-smoothing: antialiased; }
    h1, h2, p, ul { margin: 0; padding: 0; }
    ul { list-style: none; }
    a { color: inherit; }
    [hidden] { display: none !important; }
    :focus-visible { outline: 2px solid var(--clay); outline-offset: 3px; border-radius: 6px; }

    .top { display: flex; align-items: center; justify-content: space-between; gap: 16px; width: min(100%, calc(var(--w) + 2 * var(--g))); margin: 0 auto; padding: 18px var(--g); }
    .logo { display: inline-flex; align-items: center; gap: 8px; text-decoration: none; }
    .logo img { width: 44px; height: 44px; }
    .logo span { font-family: "Lobster", Georgia, serif; font-size: 26px; line-height: 1; color: var(--olive-deep); }
    .back { font-size: 15px; font-weight: 500; text-underline-offset: 5px; text-decoration-color: rgba(29, 27, 20, .3); }

    .wrap { flex: 1; width: min(100%, calc(var(--w) + 2 * var(--g))); margin: 0 auto; padding: clamp(8px, 3vh, 32px) var(--g) 48px; }
    .name { font-family: var(--display); font-stretch: 62.5%; font-weight: 400; letter-spacing: -.01em; font-size: clamp(42px, 7vw, 84px); line-height: .95; text-wrap: balance; }
    .name em { font-style: italic; color: var(--olive); }
    .pay { display: flex; align-items: center; justify-content: center; width: 100%; height: 60px; padding: 0 30px 3px; border: 0; border-radius: 999px; background: var(--clay); color: var(--milk); text-decoration: none; font-family: var(--display); font-stretch: 62.5%; font-style: italic; font-size: 25px; line-height: 1; cursor: pointer; transition: background-color .25s; }
    .pay:hover { background: var(--clay-deep); }
    .pay:focus-visible { border-radius: 999px; }
    .pay--lime { background: var(--lime); color: var(--olive-deep); }
    .pay--lime:hover { background: var(--paper); }
    .pay:disabled { opacity: .7; cursor: default; }

    .foot { width: min(100%, calc(var(--w) + 2 * var(--g))); margin: 0 auto; padding: 0 var(--g) calc(28px + env(safe-area-inset-bottom)); font-size: 13px; color: var(--ink-3); }
    .foot nav { display: flex; flex-wrap: wrap; gap: 6px 18px; margin-bottom: 8px; }
    .foot a, .foot button { text-underline-offset: 3px; text-decoration-color: rgba(29, 27, 20, .3); }
    .foot button { padding: 0; border: 0; background: none; font: inherit; color: inherit; text-decoration-line: underline; cursor: pointer; }
    @media (prefers-reduced-motion: reduce) { *, *::before, *::after { transition-duration: .01ms !important; } }"""

FOOT = """  <footer class="foot">
    <nav>
      <a href="/support">Поддержка</a>
      <a href="https://telegra.ph/Publichnaya-oferta-na-zaklyuchenie-abonentskogo-dogovora-na-okazanie-uslug-po-dostupu-k-informacionnym-materialam-v-Telegram-kan-08-24-3" target="_blank" rel="noopener">Публичная оферта</a>
      <a href="https://telegra.ph/Politika-obrabotki-personalnyh-dannyh-politika-konfidencialnosti-10-29" target="_blank" rel="noopener">Политика обработки данных</a>
      <a href="/cookies">Согласие на cookie</a>
      <button type="button" data-cookie-settings>Настройки cookie</button>
    </nav>
    <p>© 2026 ИП Серая Кристина Александровна · ИНН 272391244662 · ОГРНИП 324237500082711</p>
  </footer>
"""

HEAD = """<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <title>{title}</title>
  <meta name="description" content="{desc}">
  <meta name="robots" content="{robots}">
  <link rel="canonical" href="https://vaskristi.ru{path}">
  <meta name="theme-color" content="#F7F5EC">
  <link rel="icon" href="/assets/img/favicon.ico" sizes="any">
  <link rel="icon" href="/assets/img/favicon-32.png" sizes="32x32" type="image/png">
  <link rel="apple-touch-icon" href="/assets/img/apple-touch-icon.png">
  <link rel="preload" as="font" href="/assets/fonts/noto-cyrillic.woff2" type="font/woff2" crossorigin>
  <link rel="preload" as="font" href="/assets/fonts/geist-cyrillic.woff2" type="font/woff2" crossorigin>
  <link rel="preload" as="font" href="/assets/fonts/geist-lat.woff2" type="font/woff2" crossorigin>
  <style>
{css}
  </style>
  <!-- окно cookie и Яндекс Метрика: счётчик загружается только после согласия -->
  <script src="/assets/js/consent.js?v=dev" defer></script>
</head>
<body>
  <header class="top">
    <a class="logo" href="/" aria-label="Что поесть — на главную">
      <img src="/assets/img/mascot-96.webp" width="96" height="96" alt="">
      <span aria-hidden="true">Что\u00a0поесть</span>
    </a>
    <a class="back" href="{back_href}">{back}</a>
  </header>
"""

EMAIL = "kristina-vasiliu@mail.ru"
TG = "algrey"


def support_page() -> str:
    head = HEAD.format(title="Поддержка · Что поесть", desc=f"Поддержка «Что поесть»: вопросы по оплате, доступу к каналу и приложению — почта {EMAIL} или Telegram @{TG}.",
                       robots="index, follow", path="/support", css=CSS + SUP_CSS, back_href="/#pricing", back="Тарифы")
    return head + f"""
  <main class="wrap">
    <section class="sup">
      <h1 class="name">Есть вопрос? <em>Напиши нам</em></h1>
      <p class="sup__lead">Оплата, доступ к{NB}закрытому каналу, приложение или{NB}рационы{NB}— поможем разобраться.</p>

      <div class="sup__list">
        <a class="sup__c" href="https://t.me/{TG}" target="_blank" rel="noopener">
          <span class="sup__ic sup__ic--tg" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M21 4.5 2.9 11.4c-.9.4-.9 1.6.1 1.9l4.4 1.4 1.7 5.3c.2.7 1.1.9 1.6.4l2.5-2.4 4.6 3.4c.6.4 1.4.1 1.6-.6L22.3 5.7c.2-.9-.6-1.6-1.3-1.2Z" fill="currentColor"/><path d="m8 14.4 9.6-6.3-7.4 7.4" fill="none" stroke="var(--paper)" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
          <span class="sup__t">Telegram</span>
          <span class="sup__v">@{TG}</span>
          <span class="sup__go">Написать</span>
        </a>
        <a class="sup__c" href="mailto:{EMAIL}">
          <span class="sup__ic sup__ic--mail" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="3" y="5.5" width="18" height="13" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="m4 7.5 8 6 8-6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
          <span class="sup__t">Почта</span>
          <span class="sup__v sup__v--mail">{EMAIL}</span>
          <span class="sup__go">Написать</span>
        </a>
      </div>

      <div class="sup__tip">
        <p class="sup__tip-t">Чтобы помочь быстрее, напиши в{NB}сообщении:</p>
        <ul>
          <li>какой тариф оплачивала и{NB}когда;</li>
          <li>свой ник в{NB}Telegram;</li>
          <li>что случилось{NB}— можно со{NB}скриншотом.</li>
        </ul>
      </div>
    </section>
  </main>

""" + FOOT + """</body>
</html>
"""


SUP_CSS = r"""
    .sup { max-width: 760px; margin: 0 auto; }
    .sup__lead { margin-top: 16px; max-width: 46ch; font-size: clamp(16px, 1.4vw, 18px); color: var(--ink-2); }
    .sup__list { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; margin-top: clamp(24px, 4vh, 36px); }
    .sup__c { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: center; column-gap: 14px; row-gap: 2px; padding: 24px; border-radius: 30px; background: var(--paper); text-decoration: none; }
    .sup__c:focus-visible { border-radius: 30px; }
    .sup__ic { grid-row: 1 / 3; display: grid; place-items: center; width: 56px; height: 56px; border-radius: 18px; }
    .sup__ic svg { width: 28px; height: 28px; }
    .sup__ic--tg { background: var(--olive-deep); color: var(--lime); }
    .sup__ic--tg svg path:last-child { stroke: var(--olive-deep); }
    .sup__ic--mail { background: var(--lime); color: var(--olive-deep); }
    .sup__t { font-size: 15px; color: var(--ink-3); }
    .sup__v { font-family: var(--display); font-stretch: 62.5%; font-size: 28px; line-height: 1.05; white-space: nowrap; }
    .sup__v--mail { font-size: clamp(22px, 2vw, 25px); }
    .sup__go { grid-column: 1 / -1; display: flex; align-items: center; justify-content: center; height: 54px; margin-top: 20px; padding-bottom: 3px; border-radius: 999px; background: var(--clay); color: var(--milk); font-family: var(--display); font-stretch: 62.5%; font-style: italic; font-size: 24px; line-height: 1; transition: background-color .25s; }
    .sup__c:hover .sup__go { background: var(--clay-deep); }
    .sup__tip { margin-top: 12px; padding: 24px; border-radius: 30px; background: var(--milk); }
    .sup__tip-t { font-weight: 500; }
    .sup__tip li { position: relative; margin-top: 6px; padding-left: 18px; font-size: 15px; color: var(--ink-2); }
    .sup__tip li::before { content: ""; position: absolute; left: 2px; top: 9px; width: 6px; height: 6px; border-radius: 50%; background: var(--olive); }
    @media (max-width: 640px) { .sup__list { grid-template-columns: 1fr; } .sup__c, .sup__tip { padding: 18px; border-radius: 26px; } }"""

def cookies_page() -> str:
    """Согласие на cookie. Состав и сроки — справка Метрики: yandex.com/support/metrica/ru/general/cookie-usage.
    Меняется состав или текст согласия → поправить здесь, поднять VER в assets/js/consent.js (спросим всех заново) и дату внизу."""
    head = HEAD.format(title="Согласие на использование файлов cookie · Что поесть", desc="Какие файлы cookie использует сайт vaskristi.ru, зачем они нужны и как от них отказаться.",
                       robots="noindex, follow", path="/cookies", css=CSS + SUP_CSS + DOC_CSS, back_href="/", back="На главную")

    def rows(items):
        return "\n".join(f"          <div><dt>{n}</dt><dd>{html.escape(d)}<span>{t}</span></dd></div>" for n, d, t in items)

    own = rows([
        ("cookie-consent", "Помнит, что ты выбрала в окне cookie.", "12 месяцев"),
        ("krv-seen", "Помнит, что ты уже видела заставку на главной.", "до закрытия вкладки"),
        ("krv-y", "Возвращает на то же место страницы после «Назад» или обновления.", "до закрытия вкладки"),
    ])
    ym = rows([
        ("_ym_uid, _ym_fa", "Отличают одного посетителя от другого.", "1 год"),
        ("_ym_d", "Хранит дату первого визита.", "1 год"),
        ("_ym_isad", "Показывает, включён ли блокировщик рекламы.", "20 часов"),
        ("_ym_visorc_*", "Нужна для работы Вебвизора.", "30 минут"),
        ("_ym_metrika_enabled", "Проверяет, правильно ли установлены остальные cookie Метрики.", "60 минут"),
        ("_ym_hostIndex", "Ограничивает количество запросов.", "1 сутки"),
        ("yandexuid, yuidss, i, ymex", "Ставятся на домене Яндекса: различают посетителей, хранят служебные данные Метрики.", "1 год"),
        ("yabs-sid", "Ставится на домене Яндекса: номер визита.", "до закрытия браузера"),
        ("gdpr, is_gdpr, is_gdpr_b", "Отмечают посетителей из стран, где действует GDPR.", "до 2 лет"),
    ])
    return head + f"""
  <main class="wrap">
    <article class="sup doc">
      <h1 class="name">Согласие на использование <em>файлов{NB}cookie</em></h1>
      <p class="sup__lead">Какие cookie использует сайт vaskristi.ru, зачем они нужны и как от них отказаться.</p>

      <section class="doc__b">
        <h2>Что такое cookie</h2>
        <p>Это небольшие записи, которые сайт оставляет в твоём браузере. Сюда же относим записи в памяти браузера (localStorage и sessionStorage): они работают похоже.</p>
      </section>

      <section class="doc__b">
        <h2>Обязательные</h2>
        <p>Нужны для работы сайта и включены всегда. Остаются в твоём браузере и никуда не передаются.</p>
        <dl>
{own}
        </dl>
      </section>

      <section class="doc__b">
        <h2>Аналитические</h2>
        <p>Их ставит Яндекс Метрика с Вебвизором, и только если ты нажала «Принять все» или включила «Аналитические cookie» в настройках. До этого сайт к Метрике не обращается.</p>
        <p>Метрика показывает, какие страницы открывают, куда нажимают и где уходят. Так видно, что на сайте неудобно. Почта и ник, которые ты вводишь на странице оплаты, закрыты от записи. Данные карты вводятся на странице банка, сайт их не видит.</p>
        <dl>
{ym}
        </dl>
      </section>

      <section class="doc__b doc__b--dark">
        <h2>Текст согласия</h2>
        <p>Нажимая «Принять все» или включая «Аналитические cookie» в настройках, я свободно, своей волей и в своём интересе даю ИП Серая Кристина Александровна (ИНН 272391244662, ОГРНИП 324237500082711, почта <span class="nb">{EMAIL}</span>) согласие на обработку моих данных с помощью Яндекс Метрики.</p>
        <ul>
          <li><b>Какие данные:</b> файлы cookie и записи в памяти браузера, IP-адрес, сведения о браузере, устройстве и операционной системе, адреса открытых страниц и источник перехода, дата и время визита, действия на страницах: клики, прокрутка, движения мыши и касания.</li>
          <li><b>Зачем:</b> чтобы анализировать посещаемость и улучшать сайт.</li>
          <li><b>Что с ними делают:</b> сбор, запись, систематизация, накопление, хранение, уточнение, извлечение, использование, передача ООО «ЯНДЕКС» (119021, Москва, ул. Льва Толстого, д. 16), которое обрабатывает их по поручению ИП, обезличивание, блокирование, удаление и уничтожение, в том числе автоматически.</li>
          <li><b>Сколько действует:</b> 12 месяцев с момента выбора или до отзыва. Потом сайт спросит снова.</li>
        </ul>
      </section>

      <section class="doc__b">
        <h2>Как отказаться или передумать</h2>
        <p>Открой настройки кнопкой ниже: она есть и в подвале каждой страницы. Выключи аналитические cookie и сохрани. Метрика на сайте перестанет работать, а её cookie на vaskristi.ru сотрутся. Cookie на домене Яндекса стираются в настройках браузера.</p>
        <p>Можно и написать на <a class="nb" href="mailto:{EMAIL}">{EMAIL}</a>. Отказ ни на что не влияет: сайт и оплата работают так же.</p>
        <p>Чтобы запретить Метрику сразу на всех сайтах, поставь в браузер расширение Яндекса <a href="https://yandex.ru/support/metrica/ru/general/opt-out" target="_blank" rel="noopener">«Блокировщик Яндекс Метрики»</a>.</p>
        <p class="res__go"><button class="pay" type="button" data-cookie-settings><span>Настройки cookie</span></button></p>
      </section>

      <p class="doc__date">Действует с 23 декабря 2026 года. Подробнее об обработке данных{NB}— в{NB}<a href="{POLICY}" target="_blank" rel="noopener">политике</a>.</p>
    </article>
  </main>

""" + FOOT + """</body>
</html>
"""


DOC_CSS = r"""
    .doc .sup__lead { margin-bottom: clamp(24px, 4vh, 36px); }
    .doc__b { margin-top: 12px; padding: clamp(20px, 3vw, 30px); border-radius: 30px; background: var(--paper); }
    .doc__b h2 { font-family: var(--display); font-stretch: 62.5%; font-weight: 400; font-size: 34px; line-height: 1; letter-spacing: -.01em; }
    .doc__b p { max-width: 62ch; margin-top: 12px; color: var(--ink-2); }
    .doc__b dl { display: grid; gap: 6px; margin: 18px 0 0; }
    .doc__b dl div { display: grid; grid-template-columns: minmax(0, 13em) minmax(0, 1fr); gap: 4px 16px; padding: 12px 16px; border-radius: 18px; background: var(--milk); font-size: 15px; line-height: 1.45; }
    .doc__b dt { font-weight: 500; overflow-wrap: anywhere; }
    .doc__b dd { margin: 0; color: var(--ink-2); }
    .doc__b dd span { display: block; font-size: 14px; color: var(--ink-3); }
    .doc__b--dark { background: var(--olive-deep); color: var(--milk); }
    .doc__b--dark p, .doc__b--dark li { color: rgba(247, 245, 236, .86); }
    .doc__b ul { display: grid; gap: 10px; margin-top: 14px; }
    .doc__b b { font-weight: 600; color: var(--lime); }
    .doc .nb { white-space: nowrap; }
    .doc__date { margin: 18px 8px 0; font-size: 14px; color: var(--ink-3); }
    .doc .res__go { max-width: 320px; margin-top: 20px; }
    @media (max-width: 640px) { .doc__b { padding: 20px 16px; border-radius: 26px; } .doc__b dl div { grid-template-columns: minmax(0, 1fr); padding: 12px 14px; } }"""

BUY_CSS = r"""
    .banner { margin-top: 20px; padding: 14px 20px; border-radius: 20px; font-size: 15px; }
    .banner--test { background: var(--lime); color: var(--olive-deep); }
    .banner--err { background: #F1D3C6; color: #5E2F1E; }

    /* слева — выбор и контакты, справа — итог: тариф, цена, что входит, кнопка */
    .buy { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 400px); align-items: start; gap: 12px; margin-top: clamp(22px, 4vh, 40px); }
    .buy__main { display: grid; gap: 12px; min-width: 0; }
    .box { min-width: 0; margin: 0; padding: clamp(20px, 2.6vw, 32px); border: 0; border-radius: 34px; background: var(--paper); }
    .box__t { float: left; width: 100%; padding: 0; font-family: var(--display); font-stretch: 62.5%; font-size: 36px; line-height: 1; }
    .box__t + * { clear: both; }
    .box__sub { max-width: 52ch; padding-top: 12px; font-size: 16px; color: var(--ink-2); }
    .term { margin-top: 24px; }
    .term__t { margin-bottom: 10px; font-size: 16px; font-weight: 500; }
    .term__opts { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
    .opt { position: relative; display: grid; grid-template-columns: minmax(0, 1fr) 26px; align-items: center; gap: 18px 8px; padding: 18px 18px 20px; border-radius: 24px; background: var(--cream); cursor: pointer; transition: background-color .25s; -webkit-tap-highlight-color: transparent; }
    .opt:hover { background: #E6E0CD; }
    .opt input { position: absolute; opacity: 0; width: 1px; height: 1px; }
    .opt__name { font-size: 16px; font-weight: 500; }
    .opt__mark { display: grid; place-items: center; width: 26px; height: 26px; border-radius: 50%; background: var(--paper); box-shadow: inset 0 0 0 1.5px rgba(29, 27, 20, .2); color: var(--lime); transition: background-color .25s; }
    .opt__mark svg { width: 16px; height: 16px; opacity: 0; }
    .opt__price { grid-column: 1 / -1; display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 10px; }
    .opt__price b { font-family: var(--display); font-stretch: 62.5%; font-weight: 400; font-size: 46px; line-height: .9; white-space: nowrap; }
    s { font-size: 16px; color: var(--ink-3); white-space: nowrap; }
    .opt:has(input:checked) { background: var(--lime); color: var(--olive-deep); }
    .opt:has(input:checked) .opt__mark { background: var(--olive-deep); box-shadow: none; }
    .opt:has(input:checked) .opt__mark svg { opacity: 1; }
    .opt:has(input:checked) s { color: var(--olive-deep); }
    .opt:has(input:focus-visible) { outline: 2px solid var(--clay); outline-offset: 2px; }

    .fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px 8px; padding-top: 20px; }
    .field { display: grid; gap: 8px; min-width: 0; }
    .field__l { font-size: 15px; font-weight: 500; }
    .field input { width: 100%; height: 56px; padding: 0 18px; border: 0; border-radius: 18px; background: var(--cream); color: var(--ink); font: 400 16px/1 var(--sans); }
    .field input::placeholder { color: var(--ink-3); opacity: 1; }
    .field input:focus { outline: 2px solid var(--olive); outline-offset: 0; border-radius: 18px; }
    .field input:user-invalid { background: #F1D3C6; }
    .hint { margin-top: 16px; font-size: 15px; line-height: 1.5; color: var(--ink-2); }

    .total { position: sticky; top: 16px; padding: clamp(24px, 2.6vw, 32px); border-radius: 34px; background: var(--olive-deep); color: var(--milk); }
    .total__pick { font-size: 17px; font-weight: 500; }
    .total__price { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 12px; margin-top: 16px; }
    .total__price b { font-family: var(--display); font-stretch: 62.5%; font-weight: 400; font-size: clamp(60px, 6vw, 80px); line-height: .9; letter-spacing: -.01em; white-space: nowrap; color: var(--lime); }
    .total__price s { font-size: 18px; color: rgba(247, 245, 236, .66); }
    .total__incl { display: grid; gap: 11px; margin: 26px 0 28px; font-size: 16px; line-height: 1.4; }
    .total__incl li { display: grid; grid-template-columns: 20px minmax(0, 1fr); gap: 10px; }
    .total__incl svg { width: 20px; height: 20px; margin-top: 1px; color: var(--lime); }
    .agree { display: grid; grid-template-columns: 22px minmax(0, 1fr); gap: 12px; margin-bottom: 18px; font-size: 14px; line-height: 1.45; cursor: pointer; }
    .agree input { width: 22px; height: 22px; margin: 0; accent-color: var(--lime); }
    .agree a, .note a { text-underline-offset: 3px; text-decoration-color: rgba(247, 245, 236, .45); }
    .total :focus-visible { outline-color: var(--lime); }
    .note { margin-top: 16px; font-size: 14px; line-height: 1.45; text-align: center; color: rgba(247, 245, 236, .72); }
    .nw { white-space: nowrap; }
    .res .sup__tip { margin-top: 28px; }
    .res__go { max-width: 320px; margin-top: 20px; }

    @media (max-width: 900px) {
      .buy { grid-template-columns: minmax(0, 1fr); }
      .total { position: static; }
    }
    @media (max-width: 640px) {
      .wrap { padding-inline: 8px; }
      .name, .banner { margin-inline: 8px; }
      .sup .name, .sup__lead { margin-inline: 8px; }
      .buy { gap: 8px; } .buy__main { gap: 8px; }
      .box { padding: 24px 12px 12px; border-radius: 28px; }
      .box__t, .box__sub, .term__t, .field__l { padding-inline: 8px; }
      .box__t { font-size: 34px; }
      .opt { gap: 16px 6px; padding: 14px 14px 16px; border-radius: 20px; }
      .opt__price { flex-direction: column; align-items: flex-start; }
      .opt__price b { font-size: 38px; }
      s { font-size: 15px; }
      .fields { grid-template-columns: minmax(0, 1fr); }
      .hint { padding: 0 8px 12px; }
      .total { padding: 26px 20px 22px; border-radius: 28px; }
    }"""

JS = r"""    (function () {
      var f = document.querySelector('[data-buy]'); if (!f) return;
      var q = function (s) { return f.querySelector(s); };
      function upd(byUser) {
        var r = f.querySelector('input[name=tariff]:checked'); if (!r) return;
        q('[data-pick]').textContent = r.dataset.label;
        q('[data-total]').textContent = r.dataset.price;
        var s = q('[data-total-old]'); s.hidden = !r.dataset.old; s.textContent = r.dataset.old;
        f.querySelectorAll('[data-chat-only]').forEach(function (li) { li.hidden = !('chat' in r.dataset); });
        var a = q('[data-pay]'); if (a) a.href = r.dataset.href;
        if (byUser && f.dataset.mode !== 'test' && history.replaceState) history.replaceState(null, '', r.dataset.path + location.search);
      }
      f.addEventListener('change', function (e) { if (e.target.name === 'tariff') upd(true); });
      if (f.dataset.mode !== 'link') f.addEventListener('submit', function () { var b = q('button.pay'); setTimeout(function () { b.disabled = true; b.querySelector('span').textContent = 'Переходим к оплате…'; }, 0); });
      var err = new URLSearchParams(location.search).get('err'), box = document.querySelector('[data-err]');
      var msg = { form: 'Проверь почту и ник в Telegram — похоже, в них ошибка.', pay: 'Не получилось открыть оплату. Попробуй ещё раз через минуту или напиши в поддержку.', limit: 'Слишком много попыток подряд. Подожди пару минут и попробуй снова.' };
      if (err && msg[err] && box) { box.textContent = msg[err]; box.hidden = false; }
      window.addEventListener('pageshow', function () { upd(false); var b = q('button.pay'); if (b) { b.disabled = false; b.querySelector('span').textContent = 'Оплатить'; } });
    })();"""


def main():
    out = ROOT / "buy"
    out.mkdir(exist_ok=True)
    pages = {out / "index.html": checkout(DEFAULT_N, PUBLIC_MODE), out / "test.html": checkout(DEFAULT_N, "test"),
             out / "thanks.html": result_page("thanks"), out / "fail.html": result_page("fail"), ROOT / "support.html": support_page(), ROOT / "cookies.html": cookies_page()}
    for t in TARIFFS:
        pages[out / f"{t['n']}tarif.html"] = checkout(t["n"], PUBLIC_MODE)
    for p, text in pages.items():
        p.write_text(text, encoding="utf-8", newline="\n")
        subprocess.run([sys.executable, str(ROOT / "tools" / "typograph.py"), str(p)], check=True, capture_output=True)
        print(p.relative_to(ROOT))


if __name__ == "__main__":
    main()
