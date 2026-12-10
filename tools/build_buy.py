"""Отдельные страницы сайта: оформление доступа /buy/ (все тарифы), /buy/1tarif … 4tarif
(та же страница с выбранным тарифом), /buy/thanks, /buy/fail и поддержка /support.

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
OFERTA = "https://telegra.ph/Publichnaya-oferta-na-zaklyuchenie-abonentskogo-dogovora-na-okazanie-uslug-po-dostupu-k-informacionnym-materialam-v-Telegram-kan-08-24-3"
POLICY = "https://telegra.ph/Politika-obrabotki-personalnyh-dannyh-politika-konfidencialnosti-10-29"

NB = "\u00a0"
ARROW = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>'


def rub(n: int) -> str:
    s = f"{n:,}".replace(",", NB)
    return f"{s}{NB}₽"


def variant(t) -> str:
    return "с чатом" if t["chat"] else "без чата"


def label(t) -> str:
    return f"{t['term']} · {variant(t)}"


def old_html(t) -> str:
    return f' <s aria-label="прежняя цена {rub(t["old"])}">{rub(t["old"])}</s>' if t["old"] else ""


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
            per = round(x["price"] / x["months"])
            what = "приложение + канал + закрытый чат" if x["chat"] else "приложение + закрытый канал"
            cards.append(f"""          <label class="opt">
            <input type="radio" name="tariff" value="{n}" {"checked " if n == sel else ""}data-label="{label(x)}" data-price="{rub(x['price'])}" data-old="{rub(x['old']) if x['old'] else ''}" {f'data-href="{x["toolsy"]}" ' if not form else ''}data-path="/buy/{n}tarif">
            <span class="opt__dot" aria-hidden="true"></span>
            <span class="opt__name">{variant(x).capitalize()}</span>
            <span class="opt__what">{what}</span>
            <span class="opt__price"><b>{rub(x['price'])}</b>{old_html(x)}</span>
            <span class="opt__per">{x['term_for'].replace('на ', 'за ', 1)} · ≈{NB}{rub(per)} в{NB}месяц</span>
          </label>""")
        rows.append(f"""        <div class="term">
          <p class="term__t">{title}{' <span class="tag">выгоднее</span>' if title == 'Год' else ''}</p>
          <div class="term__opts">
{chr(10).join(cards)}
          </div>
        </div>""")
    cmp_rows = "\n".join(f'            <tr><th scope="row">{html.escape(x)}</th><td><i class="y" aria-label="есть"></i></td><td><i class="y" aria-label="есть"></i></td></tr>' for x in INCLUDED)
    cmp_rows += f'\n            <tr><th scope="row">{CHAT}</th><td><i class="n" aria-label="нет"></i></td><td><i class="y" aria-label="есть"></i></td></tr>'

    if form:
        contacts = f"""
      <fieldset class="box">
        <legend class="box__t"><span>2</span> Куда прислать доступ</legend>
        <div class="fields">
          <label class="field"><span class="field__l">Почта</span>
            <input type="email" name="email" required maxlength="64" autocomplete="email" inputmode="email" placeholder="you@mail.ru"></label>
          <label class="field"><span class="field__l">Ник в{NB}Telegram</span>
            <span class="field__at"><input type="text" name="tg" required maxlength="33" pattern="@?[A-Za-z0-9_]{{5,32}}" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="@nickname" title="Ник в Telegram: латиница, цифры и _, от 5 символов"></span></label>
        </div>
        <p class="hint">Доступ к{NB}приложению и{NB}закрытому каналу пришлём на{NB}почту и{NB}в{NB}Telegram в{NB}течение 24{NB}часов после оплаты. Чек придёт на{NB}почту.</p>
        <label class="agree"><input type="checkbox" name="consent" value="1" required>
          <span>Принимаю условия <a href="{OFERTA}" target="_blank" rel="noopener">оферты</a> и{NB}даю согласие на{NB}обработку персональных данных по{NB}<a href="{POLICY}" target="_blank" rel="noopener">политике</a></span></label>
      </fieldset>"""
        pay = f'<button class="pay" type="submit"><span>оплатить</span>{ARROW}</button>'
        note = f"Оплата картой на{NB}защищённой странице Т-Банка. Вопросы по{NB}оплате и{NB}доступу{NB}— <a href=\"/support\">в{NB}поддержку</a>."
        open_form = f'<form class="buy" method="post" action="/api/pay/init" data-buy data-mode="{mode}">' + ('\n      <input type="hidden" name="test" value="1">' if mode == "test" else "")
    else:
        contacts = ""
        pay = f'<a class="pay" href="{t["toolsy"]}" data-pay><span>оплатить</span>{ARROW}</a>'
        note = f"Вопросы по{NB}оплате и{NB}доступу{NB}— <a href=\"/support\">в{NB}поддержку</a>."
        open_form = f'<form class="buy" action="#" data-buy data-mode="link">'
    test_banner = '\n    <p class="banner banner--test">Тестовый режим: оплата через тестовый терминал Т-Банка, деньги не списываются.</p>' if mode == "test" else ""
    title = "Оформление доступа · Что поесть" if path == "/buy/" else f"{label(t)} — {rub(t['price'])} · Что поесть"
    robots = "noindex, nofollow" if mode == "test" else "noindex, follow"
    head = HEAD.format(title=html.escape(title), desc="Тарифы «Что поесть»: приложение и закрытый Telegram-канал на год или 3 месяца, с чатом или без. Выбери тариф и оплати на сайте.",
                       robots=robots, path=path, css=CSS + BUY_CSS, back_href="/support", back="Поддержка")
    return head + f"""
  <main class="wrap">
    <header class="intro">
      <p class="kicker">Тарифы</p>
      <h1 class="name">Оформление <em>доступа</em></h1>
      <p class="lead">Приложение и{NB}закрытый Telegram-канал на{NB}весь оплаченный срок. Выбери срок и{NB}нужен{NB}ли тебе чат.</p>
    </header>{test_banner}
    <p class="banner banner--err" data-err hidden></p>

    {open_form}
      <fieldset class="box">
        <legend class="box__t"><span>1</span> Выбери тариф</legend>
{chr(10).join(rows)}
        <details class="cmp">
          <summary>Что входит в{NB}тарифы<i aria-hidden="true"></i></summary>
          <table>
            <thead><tr><td></td><th scope="col">Без{NB}чата</th><th scope="col">С{NB}чатом</th></tr></thead>
            <tbody>
{cmp_rows}
            </tbody>
          </table>
        </details>
      </fieldset>
{contacts}
      <div class="checkout">
        <p class="sum" aria-live="polite"><span class="sum__pick" data-pick>{label(t)}</span><span class="sum__total">к{NB}оплате <b data-total>{rub(t['price'])}</b> <s data-total-old{'' if t['old'] else ' hidden'}>{rub(t['old']) if t['old'] else ''}</s></span></p>
        {pay}
      </div>
      <p class="note">{note}</p>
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
        body = f"""      <p class="kicker">Оплата</p>
      <h1 class="name">Спасибо! <em>Оплата прошла</em></h1>
      <p class="sup__lead">Доступ к{NB}приложению и{NB}закрытому каналу пришлём на{NB}почту и{NB}в{NB}Telegram, которые ты указала, в{NB}течение 24{NB}часов. Чек уже отправлен на{NB}почту.</p>
      <div class="sup__tip">
        <p class="sup__tip-t">Если за{NB}сутки ничего не{NB}пришло</p>
        <ul><li>проверь папку «Спам» в{NB}почте;</li><li>напиши <a href="/support">в{NB}поддержку</a>{NB}— укажи почту и{NB}ник, которые вводила при оплате.</li></ul>
      </div>
      <p class="res__go"><a class="pay" href="/"><span>на{NB}главную</span>{ARROW}</a></p>"""
    else:
        body = f"""      <p class="kicker">Оплата</p>
      <h1 class="name">Оплата <em>не{NB}прошла</em></h1>
      <p class="sup__lead">Деньги не{NB}списаны. Попробуй ещё раз или другой картой. Если не{NB}получается{NB}— напиши <a href="/support">в{NB}поддержку</a>, поможем.</p>
      <p class="res__go"><a class="pay" href="/buy/"><span>попробовать ещё раз</span>{ARROW}</a></p>"""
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

BUY_CSS = r"""
    .intro, .buy, .banner { width: min(100%, 760px); }
    .intro .name { font-size: clamp(44px, 9vw, 76px); }
    .intro .name em, .res .name em { font-style: italic; color: var(--olive); }
    .lead { margin-top: 12px; max-width: 48ch; font-size: clamp(16px, 1.4vw, 18px); color: var(--ink-2); }
    .banner { padding: 12px 18px; border-radius: 16px; font-size: 14.5px; }
    .banner--test { background: var(--lime); color: var(--olive-deep); }
    .banner--err { background: #F6E1D8; color: var(--clay-deep); }
    .buy { display: flex; flex-direction: column; gap: 14px; }
    .box { margin: 0; padding: clamp(18px, 3vw, 28px); border: 0; border-radius: 24px; background: var(--paper); box-shadow: 0 0 0 1px rgba(29, 27, 20, .06), 0 24px 44px -32px rgba(29, 27, 20, .45); min-width: 0; }
    .box__t { float: left; width: 100%; display: flex; align-items: center; gap: 10px; padding: 0; margin-bottom: 14px; font-size: 13px; font-weight: 600; letter-spacing: .14em; text-transform: uppercase; color: var(--ink-2); }
    .box__t span { display: grid; place-items: center; width: 26px; height: 26px; border-radius: 50%; background: var(--olive-deep); color: var(--lime); font-size: 13px; letter-spacing: 0; }
    .box__t + * { clear: both; }
    .term + .term { margin-top: 16px; }
    .term__t { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; font-family: var(--display); font-stretch: 62.5%; font-size: 26px; line-height: 1; color: var(--ink); }
    .tag { padding: 4px 8px; border-radius: 99px; background: var(--lime); color: var(--olive-deep); font-family: var(--sans); font-size: 10.5px; font-weight: 600; letter-spacing: .08em; text-transform: uppercase; }
    .term__opts { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
    .opt { position: relative; display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: center; column-gap: 10px; padding: 16px 16px 14px; border-radius: 18px; background: var(--milk); box-shadow: inset 0 0 0 1px var(--line); cursor: pointer; transition: box-shadow .3s, background-color .3s; }
    .opt:hover { box-shadow: inset 0 0 0 1px rgba(29, 27, 20, .3); }
    .opt input { position: absolute; opacity: 0; width: 1px; height: 1px; }
    .opt:has(input:checked) { background: var(--paper); box-shadow: inset 0 0 0 2px var(--olive); }
    .opt:has(input:focus-visible) { outline: 2px solid var(--clay); outline-offset: 2px; }
    .opt__dot { width: 20px; height: 20px; border-radius: 50%; box-shadow: inset 0 0 0 1.5px rgba(29, 27, 20, .35); transition: box-shadow .3s; }
    .opt:has(input:checked) .opt__dot { box-shadow: inset 0 0 0 6px var(--olive); }
    .opt__name { font-size: 12.5px; font-weight: 600; letter-spacing: .14em; text-transform: uppercase; color: var(--ink-2); }
    .opt__what { grid-column: 2; margin-top: 2px; font-size: 13.5px; line-height: 1.3; color: var(--ink-3); }
    .opt__price { grid-column: 1 / -1; display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 10px; margin-top: 12px; }
    .opt__price b { font-family: var(--display); font-stretch: 62.5%; font-weight: 400; font-size: clamp(40px, 5vw, 50px); line-height: .9; color: var(--olive-deep); white-space: nowrap; }
    .opt__price s { font-size: 15px; }
    .opt__per { grid-column: 1 / -1; margin-top: 6px; font-size: 13px; color: var(--ink-2); }
    .cmp { margin-top: 16px; border-top: 1px solid var(--line); }
    .cmp summary { display: flex; align-items: center; gap: 8px; padding: 14px 0 2px; list-style: none; cursor: pointer; font-size: 14.5px; font-weight: 500; color: var(--olive); }
    .cmp summary::-webkit-details-marker { display: none; }
    .cmp summary i { position: relative; width: 14px; height: 14px; }
    .cmp summary i::before { content: ""; position: absolute; left: 3px; top: 1px; width: 7px; height: 7px; border-right: 1.5px solid currentColor; border-bottom: 1.5px solid currentColor; transform: rotate(45deg); transition: transform .3s; }
    .cmp[open] summary i::before { transform: translateY(4px) rotate(-135deg); }
    .cmp table { width: 100%; margin-top: 8px; border-collapse: collapse; font-size: 14.5px; }
    .cmp th, .cmp td { padding: 7px 0; text-align: center; border-bottom: 1px solid var(--line); }
    .cmp tbody th { text-align: left; font-weight: 400; color: var(--ink-2); padding-right: 10px; }
    .cmp thead th { font-size: 12px; font-weight: 600; letter-spacing: .1em; text-transform: uppercase; color: var(--ink-3); width: 22%; }
    .cmp i { position: relative; display: inline-block; width: 16px; height: 16px; vertical-align: middle; }
    .cmp i.y::before { content: ""; position: absolute; left: 2px; top: 3px; width: 12px; height: 6px; border-left: 1.5px solid var(--olive); border-bottom: 1.5px solid var(--olive); transform: rotate(-45deg); }
    .cmp i.n::before, .cmp i.n::after { content: ""; position: absolute; left: 1px; top: 7px; width: 14px; height: 1.5px; background: var(--clay); transform: rotate(45deg); }
    .cmp i.n::after { transform: rotate(-45deg); }
    .fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
    .field { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
    .field__l { font-size: 13px; font-weight: 500; color: var(--ink-2); }
    .field input { width: 100%; height: 52px; padding: 0 16px; border: 0; border-radius: 14px; background: var(--milk); box-shadow: inset 0 0 0 1px rgba(29, 27, 20, .2); color: var(--ink); font: 400 16px/1 var(--sans); transition: box-shadow .25s; }
    .field input:focus { outline: none; box-shadow: inset 0 0 0 2px var(--olive); }
    .field input:user-invalid { box-shadow: inset 0 0 0 2px var(--clay); }
    .hint { margin-top: 12px; font-size: 13.5px; line-height: 1.45; color: var(--ink-3); }
    .agree { display: flex; align-items: flex-start; gap: 10px; margin-top: 14px; font-size: 13.5px; line-height: 1.45; color: var(--ink-2); cursor: pointer; }
    .agree input { flex: none; width: 20px; height: 20px; margin: 1px 0 0; accent-color: var(--olive); }
    .agree a { color: var(--olive); }
    .buy .checkout { position: sticky; bottom: calc(10px + env(safe-area-inset-bottom)); z-index: 2; margin-top: 0; background: var(--paper); box-shadow: 0 0 0 1px rgba(29, 27, 20, .08), 0 20px 50px -24px rgba(29, 27, 20, .55); }
    button.pay { border: 0; cursor: pointer; }
    .buy .note { margin-top: 0; }
    .res__go { margin-top: 26px; }
    @media (max-width: 640px) {
      .term__opts, .fields { grid-template-columns: 1fr; }
      .opt { grid-template-columns: auto minmax(0, 1fr) auto; padding: 14px 16px; }
      .opt__price { grid-column: 3; grid-row: 1 / 3; flex-direction: column; align-items: flex-end; margin-top: 0; gap: 2px; }
      .opt__price b { font-size: 36px; }
      .opt__price s { font-size: 13px; }
      .opt__per { grid-column: 2 / -1; margin-top: 4px; font-size: 12.5px; }
      .cmp table { font-size: 13.5px; }
    }"""

JS = r"""    (function () {
      var f = document.querySelector('[data-buy]'); if (!f) return;
      var q = function (s) { return f.querySelector(s); };
      function upd() {
        var r = f.querySelector('input[name=tariff]:checked'); if (!r) return;
        q('[data-pick]').textContent = r.dataset.label;
        q('[data-total]').textContent = r.dataset.price;
        var s = q('[data-total-old]'); s.hidden = !r.dataset.old; s.textContent = r.dataset.old;
        var a = q('[data-pay]'); if (a) a.href = r.dataset.href;
        if (f.dataset.mode !== 'test' && history.replaceState) history.replaceState(null, '', r.dataset.path + location.search);
      }
      f.addEventListener('change', function (e) { if (e.target.name === 'tariff') upd(); });
      if (f.dataset.mode !== 'link') f.addEventListener('submit', function () { var b = q('button.pay'); setTimeout(function () { b.disabled = true; b.querySelector('span').textContent = 'переходим к оплате…'; }, 0); });
      var err = new URLSearchParams(location.search).get('err'), box = document.querySelector('[data-err]');
      var msg = { form: 'Проверь почту и ник в Telegram — похоже, в них ошибка.', pay: 'Не получилось открыть оплату. Попробуй ещё раз через минуту или напиши в поддержку.', limit: 'Слишком много попыток подряд. Подожди пару минут и попробуй снова.' };
      if (err && msg[err] && box) { box.textContent = msg[err]; box.hidden = false; }
      window.addEventListener('pageshow', function () { var b = q('button.pay'); if (b) { b.disabled = false; b.querySelector('span').textContent = 'оплатить'; } });
    })();"""



def main():
    out = ROOT / "buy"
    out.mkdir(exist_ok=True)
    pages = {out / "index.html": checkout(DEFAULT_N, PUBLIC_MODE), out / "test.html": checkout(DEFAULT_N, "test"),
             out / "thanks.html": result_page("thanks"), out / "fail.html": result_page("fail"), ROOT / "support.html": support_page()}
    for t in TARIFFS:
        pages[out / f"{t['n']}tarif.html"] = checkout(t["n"], PUBLIC_MODE)
    for p, text in pages.items():
        p.write_text(text, encoding="utf-8", newline="\n")
        subprocess.run([sys.executable, str(ROOT / "tools" / "typograph.py"), str(p)], check=True, capture_output=True)
        print(p.relative_to(ROOT))


if __name__ == "__main__":
    main()
