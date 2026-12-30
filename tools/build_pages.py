"""После изменения общих блоков index.html, тарифов или текстов запустить python tools/build_pages.py."""
import re
from pathlib import Path

from typograph import process

ROOT = Path(__file__).resolve().parent.parent
HOME = (ROOT / "index.html").read_text(encoding="utf-8")


def fragment(start, end):
    pos = HOME.index(start)
    return HOME[pos:HOME.index(end, pos)].replace(" data-lay", "")


# Общие блоки берём с главной. Якоря в меню ведут на главную, ссылки SVG остаются локальными.
ICONS = fragment('  <svg width="0"', '  <!-- заставка')
NAV = fragment('  <a class="skip"', '  <main id="main">')
NAV = NAV.replace('href="#top"', 'href="/"').replace('<a href="#', '<a href="/#')
BACK = """  <a class="page-back" href="/" data-back aria-label="Назад">
    <svg aria-hidden="true" viewBox="0 0 24 24"><use href="#arrow"/></svg>
  </a>
"""
NAV = NAV.replace('  <button class="dock"', BACK + '  <button class="dock"')
FOOT = fragment('  <footer class="footer"', '  <!-- все отзывы')
FOOT = FOOT.replace('href="#top"', 'href="/"').replace("Что поесть — наверх", "Что поесть — на главную")
# У внутренних страниц нет блока #pricing. Копируем его данные прямо в карточки окна.
for key in ("chat", "solo"):
    attrs = HOME.split(f'data-tariff="{key}" ', 1)[1].split(">", 1)[0]
    FOOT = FOOT.replace(f'data-offer="{key}"', f'data-offer="{key}" {attrs}')


def refresh(page):
    # Контент и метаданные хранятся в каждой странице. Синхронизируем только общие блоки.
    body = re.search(r'\s*<main id="main".*?</main>\s*', page, re.S)
    if not body:
        raise ValueError("Отсутствует блок main")
    content = page[:page.index('  <svg width="0"')] + ICONS + NAV.rstrip()
    content += body[0] + FOOT.lstrip().rstrip() + page[page.rindex('</div>') + len('</div>'):]
    image = fragment('<meta property="og:image"', '>') + '>'
    content = re.sub(r'<meta property="og:image" [^>]+>', image, content)
    output = process(content)
    if 'class="legal__text"' in content:
        # В длинных заголовках даём переносить последнее слово отдельно.
        output = re.sub(r"<h2>.*?</h2>", lambda m: m[0].replace("&nbsp;", " "), output)
    return output


def main():
    for slug in ("support", "cookies", "privacy", "offer", "offer-2026-02-05"):
        path = ROOT / (slug + ".html")
        page = refresh(path.read_text(encoding="utf-8"))
        path.write_text(page, encoding="utf-8", newline="\n")
        print(path.name)


if __name__ == "__main__":
    main()
