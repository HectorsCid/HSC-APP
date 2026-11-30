"""Manual, owner-only sandbox probe. Not an Agenda notification worker."""
from datetime import date
import os
import re

import requests
from flask import Blueprint, jsonify, request, session


def is_test_owner():
    return (session.get("hsc_authenticated") is True
            and session.get("hsc_role") == "admin"
            and session.get("hsc_user_id") == "owner")


def enabled():
    return os.environ.get("HSC_WA_TEST_ENABLED") == "1"


def load_notice_task(store, task_id):
    with store.connection() as conn:
        rows = conn.execute(f"""
            SELECT t.title, c.name, t.scheduled_date, t.scheduled_time,
                   COALESCE(a.user_id, t.assigned_user_id), u.name, t.client_id
            FROM operations_tasks t
            LEFT JOIN operations_clients c ON c.id=t.client_id
            LEFT JOIN operations_task_assignees a ON a.task_id=t.id
            LEFT JOIN operations_users u ON u.id=COALESCE(a.user_id, t.assigned_user_id)
            WHERE t.id={store.placeholder}
            ORDER BY u.name, a.user_id""", (task_id,)).fetchall()
    if not rows:
        return None
    title, client, day, hour, _, _, client_id = rows[0]
    names = [row[5] or ("Propietario" if row[4] == "owner" else "Responsable sin nombre")
             for row in rows if row[4]]
    return (title or "Actividad sin título", client or client_id or "Sin cliente",
            (date.fromisoformat(day).strftime("%d/%m/%Y") if day else "Sin fecha")
            + " · " + (hour or "Sin hora"), ", ".join(names) or "Sin asignar")


def make_blueprint(load_task):
    bp = Blueprint("agenda_whatsapp_test", __name__)

    @bp.post("/api/operaciones/agenda/<task_id>/whatsapp-test")
    def probe(task_id):
        if not is_test_owner():
            return jsonify(ok=False, error="Solo el propietario puede hacer la prueba."), 403
        if not enabled():
            return jsonify(ok=False, error="Prueba desactivada."), 503
        if (request.headers.get("X-HSC-Agenda-Test") != "manual" or request.args
                or not request.is_json or request.get_json(silent=True) != {}):
            return jsonify(ok=False, error="Solicitud de prueba no válida."), 400
        fields = load_task(task_id)
        if fields is None:
            return jsonify(ok=False, error="No se encontró la actividad guardada."), 404
        error, status = send_owner_template("hsc_aviso_agenda", fields)
        return (jsonify(ok=False, error=error), status) if error else jsonify(ok=True)

    return bp


def owner_config():
    phone_id = os.getenv("HSC_WA_TEST_PHONE_ID", "")
    recipient = os.getenv("HSC_WA_TEST_OWNER_NUMBER", "")
    token = os.getenv("HSC_WA_TEST_TOKEN", "").strip()
    for field, valid in (("phone_id", re.fullmatch(r"[0-9]{1,30}", phone_id)),
                         ("recipient", re.fullmatch(r"[1-9][0-9]{7,14}", recipient)),
                         ("token", re.fullmatch(r"[!-~]+", token))):
        if not valid:
            raise ValueError(field)
    return phone_id, recipient, token


def send_owner_template(name, fields):
    try:
        phone_id, recipient, token = owner_config()
    except ValueError:
        return "Falta configurar la prueba en el servidor.", 503
    template = {"name": name, "language": {"code": "es_MX"},
                "components": [{"type": "body", "parameters": [
                    {"type": "text", "text": " ".join(value.split()) or "Sin dato"}
                    for value in fields]}]}
    try:
        response = requests.post(
            f"https://graph.facebook.com/v25.0/{phone_id}/messages",
            headers={"Authorization": "Bearer " + token},
            json={"messaging_product":"whatsapp", "recipient_type":"individual",
                  "to":recipient, "type":"template", "template":template},
            timeout=(4, 12), allow_redirects=False)
        if not 200 <= response.status_code < 300:
            return "Meta no aceptó la prueba. Revisa el token, el destinatario y la plantilla.", 502
        if not response.json()["messages"][0]["id"]:
            raise ValueError
    except (requests.RequestException, ValueError, KeyError, IndexError, TypeError):
        return "Sin confirmación. Revisa tu WhatsApp antes de volver a intentar.", 502
    return "", 200
