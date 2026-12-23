"""Отдельные страницы сайта: поддержка /support и согласие /cookies. Запуск после правки:
    python tools/build_pages.py
Прогоняет страницы через tools/typograph.py. nginx отдаёт их по правилам tools/nginx-buy.conf.

Страниц /buy и оплаты на сайте нет: тарифы ведут сразу в Telegram-бота (ссылки — в карточках [data-tariff] в index.html).
"""
import html
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
POLICY = "https://telegra.ph/Politika-obrabotki-personalnyh-dannyh-politika-konfidencialnosti-10-29"

NB = "\u00a0"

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
        <p>Метрика показывает, какие страницы открывают, куда нажимают и где уходят. Так видно, что на сайте неудобно. Оплата проходит в Telegram, Метрика её не видит.</p>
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
        <p>Можно и написать на <a class="nb" href="mailto:{EMAIL}">{EMAIL}</a>. Отказ ни на что не влияет: сайт работает так же.</p>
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


def main():
    for p, text in {ROOT / "support.html": support_page(), ROOT / "cookies.html": cookies_page()}.items():
        p.write_text(text, encoding="utf-8", newline="\n")
        subprocess.run([sys.executable, str(ROOT / "tools" / "typograph.py"), str(p)], check=True, capture_output=True)
        print(p.relative_to(ROOT))


if __name__ == "__main__":
    main()
