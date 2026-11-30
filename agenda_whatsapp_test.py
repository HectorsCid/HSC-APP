"""Manual, owner-only sandbox probe. Not an Agenda notification worker."""
import json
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


def make_blueprint(task_exists):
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
        if not task_exists(task_id):
            return jsonify(ok=False, error="No se encontró la actividad guardada."), 404
        phone_id = os.getenv("HSC_WA_TEST_PHONE_ID", "")
        recipient = os.getenv("HSC_WA_TEST_OWNER_NUMBER", "")
        token = os.getenv("HSC_WA_TEST_TOKEN", "").strip()
        if not (re.fullmatch(r"[0-9]{1,30}", phone_id)
                and re.fullmatch(r"[1-9][0-9]{7,14}", recipient) and token):
            return jsonify(ok=False, error="Falta configurar la prueba en el servidor."), 503
        try:
            # Copy ONLY the template object from Meta's successful sandbox test.
            template = json.loads(os.environ.get("HSC_WA_TEST_TEMPLATE_JSON", ""))
            if not (isinstance(template, dict) and template.get("name") and
                    isinstance(template.get("language"), dict) and template["language"].get("code")):
                raise ValueError
        except (TypeError, ValueError):
            return jsonify(ok=False, error="Falta la plantilla de prueba de Meta."), 503
        try:
            response = requests.post(
                f"https://graph.facebook.com/v25.0/{phone_id}/messages",
                headers={"Authorization": "Bearer " + token},
                json={"messaging_product":"whatsapp", "recipient_type":"individual",
                      "to":recipient, "type":"template", "template":template},
                timeout=(4, 12), allow_redirects=False)
            if not 200 <= response.status_code < 300:
                return jsonify(ok=False, error="Meta no aceptó la prueba. Revisa el token, el destinatario y la plantilla."), 502
            if not response.json()["messages"][0]["id"]:
                raise ValueError
        except (requests.RequestException, ValueError, KeyError, IndexError, TypeError):
            return jsonify(ok=False, error="Sin confirmación. Revisa tu WhatsApp antes de volver a intentar."), 502
        return jsonify(ok=True)

    return bp
