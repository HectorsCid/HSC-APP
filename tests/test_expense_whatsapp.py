import hashlib
import hmac
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import Mock, patch

from flask import Flask
from expense_whatsapp import blueprint, deliver, owner_probe_once
from operaciones_store import OperationsStore


class OutboundMessage(unittest.TestCase):
    @patch.dict(os.environ, HSC_WA_TEST_PHONE_ID="123", HSC_WA_TEST_TOKEN=" fiction\r\n",
                HSC_WA_TEST_OWNER_NUMBER="15550101234")
    @patch("expense_whatsapp.requests.post")
    def test_confirmation_payload_at_http_boundary(self, post):
        post.return_value.status_code = 200
        post.return_value.json.return_value = {"messages": [{"id": "mock-id"}]}
        deliver({"text": "Prueba · $10.00 MXN", "id": "draft-1"})
        post.assert_called_once()
        self.assertEqual(post.call_args.kwargs["headers"]["Authorization"], "Bearer fiction")
        self.assertEqual(post.call_args.kwargs["json"], {
            "messaging_product": "whatsapp", "to": "15550101234", "type": "interactive",
            "interactive": {"type": "button", "body": {"text": "Prueba · $10.00 MXN"},
                            "action": {"buttons": [
                                {"type": "reply", "reply": {"id": "save:draft-1", "title": "Guardar"}},
                                {"type": "reply", "reply": {"id": "discard:draft-1", "title": "Descartar"}},
                            ]}},
        })


    @patch.dict(os.environ, HSC_WA_TEST_PHONE_ID="123", HSC_WA_TEST_TOKEN="fiction",
                HSC_WA_TEST_OWNER_NUMBER="15550101234")
    @patch("expense_whatsapp.requests.post")
    def test_http_exception_contains_only_safe_diagnostics(self, post):
        for status, payload, expected in [
                (400, {"error": {"code": 100, "error_subcode": 42, "message": "private"}},
                 "reason=http_error http=400 code=100 subcode=42"),
                (403, {"error": {"code": "private", "error_subcode": False}},
                 "reason=http_error http=403 code=- subcode=-"),
                (200, {"messages": [{}]}, "reason=missing_message_id http=200 code=- subcode=-")]:
            with self.subTest(status=status):
                post.return_value.status_code = status
                post.return_value.json.return_value = payload
                with self.assertLogs("expense_whatsapp"), self.assertRaises(RuntimeError) as caught:
                    deliver({"text": "private"})
                self.assertEqual(str(caught.exception), "WA_EXPENSE_SEND " + expected)

    @patch.dict(os.environ, HSC_WA_TEST_PHONE_ID="123", HSC_WA_TEST_TOKEN=" ",
                HSC_WA_TEST_OWNER_NUMBER="15550101234")
    @patch("expense_whatsapp.requests.post")
    def test_config_and_transport_diagnostics_are_redacted(self, post):
        from requests import ConnectionError
        with self.assertLogs("expense_whatsapp") as captured, self.assertRaises(RuntimeError):
            deliver({"text": "demo"})
        post.assert_not_called()
        self.assertIn("reason=config field=token", captured.output[0])
        post.side_effect = ConnectionError("sensitive-debug-detail")
        with patch.dict(os.environ, HSC_WA_TEST_TOKEN="fiction"), self.assertLogs("expense_whatsapp") as captured, self.assertRaises(RuntimeError):
            deliver({"text": "demo"})
        self.assertIn("reason=connection", captured.output[0])
        self.assertNotIn("sensitive-debug-detail", captured.output[0])


class Pilot(unittest.TestCase):
    @patch.dict(os.environ, HSC_WA_EXPENSE_PROBE="owner-20261130")
    def test_diagnostic_attempt_is_never_repeated(self):
        self.reply.side_effect = RuntimeError("unconfirmed")
        for _ in range(2):
            owner_probe_once(self.store, Mock())
        self.reply.assert_called_once()
        with self.store.connection() as c:
            self.assertEqual(c.execute("SELECT COUNT(*) FROM operations_expenses").fetchone()[0], 0)

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.store = OperationsStore(local_path=Path(tmp.name) / "test.sqlite")
        self.store.initialize()
        self.owner = "15550101234"
        env = patch.dict(os.environ, HSC_WA_TEST_ENABLED="1", HSC_WA_EXPENSE_OWNER_TEST="1",
                         HSC_WA_APP_SECRET="fiction", HSC_WA_TEST_PHONE_ID="123",
                         HSC_WA_TEST_OWNER_NUMBER=self.owner)
        env.start()
        self.addCleanup(env.stop)
        self.ticket = Mock(return_value={"drive_ref": "fake-ticket"})
        app = Flask(__name__)
        app.register_blueprint(blueprint(lambda: self.store, self.ticket, lambda: None))
        self.client = app.test_client()
        mock = patch("expense_whatsapp.deliver")
        self.reply = mock.start()
        self.addCleanup(mock.stop)

    def send(self, mid, typ, data, owner=None, key=b"fiction"):
        msg = {"from": owner or self.owner, "id": mid, "timestamp": "1780524000", "type": typ, typ: data}
        raw = json.dumps({"object": "whatsapp_business_account", "entry": [{"changes": [{"field": "messages",
                         "value": {"metadata": {"phone_number_id": "123"}, "messages": [msg]}}]}]}).encode()
        sig = "sha256=" + hmac.new(key, raw, hashlib.sha256).hexdigest()
        return self.client.post("/webhooks/whatsapp/gastos", data=raw, content_type="application/json",
                                headers={"X-Hub-Signature-256": sig}).status_code

    def test_ticket_and_double_save(self):
        self.assertEqual(self.send("1", "text", {"body": "Gasto 400 gasolina"}), 200)
        self.send("2", "image", {"id": "123"})
        click = {"button_reply": {"id": "save:" + self.reply.call_args.args[0]["id"]}}
        with patch("expense_whatsapp.media_bytes", return_value=b"fake"):
            for mid in ("3", "3", "4"):
                self.assertEqual(self.send(mid, "interactive", click), 200)
        with self.store.connection() as c:
            self.assertEqual(c.execute("SELECT amount, status, receipt_ref FROM operations_expenses").fetchall(),
                             [(400, "Pendiente", "fake-ticket")])
        self.ticket.assert_called_once()
        self.assertEqual(sum("notice" in a.args[0] for a in self.reply.call_args_list), 1)

    def test_no_ticket_and_missing_fields(self):
        self.send("1", "text", {"body": "Gasto"})
        self.send("2", "text", {"body": "250"})
        self.send("3", "text", {"body": "Estacionamiento"})
        self.send("4", "interactive", {"button_reply": {"id": "save:" + self.reply.call_args.args[0]["id"]}})
        self.ticket.assert_not_called()
        with self.store.connection() as c:
            self.assertEqual(c.execute("SELECT concept, receipt_ref FROM operations_expenses").fetchone(),
                             ("Estacionamiento", ""))

    def test_ignore_and_discard(self):
        self.assertEqual(self.send("1", "text", {"body": "Gasto 400 demo"}, key=b"wrong"), 403)
        self.send("1", "text", {"body": "Gasto 400 demo"}, owner="15550109999")
        self.reply.assert_not_called()
        self.send("2", "text", {"body": "Gasto 400 demo"})
        self.send("3", "interactive", {"button_reply": {"id": "discard:" + self.reply.call_args.args[0]["id"]}})
        with self.store.connection() as c:
            self.assertEqual(c.execute("SELECT COUNT(*) FROM operations_expenses").fetchone()[0], 0)

    def test_mexican_inbound_formats_only_for_same_owner(self):
        national = "5512345678"
        for configured in ("52" + national, "521" + national):
            with self.subTest(configured=configured), patch.dict(os.environ, HSC_WA_TEST_OWNER_NUMBER=configured):
                self.reply.reset_mock()
                for i, sender in enumerate(("5215512345679", "1" + national, national, "5211" + national)):
                    self.send(configured + str(i), "text", {"body": "Gasto 10 prueba"}, owner=sender)
                self.reply.assert_not_called()
                for i, sender in enumerate(("52" + national, "521" + national)):
                    self.send(configured + "ok" + str(i), "text", {"body": "Gasto 10 prueba"}, owner=sender)
                self.assertEqual(self.reply.call_count, 2)
                self.assertIn("id", self.reply.call_args.args[0])
