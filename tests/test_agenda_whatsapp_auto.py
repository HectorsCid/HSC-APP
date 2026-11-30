import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

from agenda_whatsapp_auto import drain
from operaciones_store import OperationsStore


class AutomaticAgendaTests(unittest.TestCase):
    def setUp(self):
        temp = self.enterContext(tempfile.TemporaryDirectory())
        self.store = OperationsStore(local_path=Path(temp)/'ops.sqlite')
        self.enterContext(patch.dict(os.environ, {
            'HSC_WA_AGENDA_AUTO_OWNER':'1', 'HSC_WA_TEST_ENABLED':'1',
            'HSC_WA_TEST_PHONE_ID':'1234', 'HSC_WA_TEST_OWNER_NUMBER':'15550101000',
            'HSC_WA_TEST_TOKEN':'test'}))
        self.post = self.enterContext(patch('agenda_whatsapp_test.requests.post'))
        self.post.return_value.status_code = 200
        self.post.return_value.json.return_value = {'messages':[{'id':'test'}]}
        self.data = dict(id='visit',title='Visita',scheduled_date='2026-12-02',
                         scheduled_time='10:00',assigned_user_ids=['owner'])

    def save(self, **changes):
        self.data.update(changes)
        self.store.save_task(self.data)

    def test_only_semantic_transitions_and_owner(self):
        self.save(status='Solicitada')
        self.save(status='Pendiente')
        self.save(details='Otra nota')
        self.save(scheduled_date='2026-12-04')
        self.save(scheduled_time='12:30')
        self.save(status='Cancelada')
        self.save()
        self.post.assert_not_called()
        drain(self.store, Mock())
        drain(self.store, Mock())
        payloads = [c.kwargs['json'] for c in self.post.call_args_list]
        self.assertEqual({p['to'] for p in payloads}, {'15550101000'})
        self.assertEqual([p['template']['name'] for p in payloads],
                         ['hsc_aviso_agenda','hsc_actividad_reprogramada','hsc_actividad_reprogramada','hsc_actividad_cancelada'])
        values = [[v['text'] for v in p['template']['components'][0]['parameters']] for p in payloads]
        self.assertEqual(values[1][-2:], ['02/12/2026 · 10:00','04/12/2026 · 10:00'])
        self.assertEqual(values[2][-2:], ['04/12/2026 · 10:00','04/12/2026 · 12:30'])
        self.assertEqual(values[3], ['Visita','Sin cliente','04/12/2026 · 12:30'])

    def test_no_backfill_or_retry_after_ambiguous_result(self):
        with patch.dict(os.environ, {'HSC_WA_AGENDA_AUTO_OWNER':'0'}):
            self.save()
        self.save(details='Sin cambio de horario')
        drain(self.store, Mock())
        self.post.assert_not_called()
        self.save(id='other')
        self.post.return_value.status_code = 502
        drain(self.store, Mock())
        drain(self.store, Mock())
        self.post.assert_called_once()
