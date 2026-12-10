"""Обработчик оплаты vaskristi.ru через интернет-эквайринг Т-Банка.

Только стандартная библиотека Python 3. Слушает 127.0.0.1:8020, nginx проксирует /api/pay/ сюда.

  POST /api/pay/init    — форма со страницы /buy/… (tariff, email, tg, consent[, test]) →
                          Init в Т-Банке (с чеком 54-ФЗ) → 303 на платёжную страницу банка.
  POST /api/pay/notify  — уведомления Т-Банка (JSON). Проверяем подпись, сохраняем статус,
                          на CONFIRMED шлём письмо (и в Telegram, если настроен). Отвечаем «OK».
  GET  /api/pay/health  — «ok».

Настройки — переменные окружения (systemd: EnvironmentFile=/etc/vaskristi/tbank.env и pay.env):
  TBANK_TERMINAL, TBANK_PASSWORD             — боевой терминал
  TBANK_TEST_TERMINAL, TBANK_TEST_PASSWORD   — тестовый терминал (DEMO), страница /buy/test
  TBANK_TAXATION   — система налогообложения для чека: osn | usn_income | usn_income_outcome | esn | patent
  TBANK_TAX        — НДС позиции, по умолчанию none
  TBANK_FFD        — версия ФФД кассы: 1.2 (по умолчанию) или 1.05
  TBANK_CAFILE     — доп. корневой сертификат (Russian Trusted Root CA) для securepay.tinkoff.ru
  SMTP_USER, SMTP_PASSWORD — ящик, с которого уходят письма об оплатах (для mail.ru — пароль
                   для внешних приложений, не основной пароль)
  SMTP_HOST, SMTP_PORT — по умолчанию smtp.mail.ru:465 (SSL)
  NOTIFY_EMAIL     — куда слать письма об оплатах (можно несколько через запятую), по умолчанию SMTP_USER
  TG_TOKEN, TG_CHAT — бот и чат для уведомлений об оплатах (необязательно; с сервера в РФ
                   api.telegram.org обычно недоступен — тогда нужен TG_PROXY)
  TG_API           — базовый адрес Bot API (по умолчанию https://api.telegram.org)
  TG_PROXY         — https-прокси для Bot API, если api.telegram.org недоступен с сервера
  PAY_DB           — путь к SQLite (по умолчанию $STATE_DIRECTORY/orders.db)
"""
import hashlib
import hmac
import html
import json
import logging
import os
import re
import secrets
import smtplib
import sqlite3
import ssl
import threading
import time
import urllib.parse
import urllib.request
from email.message import EmailMessage
from email.utils import formataddr
from datetime import datetime, timezone, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

HERE = Path(__file__).resolve().parent
SITE = "https://vaskristi.ru"
API = "https://securepay.tinkoff.ru/v2/"
MSK = timezone(timedelta(hours=3))

TARIFFS = {t["n"]: t for t in json.loads((HERE / "tariffs.json").read_text(encoding="utf-8"))["tariffs"]}

EMAIL_RE = re.compile(r"^[^@\s]{1,64}@[^@\s]+\.[^@\s]{2,}$")
TG_RE = re.compile(r"^@?([A-Za-z0-9_]{5,32})$")

env = os.environ.get
log = logging.getLogger("pay")
logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")

DB_PATH = env("PAY_DB") or str(Path(env("STATE_DIRECTORY", str(HERE))) / "orders.db")
_db_lock = threading.Lock()


# ---------- база ----------
def db():
    con = sqlite3.connect(DB_PATH, timeout=10)
    con.row_factory = sqlite3.Row
    return con


def db_init():
    with _db_lock, db() as con:
        con.execute("""create table if not exists orders (
            order_id text primary key, created text not null, tariff integer not null, amount integer not null,
            email text not null, tg text not null, test integer not null, payment_id text,
            status text not null default 'NEW', updated text, notified integer not null default 0)""")


def now():
    return datetime.now(MSK).strftime("%Y-%m-%d %H:%M:%S")


# ---------- Т-Банк ----------
def terminal(test: bool):
    if test:
        return env("TBANK_TEST_TERMINAL"), env("TBANK_TEST_PASSWORD")
    return env("TBANK_TERMINAL"), env("TBANK_PASSWORD")


def token(params: dict, password: str) -> str:
    """Подпись: корневые поля без Token и вложенных объектов + Password, по ключу, значения подряд, SHA-256."""
    items = {k: v for k, v in params.items() if k != "Token" and not isinstance(v, (dict, list)) and v is not None}
    items["Password"] = password
    s = "".join(("true" if v is True else "false" if v is False else str(v)) for _, v in sorted(items.items()))
    return hashlib.sha256(s.encode("utf-8")).hexdigest()


def tls():
    ctx = ssl.create_default_context()
    ca = env("TBANK_CAFILE")
    if ca and os.path.exists(ca):
        ctx.load_verify_locations(cafile=ca)
    return ctx


def tbank(method: str, body: dict) -> dict:
    req = urllib.request.Request(API + method, data=json.dumps(body, ensure_ascii=False).encode("utf-8"),
                                 headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=20, context=tls()) as r:
        return json.loads(r.read().decode("utf-8"))


def receipt(t: dict, email: str) -> dict:
    taxation = env("TBANK_TAXATION")
    if not taxation:
        raise RuntimeError("TBANK_TAXATION не задан — без него касса не пробьёт чек")
    amount = t["price"] * 100
    name = f"Доступ к материалам «Что поесть»: {t['term']}, {'с чатом' if t['chat'] else 'без чата'}"
    item = {"Name": name[:128], "Price": amount, "Quantity": 1, "Amount": amount, "Tax": env("TBANK_TAX", "none"),
            "PaymentMethod": "full_prepayment", "PaymentObject": "service"}
    r = {"Email": email, "Taxation": taxation, "Items": [item]}
    if env("TBANK_FFD", "1.2") == "1.2":
        r["FfdVersion"] = "1.2"
        item["MeasurementUnit"] = "шт"
    return r


def init_payment(t: dict, email: str, tg: str, test: bool) -> str:
    key, pwd = terminal(test)
    if not key or not pwd:
        raise RuntimeError("терминал не настроен (" + ("тестовый" if test else "боевой") + ")")
    order_id = f"{t['n']}-{datetime.now(MSK):%y%m%d%H%M%S}-{secrets.token_hex(3)}"
    amount = t["price"] * 100
    body = {
        "TerminalKey": key, "Amount": amount, "OrderId": order_id,
        "Description": f"Что поесть: {t['term']}, {'с чатом' if t['chat'] else 'без чата'}",
        "PayType": "O", "Language": "ru",
        "NotificationURL": f"{SITE}/api/pay/notify",
        "SuccessURL": f"{SITE}/buy/thanks",
        "FailURL": f"{SITE}/buy/fail",
        "DATA": {"Email": email, "Telegram": "@" + tg},
        "Receipt": receipt(t, email),
    }
    body["Token"] = token(body, pwd)
    with _db_lock, db() as con:
        con.execute("insert into orders (order_id, created, tariff, amount, email, tg, test) values (?,?,?,?,?,?,?)",
                    (order_id, now(), t["n"], amount, email, tg, int(test)))
    res = tbank("Init", body)
    if not res.get("Success") or not res.get("PaymentURL"):
        log.error("Init %s: %s %s %s", order_id, res.get("ErrorCode"), res.get("Message"), res.get("Details"))
        with _db_lock, db() as con:
            con.execute("update orders set status=?, updated=? where order_id=?", ("INIT_ERROR", now(), order_id))
        raise RuntimeError("Init не прошёл")
    with _db_lock, db() as con:
        con.execute("update orders set payment_id=?, updated=? where order_id=?", (str(res.get("PaymentId")), now(), order_id))
    log.info("Init %s %s ₽ test=%s → %s", order_id, t["price"], test, res.get("PaymentId"))
    return res["PaymentURL"]


def handle_notify(data: dict) -> bool:
    key = data.get("TerminalKey")
    for test in (False, True):
        k, pwd = terminal(test)
        if k and key == k:
            break
    else:
        log.warning("notify: неизвестный терминал")
        return False
    if not hmac.compare_digest(token(data, pwd), str(data.get("Token", ""))):
        log.warning("notify: неверная подпись для %s", data.get("OrderId"))
        return False
    order_id, status = str(data.get("OrderId")), str(data.get("Status"))
    with _db_lock, db() as con:
        row = con.execute("select * from orders where order_id=?", (order_id,)).fetchone()
        if not row:
            log.warning("notify: нет заказа %s (%s)", order_id, status)
            return True  # подпись верна — подтверждаем, чтобы банк не повторял
        if int(data.get("Amount", -1)) != row["amount"]:
            log.error("notify: сумма %s не совпадает с заказом %s", data.get("Amount"), order_id)
            return True
        # CONFIRMED — финальный статус оплаты, его не перетираем промежуточными
        keep = row["status"] == "CONFIRMED" and status not in ("REFUNDED", "PARTIAL_REFUNDED")
        if not keep:
            con.execute("update orders set status=?, updated=? where order_id=?", (status, now(), order_id))
    log.info("notify %s → %s%s", order_id, status, " (оставлен CONFIRMED)" if keep else "")
    if status == "CONFIRMED":
        threading.Thread(target=send_pending, daemon=True).start()
    return True


# ---------- уведомления: почта и Telegram ----------
def mail_send(r) -> bool:
    user, pwd = env("SMTP_USER"), env("SMTP_PASSWORD")
    to = [x.strip() for x in (env("NOTIFY_EMAIL") or user or "").split(",") if x.strip()]
    t = TARIFFS[r["tariff"]]
    tariff = f"{t['term']}, {'с чатом' if t['chat'] else 'без чата'}"
    m = EmailMessage()
    m["Subject"] = f"{'[ТЕСТ] ' if r['test'] else ''}Оплата {r['amount'] // 100} ₽ — {tariff} — {r['email']}"
    m["From"] = formataddr(("Оплаты vaskristi.ru", user))
    m["To"] = ", ".join(to)
    m["Reply-To"] = r["email"]
    m.set_content(
        "\n".join([
            "ТЕСТОВАЯ оплата (тестовый терминал, деньги не списаны)" if r["test"] else "Новая оплата на vaskristi.ru",
            "",
            f"Тариф: {tariff}",
            f"Сумма: {r['amount'] // 100} ₽",
            f"Почта: {r['email']}",
            f"Telegram: @{r['tg']} (https://t.me/{r['tg']})",
            f"Заказ: {r['order_id']}",
            f"Время: {r['updated'] or r['created']} МСК",
            "",
            "Выдай доступ к приложению и закрытому каналу в течение 24 часов.",
            "Ответ на это письмо уйдёт покупателю.",
        ]))
    try:
        with smtplib.SMTP_SSL(env("SMTP_HOST", "smtp.mail.ru"), int(env("SMTP_PORT", "465")), timeout=20,
                              context=ssl.create_default_context()) as s:
            s.login(user, pwd)
            s.send_message(m)
        return True
    except Exception as e:  # сеть/логин — повторим позже
        log.warning("почта: %s %s", type(e).__name__, str(e)[:120])
        return False


def notify(r) -> bool:
    """True, если уведомление ушло хотя бы по одному настроенному каналу."""
    sent, channels = False, 0
    if env("SMTP_USER") and env("SMTP_PASSWORD"):
        channels += 1
        sent = mail_send(r) or sent
    if env("TG_TOKEN") and env("TG_CHAT"):
        channels += 1
        sent = tg_send(order_text(r)) or sent
    if not channels:
        log.warning("уведомления не настроены (SMTP_USER/SMTP_PASSWORD) — заказ %s ждёт", r["order_id"])
    return sent


def tg_send(text: str) -> bool:
    tok, chat = env("TG_TOKEN"), env("TG_CHAT")
    url = env("TG_API", "https://api.telegram.org").rstrip("/") + f"/bot{tok}/sendMessage"
    data = urllib.parse.urlencode({"chat_id": chat, "text": text, "parse_mode": "HTML", "disable_web_page_preview": "true"}).encode()
    handlers = [urllib.request.ProxyHandler({"https": env("TG_PROXY")})] if env("TG_PROXY") else []
    try:
        with urllib.request.build_opener(*handlers).open(url, data=data, timeout=15) as r:
            return json.loads(r.read()).get("ok", False)
    except Exception as e:  # сеть/блокировка — повторим позже
        log.warning("Telegram: %s", type(e).__name__)
        return False


def order_text(r) -> str:
    t = TARIFFS[r["tariff"]]
    head = "🧪 ТЕСТОВАЯ оплата" if r["test"] else "💳 Новая оплата"
    return (f"<b>{head}</b>\n"
            f"Тариф: {html.escape(t['term'])}, {'с чатом' if t['chat'] else 'без чата'} — {r['amount'] // 100} ₽\n"
            f"Почта: {html.escape(r['email'])}\n"
            f"Telegram: @{html.escape(r['tg'])}\n"
            f"Заказ: <code>{html.escape(r['order_id'])}</code>\n"
            f"Время: {r['updated'] or r['created']} МСК\n\n"
            f"Выдай доступ в течение 24 часов.")


_send_lock = threading.Lock()


def send_pending():
    if not _send_lock.acquire(blocking=False):
        return
    try:
        with _db_lock, db() as con:
            rows = con.execute("select * from orders where status='CONFIRMED' and notified=0 order by created").fetchall()
        for r in rows:
            if notify(r):
                with _db_lock, db() as con:
                    con.execute("update orders set notified=1 where order_id=?", (r["order_id"],))
    finally:
        _send_lock.release()


def retry_loop():
    while True:
        time.sleep(120)
        try:
            send_pending()
        except Exception:
            log.exception("retry")


# ---------- HTTP ----------
_hits: dict = {}


def limited(ip: str, n=8, window=600) -> bool:
    t = time.time()
    q = [x for x in _hits.get(ip, []) if t - x < window]
    q.append(t)
    _hits[ip] = q
    return len(q) > n


class H(BaseHTTPRequestHandler):
    server_version = "pay"

    def log_message(self, fmt, *a):
        pass

    def reply(self, code, body=b"", ctype="text/plain; charset=utf-8", location=None):
        self.send_response(code)
        if location:
            self.send_header("Location", location)
        self.send_header("Content-Type", ctype)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def body(self, limit=16384) -> bytes:
        n = int(self.headers.get("Content-Length") or 0)
        if n <= 0 or n > limit:
            return b""
        return self.rfile.read(n)

    def do_GET(self):
        if self.path == "/api/pay/health":
            return self.reply(200, b"ok")
        self.reply(404, b"not found")

    def do_POST(self):
        path = self.path.split("?")[0]
        if path == "/api/pay/notify":
            try:
                ok = handle_notify(json.loads(self.body() or b"{}"))
            except Exception:
                log.exception("notify")
                return self.reply(500, b"error")
            return self.reply(200 if ok else 403, b"OK" if ok else b"bad token")
        if path == "/api/pay/init":
            return self.init()
        self.reply(404, b"not found")

    def init(self):
        f = {k: v[0].strip() for k, v in urllib.parse.parse_qs(self.body().decode("utf-8", "replace")).items()}
        test = f.get("test") == "1"
        try:
            n = int(f.get("tariff", "0"))
        except ValueError:
            n = 0
        page = "/buy/test" if test else (f"/buy/{n}tarif" if n in TARIFFS else "/buy/")
        back = lambda err: self.reply(303, location=f"{page}?err={err}")
        if limited(self.headers.get("X-Real-IP", self.client_address[0])):
            return back("limit")
        email, m = f.get("email", "")[:64], TG_RE.match(f.get("tg", ""))
        if n not in TARIFFS or not EMAIL_RE.match(email) or not m or f.get("consent") != "1":
            return back("form")
        try:
            url = init_payment(TARIFFS[n], email, m.group(1), test)
        except Exception as e:
            log.error("init: %s", e)
            return back("pay")
        if not url.startswith("https://"):
            return back("pay")
        self.reply(303, location=url)


def main():
    db_init()
    threading.Thread(target=retry_loop, daemon=True).start()
    srv = ThreadingHTTPServer(("127.0.0.1", int(env("PAY_PORT", "8020"))), H)
    log.info("pay: слушаю %s:%s, база %s", *srv.server_address, DB_PATH)
    srv.serve_forever()


if __name__ == "__main__":
    main()
