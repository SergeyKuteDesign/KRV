"""Отдельные страницы сайта: тарифы vaskristi.ru/buy/1tarif … 4tarif и поддержка /support.

Цены, названия и ссылки на оплату — только здесь (в TARIFFS). Запуск после правки:
    python tools/build_buy.py
Пишет buy/1tarif.html … buy/4tarif.html и support.html, прогоняет их через tools/typograph.py.
nginx отдаёт /buy/Ntarif → buy/Ntarif.html (tools/nginx-buy.conf).

Те же цены и ссылки на оплату стоят в index.html (data-атрибуты карточек [data-tariff]
и JSON-LD) — при смене цены поправить и там.
"""
import html
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BOT = "https://t.me/VasKristiSub_Bot?start="

# n — номер в адресе /buy/Ntarif
TARIFFS = [
    {"n": 1, "term": "3 месяца", "term_for": "на 3 месяца", "months": 3, "chat": False, "price": 990, "old": None, "start": "sp_xORmHB0ps6tOCYzK"},
    {"n": 2, "term": "3 месяца", "term_for": "на 3 месяца", "months": 3, "chat": True, "price": 1190, "old": None, "start": "sp_saxlV2XhHkm5o5Ot"},
    {"n": 3, "term": "Год", "term_for": "на год", "months": 12, "chat": False, "price": 1990, "old": 2490, "start": "sp_0KZntD1ihu4YSkx8"},
    {"n": 4, "term": "Год", "term_for": "на год", "months": 12, "chat": True, "price": 2490, "old": 2990, "start": "sp_NYasJd9levx5D3ee"},
]
# порядок в переключателе «другие тарифы»: сначала годовые
ORDER = [3, 4, 1, 2]

INCLUDED = [
    "Приложение «Что поесть»",
    "Закрытый Telegram-канал",
    "Все рационы и рецепты",
    "Трекер питания",
    "Список покупок",
    "Пошаговое приготовление",
    "Новые рационы — в подписке",
]
CHAT = "Закрытый чат, где я отвечаю на вопросы"

NB = " "


def rub(n: int) -> str:
    s = f"{n:,}".replace(",", NB)
    return f"{s}{NB}₽"


def variant(t) -> str:
    return "с чатом" if t["chat"] else "без чата"


def page(t) -> str:
    title = f"{t['term']} · {variant(t)} — {rub(t['price'])}"
    per = round(t["price"] / t["months"])
    what = ("Приложение, закрытый Telegram-канал и закрытый чат" if t["chat"] else "Приложение и закрытый Telegram-канал") + f" {t['term_for']}."
    old = f' <s aria-label="прежняя цена {rub(t["old"])}">{rub(t["old"])}</s>' if t["old"] else ""
    items = "\n".join(f"          <li>{html.escape(x)}</li>" for x in INCLUDED)
    if t["chat"]:
        items += f"\n          <li>{CHAT}</li>"
    else:
        items += f'\n          <li class="no">{CHAT} <span class="sr">— не входит</span></li>'
    by_n = {x["n"]: x for x in TARIFFS}
    others = "\n".join(
        (f'        <a class="sw__i" href="/buy/{x["n"]}tarif"{" aria-current=\"page\"" if x["n"] == t["n"] else ""}>'
         f'<span>{x["term"]} · {variant(x)}</span><b>{rub(x["price"])}</b></a>')
        for x in (by_n[i] for i in ORDER)
    )
    pay = BOT + t["start"]
    return f"""<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <title>{html.escape(title)} · Что поесть</title>
  <meta name="description" content="Тариф «{t['term']}, {variant(t)}»: {html.escape(what)} Стоимость {rub(t['price'])}.">
  <meta name="robots" content="noindex, follow">
  <link rel="canonical" href="https://vaskristi.ru/buy/{t['n']}tarif">
  <meta name="theme-color" content="#F7F5EC">
  <link rel="icon" href="/assets/img/favicon.ico" sizes="any">
  <link rel="icon" href="/assets/img/favicon-32.png" sizes="32x32" type="image/png">
  <link rel="apple-touch-icon" href="/assets/img/apple-touch-icon.png">
  <link rel="preload" as="font" href="/assets/fonts/noto-cyrillic.woff2" type="font/woff2" crossorigin>
  <link rel="preload" as="font" href="/assets/fonts/geist-cyrillic.woff2" type="font/woff2" crossorigin>
  <style>
{CSS}
  </style>
</head>
<body>
  <header class="top">
    <a class="logo" href="/" aria-label="Что поесть — на главную">
      <img src="/assets/img/mascot-96.webp" width="96" height="96" alt="">
      <span aria-hidden="true">Что{NB}поесть</span>
    </a>
    <a class="back" href="/#pricing">Все тарифы</a>
  </header>

  <main class="wrap">
    <article class="card">
      <p class="kicker">Тариф</p>
      <h1 class="name">{t['term']} · {variant(t)}</h1>
      <p class="what">{html.escape(what)}</p>
      <p class="price"><b>{rub(t['price'])}</b>{old}</p>
      <p class="per">{t['term_for'].replace('на ', 'за ', 1)} · ≈{NB}{rub(per)} в{NB}месяц</p>

      <section class="incl" aria-labelledby="incl-title">
        <h2 class="incl__t" id="incl-title">Что входит</h2>
        <ul>
{items}
        </ul>
      </section>

      <div class="checkout">
        <p class="sum"><span class="sum__pick">{t['term']} · {variant(t)}</span><span class="sum__total">к{NB}оплате <b>{rub(t['price'])}</b>{old}</span></p>
        <a class="pay" href="{pay}" aria-label="Оплатить {rub(t['price'])}: {t['term']}, {variant(t)}"><span>оплатить</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></a>
      </div>
      <p class="note">Вопросы по{NB}оплате и{NB}доступу{NB}— <a href="/support">в{NB}поддержку</a>.</p>
    </article>

    <nav class="sw" aria-label="Другие тарифы">
      <p class="sw__t">Другие тарифы</p>
      <div class="sw__list">
{others}
      </div>
    </nav>
  </main>

{FOOT}</body>
</html>
"""


CSS = r"""    @font-face { font-family: "Lobster"; font-display: swap; src: url("/assets/fonts/lobster-logo.woff2") format("woff2"); unicode-range: U+0020, U+0415, U+041E, U+041F, U+0421, U+0422, U+0427, U+042C, U+0435, U+043E, U+043F, U+0441, U+0442, U+044C; }
    @font-face { font-family: "Noto Serif Display"; font-stretch: 62.5%; font-display: swap; src: url("/assets/fonts/noto-rub.woff2") format("woff2"); unicode-range: U+20BD; }
    @font-face { font-family: "Noto Serif Display"; font-stretch: 62.5%; font-display: swap; src: url("/assets/fonts/noto-latin.woff2") format("woff2"); unicode-range: U+0000-00FF, U+2000-206F; }
    @font-face { font-family: "Noto Serif Display"; font-stretch: 62.5%; font-display: swap; src: url("/assets/fonts/noto-cyrillic.woff2") format("woff2"); unicode-range: U+0400-045F; }
    @font-face { font-family: "Noto Serif Display"; font-style: italic; font-stretch: 62.5%; font-display: swap; src: url("/assets/fonts/noto-italic-latin.woff2") format("woff2"); unicode-range: U+0000-00FF, U+2000-206F; }
    @font-face { font-family: "Noto Serif Display"; font-style: italic; font-stretch: 62.5%; font-display: swap; src: url("/assets/fonts/noto-italic-cyrillic.woff2") format("woff2"); unicode-range: U+0400-045F; }
    @font-face { font-family: "Geist"; font-weight: 400 600; font-display: swap; src: url("/assets/fonts/geist-rub.woff2") format("woff2"); unicode-range: U+20BD; }
    @font-face { font-family: "Geist"; font-weight: 400 600; font-display: swap; src: url("/assets/fonts/geist-latin.woff2") format("woff2"); unicode-range: U+0000-00FF, U+2000-206F; }
    @font-face { font-family: "Geist"; font-weight: 400 600; font-display: swap; src: url("/assets/fonts/geist-cyrillic.woff2") format("woff2"); unicode-range: U+0400-045F; }
    :root { --milk: #F7F5EC; --paper: #FFFDF6; --cream: #EEE9DA; --ink: #1D1B14; --ink-2: #4B483B; --ink-3: #6B6754; --olive: #5E6A3A; --olive-deep: #2E3520; --lime: #DCE7A9; --clay: #96583F; --clay-deep: #7A4632; --line: rgba(29, 27, 20, .13);
      --display: "Noto Serif Display", "Times New Roman", Georgia, serif; --sans: "Geist", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; --g: clamp(16px, 4vw, 40px); }
    *, *::before, *::after { box-sizing: border-box; }
    html { -webkit-text-size-adjust: 100%; }
    body { margin: 0; min-height: 100svh; display: flex; flex-direction: column; background: var(--milk); color: var(--ink); font: 400 16px/1.5 var(--sans); -webkit-font-smoothing: antialiased; }
    h1, h2, p, ul { margin: 0; padding: 0; }
    ul { list-style: none; }
    a { color: inherit; }
    a:focus-visible { outline: 2px solid var(--clay); outline-offset: 3px; border-radius: 6px; }
    .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }

    .top { display: flex; align-items: center; justify-content: space-between; gap: 16px; width: min(100%, 1120px); margin: 0 auto; padding: 18px var(--g); }
    .logo { display: inline-flex; align-items: center; gap: 8px; text-decoration: none; }
    .logo img { width: 44px; height: 44px; }
    .logo span { font-family: "Lobster", Georgia, serif; font-size: 26px; line-height: 1; color: var(--olive-deep); }
    .back { font-size: 14.5px; font-weight: 500; color: var(--olive); text-decoration: underline; text-underline-offset: 4px; }

    .wrap { flex: 1; display: flex; flex-direction: column; align-items: center; gap: 22px; width: 100%; padding: clamp(8px, 3vh, 36px) var(--g) 40px; }
    .card { width: min(100%, 560px); padding: clamp(26px, 4vh, 40px) clamp(22px, 4vw, 40px); background: var(--paper); border-radius: 12px; outline: 2px solid var(--olive); outline-offset: -10px; box-shadow: 0 30px 70px -40px rgba(29, 27, 20, .55); }
    .kicker { font-size: 12.5px; font-weight: 600; letter-spacing: .16em; text-transform: uppercase; color: var(--ink-3); }
    .name { margin-top: 6px; font-family: var(--display); font-stretch: 62.5%; font-weight: 400; font-size: clamp(42px, 9vw, 60px); line-height: .95; color: var(--ink); }
    .what { margin-top: 10px; font-size: 15.5px; color: var(--ink-2); }
    .price { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 12px; margin-top: 18px; }
    .price b { font-family: var(--display); font-stretch: 62.5%; font-weight: 400; font-size: clamp(60px, 14vw, 90px); line-height: .9; color: var(--olive-deep); white-space: nowrap; }
    s { font-size: 17px; color: var(--ink-3); text-decoration-thickness: 1.5px; white-space: nowrap; }
    .per { margin-top: 8px; font-size: 14.5px; color: var(--ink-2); }

    .incl { margin-top: 22px; padding-top: 18px; border-top: 1px solid var(--line); }
    .incl__t { font-size: 12.5px; font-weight: 600; letter-spacing: .16em; text-transform: uppercase; color: var(--ink-3); margin-bottom: 8px; }
    .incl li { position: relative; padding: 5px 0 5px 28px; font-size: 15.5px; line-height: 1.35; color: var(--ink-2); }
    .incl li::before { content: ""; position: absolute; left: 3px; top: 10px; width: 12px; height: 6px; border-left: 1.5px solid var(--olive); border-bottom: 1.5px solid var(--olive); transform: rotate(-45deg); }
    .incl li.no { color: var(--ink-3); }
    .incl li.no::before, .incl li.no::after { content: ""; position: absolute; left: 3px; top: 13px; width: 13px; height: 1.5px; border: 0; background: var(--clay); transform: rotate(45deg); }
    .incl li.no::after { transform: rotate(-45deg); }

    .checkout { display: flex; align-items: center; justify-content: space-between; gap: 14px; margin-top: 24px; padding: 10px 10px 10px 22px; border-radius: 999px; background: var(--milk); box-shadow: inset 0 0 0 1px var(--line); }
    .sum { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
    .sum__pick { font-size: 12px; font-weight: 600; letter-spacing: .12em; text-transform: uppercase; color: var(--ink-3); }
    .sum__total { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 8px; font-size: 14px; color: var(--ink-2); }
    .sum__total b { font-family: var(--display); font-stretch: 62.5%; font-weight: 400; font-size: 32px; line-height: .95; color: var(--olive-deep); white-space: nowrap; }
    .sum__total s { font-size: 14px; }
    .pay { flex: none; display: inline-flex; align-items: center; gap: 14px; height: 56px; padding: 0 9px 0 26px; border-radius: 999px; background: var(--clay); color: var(--milk); text-decoration: none; font-family: var(--display); font-stretch: 62.5%; font-style: italic; font-size: 24px; line-height: 1; transition: background-color .35s; }
    .pay span { padding-bottom: 3px; }
    .pay svg { width: 38px; height: 38px; padding: 10px; border-radius: 50%; background: rgba(255, 255, 255, .18); transition: transform .5s cubic-bezier(.22, 1, .36, 1); }
    .pay:hover { background: var(--clay-deep); }
    .pay:hover svg { transform: rotate(-45deg); }
    .note { margin-top: 14px; font-size: 13px; line-height: 1.45; color: var(--ink-3); text-align: center; }

    .sw { width: min(100%, 560px); }
    .sw__t { margin-bottom: 8px; font-size: 12.5px; font-weight: 600; letter-spacing: .16em; text-transform: uppercase; color: var(--ink-3); text-align: center; }
    .sw__list { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
    .sw__i { display: flex; flex-direction: column; gap: 2px; padding: 12px 16px; border-radius: 16px; background: var(--cream); text-decoration: none; transition: background-color .3s, box-shadow .3s; }
    .sw__i span { font-size: 13.5px; color: var(--ink-2); }
    .sw__i b { font-family: var(--display); font-stretch: 62.5%; font-weight: 400; font-size: 26px; line-height: 1; color: var(--olive-deep); }
    .sw__i:hover { background: #E6E0CD; }
    .sw__i[aria-current="page"] { background: var(--paper); box-shadow: inset 0 0 0 2px var(--olive); }

    .foot { width: min(100%, 1120px); margin: 0 auto; padding: 20px var(--g) calc(24px + env(safe-area-inset-bottom)); border-top: 1px solid var(--line); font-size: 12.5px; color: var(--ink-3); }
    .foot nav { display: flex; flex-wrap: wrap; gap: 6px 18px; margin-bottom: 8px; }
    .foot a { text-decoration: underline; text-underline-offset: 3px; }

    @media (max-width: 480px) {
      .checkout { flex-direction: column; align-items: stretch; gap: 12px; padding: 14px; border-radius: 24px; }
      .sum { flex-direction: row; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 4px 12px; padding: 0 4px; }
      .sum__pick { font-size: 11.5px; letter-spacing: .1em; }
      .sum__total b { font-size: 30px; }
      .pay { justify-content: space-between; }
    }
    @media (prefers-reduced-motion: reduce) { *, *::before, *::after { transition-duration: .01ms !important; } }"""

FOOT = """  <footer class="foot">
    <nav>
      <a href="/support">Поддержка</a>
      <a href="https://telegra.ph/Publichnaya-oferta-na-zaklyuchenie-abonentskogo-dogovora-na-okazanie-uslug-po-dostupu-k-informacionnym-materialam-v-Telegram-kan-08-24-3" target="_blank" rel="noopener">Публичная оферта</a>
      <a href="https://telegra.ph/Politika-obrabotki-personalnyh-dannyh-politika-konfidencialnosti-10-29" target="_blank" rel="noopener">Политика обработки данных</a>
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
  <style>
{css}
  </style>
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
      <p class="kicker">Поддержка</p>
      <h1 class="name">Есть вопрос? <em>Напиши нам</em></h1>
      <p class="sup__lead">Оплата, доступ к{NB}закрытому каналу, приложение или{NB}рационы{NB}— поможем разобраться.</p>

      <div class="sup__list">
        <a class="sup__c" href="https://t.me/{TG}" target="_blank" rel="noopener">
          <span class="sup__ic sup__ic--tg" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M21 4.5 2.9 11.4c-.9.4-.9 1.6.1 1.9l4.4 1.4 1.7 5.3c.2.7 1.1.9 1.6.4l2.5-2.4 4.6 3.4c.6.4 1.4.1 1.6-.6L22.3 5.7c.2-.9-.6-1.6-1.3-1.2Z" fill="currentColor"/><path d="m8 14.4 9.6-6.3-7.4 7.4" fill="none" stroke="var(--paper)" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
          <span class="sup__t">Telegram</span>
          <span class="sup__v">@{TG}</span>
          <span class="sup__go">написать<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
        </a>
        <a class="sup__c" href="mailto:{EMAIL}">
          <span class="sup__ic sup__ic--mail" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="3" y="5.5" width="18" height="13" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="m4 7.5 8 6 8-6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
          <span class="sup__t">Почта</span>
          <span class="sup__v sup__v--mail">{EMAIL}</span>
          <span class="sup__go">написать<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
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
    .sup { width: min(100%, 720px); }
    .sup .name { font-size: clamp(44px, 9vw, 76px); }
    .sup .name em { font-style: italic; color: var(--olive); }
    .sup__lead { margin-top: 14px; max-width: 46ch; font-size: clamp(16px, 1.4vw, 18px); color: var(--ink-2); }
    .sup__list { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; margin-top: clamp(24px, 4vh, 36px); }
    .sup__c { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: center; column-gap: 16px; row-gap: 2px; padding: 22px; border-radius: 24px; background: var(--paper); text-decoration: none; box-shadow: 0 0 0 1px rgba(29, 27, 20, .06), 0 24px 44px -30px rgba(29, 27, 20, .5); transition: transform .45s cubic-bezier(.22, 1, .36, 1), box-shadow .45s; }
    .sup__c:hover { transform: translateY(-3px); box-shadow: 0 0 0 1px rgba(29, 27, 20, .08), 0 30px 54px -30px rgba(29, 27, 20, .6); }
    .sup__ic { grid-row: 1 / 3; display: grid; place-items: center; width: 56px; height: 56px; border-radius: 18px; }
    .sup__ic svg { width: 28px; height: 28px; }
    .sup__ic--tg { background: var(--olive-deep); color: var(--lime); }
    .sup__ic--tg svg path:last-child { stroke: var(--olive-deep); }
    .sup__ic--mail { background: var(--lime); color: var(--olive-deep); }
    .sup__t { font-size: 12.5px; font-weight: 600; letter-spacing: .16em; text-transform: uppercase; color: var(--ink-3); }
    .sup__v { font-family: var(--display); font-stretch: 62.5%; font-size: clamp(26px, 2.6vw, 32px); line-height: 1.05; color: var(--ink); overflow-wrap: anywhere; }
    .sup__v--mail { font-size: clamp(22px, 1.9vw, 26px); }
    .sup__go { grid-column: 1 / -1; display: inline-flex; align-items: center; justify-content: space-between; margin-top: 18px; padding: 0 6px 0 18px; height: 46px; border-radius: 999px; background: var(--clay); color: var(--milk); font-family: var(--display); font-stretch: 62.5%; font-style: italic; font-size: 21px; transition: background-color .35s; }
    .sup__go svg { width: 34px; height: 34px; padding: 9px; border-radius: 50%; background: rgba(255, 255, 255, .18); transition: transform .5s cubic-bezier(.22, 1, .36, 1); }
    .sup__c:hover .sup__go { background: var(--clay-deep); }
    .sup__c:hover .sup__go svg { transform: rotate(-45deg); }
    .sup__tip { margin-top: 22px; padding: 18px 22px; border-radius: 20px; background: var(--cream); }
    .sup__tip-t { font-weight: 500; color: var(--ink); }
    .sup__tip li { position: relative; margin-top: 6px; padding-left: 18px; font-size: 15px; color: var(--ink-2); }
    .sup__tip li::before { content: ""; position: absolute; left: 2px; top: 10px; width: 6px; height: 6px; border-radius: 50%; background: var(--olive); }
    @media (max-width: 640px) { .sup__list { grid-template-columns: 1fr; } }"""


def main():
    out = ROOT / "buy"
    out.mkdir(exist_ok=True)
    for t in TARIFFS:
        p = out / f"{t['n']}tarif.html"
        p.write_text(page(t), encoding="utf-8", newline="\n")
        subprocess.run([sys.executable, str(ROOT / "tools" / "typograph.py"), str(p)], check=True, capture_output=True)
        print(p.relative_to(ROOT))
    p = ROOT / "support.html"
    p.write_text(support_page(), encoding="utf-8", newline="\n")
    subprocess.run([sys.executable, str(ROOT / "tools" / "typograph.py"), str(p)], check=True, capture_output=True)
    print(p.relative_to(ROOT))


if __name__ == "__main__":
    main()
