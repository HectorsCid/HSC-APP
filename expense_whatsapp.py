"""Owner-only inbound expense pilot. No subscription or feature flag enabled by default."""
import hashlib
import hmac
import json
import logging
import os
import re
from datetime import datetime, timedelta, timezone
from urllib.parse import urlsplit
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import requests
from flask import Blueprint, request
from agenda_whatsapp_test import enabled, owner_config, send_owner_template


def expense_config():
    try:
        return owner_config()
    except ValueError as exc:
        logging.getLogger(__name__).warning("WA_EXPENSE_SEND reason=config field=%s", exc.args[0])
        raise RuntimeError("Configuración de WhatsApp incompleta o inválida") from None


def media_bytes(media_id):
    if not re.fullmatch(r"[0-9]{1,40}", media_id):
        raise ValueError("Ticket inválido")
    headers = {"Authorization": "Bearer " + expense_config()[2]}
    r = requests.get("https://graph.facebook.com/v25.0/" + media_id, headers=headers,
                     timeout=8, allow_redirects=False)
    r.raise_for_status()
    info = r.json()
    url = urlsplit(info["url"])
    if (url.scheme != "https" or url.hostname not in {"lookaside.fbsbx.com", "lookaside.facebook.com"}
            or info.get("mime_type") not in {"image/jpeg", "image/png", "image/webp"}):
        raise ValueError("Ticket no compatible")
    with requests.get(info["url"], headers=headers, timeout=10, stream=True, allow_redirects=False) as img:
        if img.status_code != 200:
            raise ValueError("Ticket no disponible")
        buf = bytearray()
        for block in img.iter_content(65536):
            buf.extend(block)
            if len(buf) > 15 * 1024 * 1024:
                raise ValueError("Ticket demasiado grande")
        if not buf or (info.get("sha256") and hashlib.sha256(buf).hexdigest() != info["sha256"]):
            raise ValueError("Ticket incompleto")
        return bytes(buf)


def transition(conn, store, draft, m, receipt):
    typ = m.get("type")
    photo = m.get("image", {}) if typ == "image" else {}
    body = str(m.get("text", {}).get("body", "") if typ == "text" else photo.get("caption", "")).strip()
    button = m.get("interactive", {}).get("button_reply", {}).get("id", "")
    start = re.match(r"^gasto\b[\s:]*", body, re.I)
    if button:
        if not draft or button not in ("save:" + draft["id"], "discard:" + draft["id"]):
            return draft, {}
        if button.startswith("discard:"):
            return {}, {"text": "Gasto descartado."}
        if not draft.get("amount") or not draft.get("concept"):
            return draft, {}
        ref = ""
        if draft.get("photo"):
            ref = receipt("Propietario HSC", draft["id"], media_bytes(draft["photo"]))["drive_ref"]
            if not ref:
                raise ValueError("No se guardó el ticket")
        now = datetime.now(timezone.utc).isoformat()
        fields = (draft["id"], "owner", "Propietario HSC", draft["day"], draft["amount"],
                  draft["concept"], "Sin especificar", ref, "owner", now, now)
        conn.execute("INSERT INTO operations_expenses(id,user_id,technician_name,expense_date,amount,"
                     "concept,payment_method,receipt_ref,created_by,created_at,updated_at) VALUES ("
                     + ",".join([store.placeholder] * len(fields)) + ")", fields)
        return {}, {"notice": ["Propietario HSC", draft["concept"], "$" + draft["amount"] + " MXN"]}
    if not start and (not draft or typ not in {"text", "image"}):
        return draft, {}
    if start:
        try:
            tz = ZoneInfo("America/Mexico_City")
        except ZoneInfoNotFoundError:
            tz = timezone(timedelta(hours=-6))
        draft = {"id": "GASTO_WA_" + hashlib.sha256(m["id"].encode()).hexdigest()[:24],
                 "day": datetime.fromtimestamp(int(m["timestamp"]), tz).date().isoformat()}
        body = body[start.end():].strip()
    if photo.get("id"):
        draft["photo"] = str(photo["id"])
    if body:
        match = re.fullmatch(r"\$?(\d{1,8}(?:\.\d{1,2})?)(?:\s+(.+))?", body)
        if match and float(match[1]) > 0:
            draft["amount"] = f"{float(match[1]):.2f}"
            if match[2]:
                draft["concept"] = match[2][:200]
        elif not any(c.isdigit() for c in body[:1]) and not body.startswith("$"):
            draft["concept"] = body[:200]
    if not draft.get("amount"):
        return draft, {"text": "¿Cuánto gastaste en pesos? Ejemplo: 400.50"}
    if not draft.get("concept"):
        return draft, {"text": "¿En qué lo gastaste?"}
    return draft, {"text": f'{draft["concept"]} · \u0024{draft["amount"]} MXN · '
                   + ("Con ticket." if draft.get("photo") else "Sin ticket. Puedes adjuntar una foto antes de guardar."),
                   "id": draft["id"]}


def process(store, owner, m, receipt):
    p = store.placeholder
    store.initialize()
    with store.connection() as c:
        first = c.execute(f"INSERT INTO wa_expense_messages VALUES ({p},'{{}}','pending') "
                          "ON CONFLICT(id) DO NOTHING", (m["id"],)).rowcount
        if first:
            c.execute(f"INSERT INTO wa_expense_drafts VALUES ({p},'{{}}') ON CONFLICT(owner_key) DO NOTHING", (owner,))
            lock = " FOR UPDATE" if store.dialect == "postgres" else ""
            row = c.execute(f"SELECT draft FROM wa_expense_drafts WHERE owner_key={p}" + lock, (owner,)).fetchone()
            draft, reply = transition(c, store, json.loads(row[0]), m, receipt)
            c.execute(f"UPDATE wa_expense_drafts SET draft={p} WHERE owner_key={p}", (json.dumps(draft), owner))
            c.execute(f"UPDATE wa_expense_messages SET response={p} WHERE id={p}", (json.dumps(reply), m["id"]))
        claimed = c.execute(f"UPDATE wa_expense_messages SET state='claimed' WHERE id={p} AND state='pending'", (m["id"],)).rowcount
        if claimed:
            return json.loads(c.execute(f"SELECT response FROM wa_expense_messages WHERE id={p}", (m["id"],)).fetchone()[0])
    return {}


def deliver(reply):
    phone, owner, token = expense_config()
    if "notice" in reply:
        err, _ = send_owner_template("hsc_gasto_registrado", reply["notice"])
        if err:
            raise RuntimeError("Aviso sin confirmación")
        return
    data = {"type": "text", "text": {"body": reply["text"]}}
    if reply.get("id"):
        data = {"type": "interactive", "interactive": {"type": "button", "body": {"text": reply["text"]},
                "action": {"buttons": [{"type": "reply", "reply": {"id": k + ":" + reply["id"], "title": t}}
                                       for k, t in (("save", "Guardar"), ("discard", "Descartar"))]}}}
    try:
        r = requests.post("https://graph.facebook.com/v25.0/" + phone + "/messages",
                          json=dict(data, messaging_product="whatsapp", to=owner),
                          headers={"Authorization": "Bearer " + token}, timeout=10, allow_redirects=False)
    except requests.RequestException as exc:
        reason = "timeout" if isinstance(exc, requests.Timeout) else (
            "connection" if isinstance(exc, requests.ConnectionError) else "request")
        logging.getLogger(__name__).warning("WA_EXPENSE_SEND reason=%s", reason)
        raise RuntimeError("Sin confirmación de WhatsApp") from None
    try:
        payload = r.json()
    except ValueError:
        payload = {}
    if not isinstance(payload, dict):
        payload = {}
    messages = payload.get("messages")
    if (not 200 <= r.status_code < 300 or not isinstance(messages, list) or not messages
            or not isinstance(messages[0], dict) or not messages[0].get("id")):
        error = payload.get("error")
        code = error.get("code") if isinstance(error, dict) else None
        sub = error.get("error_subcode") if isinstance(error, dict) else None
        reason = "http_error" if not 200 <= r.status_code < 300 else "missing_message_id"
        diagnostic = (f"WA_EXPENSE_SEND reason={reason} http={r.status_code:d} "
                      f"code={code if type(code) is int else '-'} subcode={sub if type(sub) is int else '-'}")
        logging.getLogger(__name__).warning("%s", diagnostic)
        raise RuntimeError(diagnostic)


def owner_probe_once(store, logger):
    """Explicitly enabled, single outbound probe; no draft, expense or payment writes."""
    if (not enabled() or os.getenv("HSC_WA_EXPENSE_OWNER_TEST") != "1"
            or os.getenv("HSC_WA_EXPENSE_PROBE") != "owner-20261130" or not store.enabled
            or not re.fullmatch("[1-9][0-9]{7,14}", os.getenv("HSC_WA_TEST_OWNER_NUMBER", ""))):
        return
    store.initialize()
    probe = "diagnostic:owner-20261130"
    with store.connection() as c:
        claimed = c.execute(f"INSERT INTO wa_expense_messages(id,response,state) VALUES "
                            f"({store.placeholder},'{{}}','claimed') ON CONFLICT(id) DO NOTHING", (probe,)).rowcount
    if not claimed:
        return
    try:
        deliver({"text": "Prueba de conexión de Gastos HSC. No registra ningún gasto.", "id": probe})
        outcome = "accepted"
    except (RuntimeError, requests.RequestException, KeyError):
        outcome = "unconfirmed"
    logger.warning("WA_EXPENSE_PROBE outcome=%s", outcome)
    with store.connection() as c:
        c.execute(f"UPDATE wa_expense_messages SET state={store.placeholder} WHERE id={store.placeholder}",
                  (outcome, probe))


def _sender_key(number):
    # WhatsApp can deliver the same Mexican number as 52 + ten digits or 521 + ten.
    if isinstance(number, str) and re.fullmatch(r"521[0-9]{10}", number):
        return "52" + number[3:]
    return number


def blueprint(get_store, receipt, invalidate):
    bp = Blueprint("wa_expense", __name__)

    @bp.route("/webhooks/whatsapp/gastos", methods=["GET", "POST"])
    def webhook():
        if not enabled() or os.getenv("HSC_WA_EXPENSE_OWNER_TEST") != "1":
            return "", 404
        if request.method == "GET":
            verify = os.getenv("HSC_WA_WEBHOOK_VERIFY_TOKEN", "")
            if verify and request.args.get("hub.mode") == "subscribe" and hmac.compare_digest(
                    verify.encode(), request.args.get("hub.verify_token", "").encode()):
                return request.args.get("hub.challenge", ""), 200, {"Content-Type": "text/plain"}
            return "", 403
        secret = os.getenv("HSC_WA_APP_SECRET", "")
        if not secret or request.content_length is None or request.content_length > 256000:
            return "", 403
        sig = "sha256=" + hmac.new(secret.encode(), request.get_data(), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(sig.encode(), request.headers.get("X-Hub-Signature-256", "").encode()):
            return "", 403
        owner = os.getenv("HSC_WA_TEST_OWNER_NUMBER", "")
        phone = os.getenv("HSC_WA_TEST_PHONE_ID", "")
        if not re.fullmatch("[1-9][0-9]{7,14}", owner) or not phone.isdecimal():
            return "", 503
        payload = request.get_json() or {}
        if payload.get("object") == "whatsapp_business_account":
            for entry in payload.get("entry", []):
                for change in entry.get("changes", []):
                    v = change.get("value", {})
                    if change.get("field") != "messages" or v.get("metadata", {}).get("phone_number_id") != phone:
                        continue
                    for m in v.get("messages", []):
                        if _sender_key(m.get("from")) == _sender_key(owner) and m.get("id"):
                            store = get_store()
                            reply = process(store, owner, m, receipt)
                            if reply:
                                if "notice" in reply:
                                    invalidate()
                                # Ambiguous network outcomes are not automatically resent.
                                deliver(reply)
                                with store.connection() as c:
                                    c.execute(f"UPDATE wa_expense_messages SET state='sent' WHERE id={store.placeholder}", (m["id"],))
        return "", 200
    return bp
