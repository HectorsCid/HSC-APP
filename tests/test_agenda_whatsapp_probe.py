import os
import unittest
from unittest.mock import patch

from flask import Flask
from agenda_whatsapp_test import make_blueprint


class ProbeTests(unittest.TestCase):
    def setUp(self):
        app = Flask(__name__)
        app.secret_key = "test-only"
        app.register_blueprint(make_blueprint(lambda key: key == "demo"))
        self.client = app.test_client()
        self.post = self.enterContext(patch("agenda_whatsapp_test.requests.post"))
        self.enterContext(patch.dict(os.environ, {
            "HSC_WA_TEST_ENABLED":"1","HSC_WA_TEST_PHONE_ID":"1234",
            "HSC_WA_TEST_OWNER_NUMBER":"15550100000","HSC_WA_TEST_TOKEN":"dummy",
            "HSC_WA_TEST_TEMPLATE_JSON":'{"name":"sample","language":{"code":"en_US"}}'}))

    def login(self, role, user):
        with self.client.session_transaction() as session:
            session.update(hsc_authenticated=True, hsc_role=role, hsc_user_id=user)

    def send(self, body=None, task="demo"):
        return self.client.post("/api/operaciones/agenda/"+task+"/whatsapp-test",
            json={} if body is None else body, headers={"X-HSC-Agenda-Test":"manual"})

    def test_denies_everyone_but_owner(self):
        self.assertEqual(self.send().status_code,403)
        for role,user in [("admin","another"),("technician","owner"),("client","client")]:
            self.login(role,user)
            self.assertEqual(self.send().status_code,403)
        self.post.assert_not_called()

    def test_refuses_override_and_fail_closed(self):
        self.login("admin","owner")
        self.assertEqual(self.send({"to":"15550109999"}).status_code,400)
        self.assertEqual(self.send(task="missing").status_code,404)
        with patch.dict(os.environ,{"HSC_WA_TEST_TOKEN":""}):
            self.assertEqual(self.send().status_code,503)
        with patch.dict(os.environ,{"HSC_WA_TEST_ENABLED":""}):
            self.assertEqual(self.send().status_code,503)
        self.post.assert_not_called()

    def test_only_fixed_destination_and_no_task_data(self):
        self.login("admin","owner")
        self.post.return_value.status_code=200
        self.post.return_value.json.return_value={"messages":[{"id":"sample-id"}]}
        self.assertEqual(self.send().status_code,200)
        self.post.assert_called_once()
        self.assertEqual(self.post.call_args.kwargs["json"],{
            "messaging_product":"whatsapp","recipient_type":"individual",
            "to":"15550100000","type":"template","template":{"name":"sample","language":{"code":"en_US"}}})
