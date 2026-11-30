import tempfile
import unittest
from pathlib import Path

from operaciones_store import OperationsStore


class TechnicianWhatsAppTests(unittest.TestCase):
    def setUp(self):
        temp = self.enterContext(tempfile.TemporaryDirectory())
        self.store = OperationsStore(local_path=Path(temp) / "operations.sqlite")
        self.store.initialize()
        with self.store.connection() as conn:
            for role in ("technician", "client"):
                conn.execute("INSERT INTO operations_users(id,name,role,created_at,updated_at) "
                             "VALUES (?,?,?,'','')", (role, role, role))

    def test_preferences_are_off_until_explicitly_enabled(self):
        save = self.store.technician_whatsapp
        self.assertFalse(save("technician")["enabled"])
        prefs = dict(phone="+52 (55) 1234-5678", authorized=False, enabled=True)
        with self.assertRaises(ValueError):
            save("technician", prefs)
        prefs["authorized"] = True
        saved = save("technician", prefs)
        self.assertTrue(saved["authorized_at"])
        self.assertEqual(saved["phone"], "525512345678")
        self.assertEqual(save("technician"), saved)
        paused = save("technician", dict(prefs, enabled=False))
        self.assertEqual(paused["authorized_at"], saved["authorized_at"])
        self.assertFalse(paused["enabled"])
        revoked = save("technician", dict(prefs, enabled=False, authorized=False))
        self.assertFalse(revoked["authorized_at"])
        self.assertIsNone(save("client", prefs))

    def test_invalid_input(self):
        for number, consent in [("bad", True), ("", True), ("12345", False)]:
            with self.assertRaises(ValueError):
                self.store.technician_whatsapp("technician", dict(phone=number, authorized=consent, enabled=False))
