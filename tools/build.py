"""Сборка для прода (запускается в deploy-vaskristi-ru на сервере, в репозитории ничего не меняет).

1. Стили встраиваются прямо в index.html (<style> вместо <link>): первый экран рисуется,
   как только пришёл HTML, без отдельного запроса за CSS — это главный выигрыш для
   First Contentful Paint / Largest Contentful Paint в Lighthouse.
2. CSS при этом ужимается: без комментариев и лишних пробелов. Шрифты из одного знака ₽ встраиваются в стили.
   Из наших скриптов убираются комментарии и отступы.
3. Метка версии ?v=<hash> у остальных файлов, чтобы браузер не брал старые из кэша, — на главной
   и на страницах /buy, /support, /cookies. nginx хранит скрипты с меткой год (tools/nginx-buy.conf).

python3 tools/build.py index.html <hash>
"""
import base64
import re
import sys
from pathlib import Path


def minify_css(css: str) -> str:
    css = re.sub(r"/\*.*?\*/", "", css, flags=re.S)
    css = re.sub(r"\s+", " ", css)
    css = re.sub(r"\s*([{};,])\s*", r"\1", css)  # двоеточия не трогаем: в селекторах пробел перед ":" значим
    css = css.replace(";}", "}")
    return css.strip()


def inline_tiny_fonts(text: str, root: Path) -> str:
    """Шрифты из одного знака ₽ (меньше 1,2 КБ) — прямо в стили: отдельный запрос за ними дольше самой загрузки."""
    def data(m):
        font = root / "assets/fonts" / m.group(1)
        if not font.exists() or font.stat().st_size > 1200:
            return m.group(0)
        return 'url("data:font/woff2;base64,' + base64.b64encode(font.read_bytes()).decode() + '")'
    return re.sub(r'url\("(?:\.\./|/assets/)fonts/([\w-]+\.woff2)"\)', data, text)


def minify_js(js: str) -> str:
    """Осторожно: только комментарии, которые начинают строку, отступы и пустые строки.
    Код внутри строк не меняется, поэтому разбирать синтаксис не нужно."""
    js = re.sub(r"^[ \t]*/\*.*?\*/[ \t]*\n?", "", js, flags=re.S | re.M)
    lines = (line.strip() for line in js.splitlines())
    return "\n".join(line for line in lines if line and not line.startswith("//")) + "\n"


def stamp(html: str, version) -> str:
    return re.sub(r"\?v=[A-Za-z0-9]+", "?v=" + version, html) if version else html


def main():
    html_path = Path(sys.argv[1])
    version = sys.argv[2] if len(sys.argv) > 2 else None
    root = html_path.parent
    html = html_path.read_text(encoding="utf-8")
    m = re.search(r'<link rel="stylesheet" href="(assets/css/style\.css)(\?v=[^"]*)?">', html)
    if m:
        css = (root / m.group(1)).read_text(encoding="utf-8")
        css = inline_tiny_fonts(css, root)
        css = css.replace('url("../', 'url("assets/')  # пути из css/ → от корня сайта
        html = html.replace(m.group(0), "<style>" + minify_css(css) + "</style>")
    html_path.write_text(stamp(html, version), encoding="utf-8", newline="\n")

    pages = [*sorted((root / "buy").glob("*.html")), *(p for p in (root / "support.html", root / "cookies.html") if p.exists())]
    for page in pages:
        page.write_text(stamp(inline_tiny_fonts(page.read_text(encoding="utf-8"), root), version), encoding="utf-8", newline="\n")

    scripts = sorted((root / "assets/js").glob("*.js"))
    for script in scripts:
        script.write_text(minify_js(script.read_text(encoding="utf-8")), encoding="utf-8", newline="\n")

    print("build:", "css inlined" if m else "css link not found", f"| js {len(scripts)} | pages {len(pages) + 1} | v=" + (version or "-"))


if __name__ == "__main__":
    main()
