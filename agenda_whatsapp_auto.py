"""Automatic owner-only Agenda pilot. No technician addresses or historical backfill."""
from datetime import date
import json
import os
import uuid

from agenda_whatsapp_test import enabled, send_owner_template


def active():
    return enabled() and os.getenv("HSC_WA_AGENDA_AUTO_OWNER") == "1"


def when(day, hour):
    return date.fromisoformat(day).strftime("%d/%m/%Y") + " · " + (hour or "Sin hora")


def enqueue_change(store, conn, previous, task, stamp):
    if not active():
        return
    status = task['status']
    old_status, old_day, old_hour = previous or (None, None, None)
    scheduled = ('Pendiente', 'En curso')
    if status in scheduled and old_status not in scheduled:
        name = 'hsc_aviso_agenda'
    elif status == 'Cancelada' and old_status in scheduled:
        name = 'hsc_actividad_cancelada'
    elif status in scheduled and old_status in scheduled and (
            old_day, old_hour) != (task['scheduled_date'], task['scheduled_time']):
        name = 'hsc_actividad_reprogramada'
    else:
        return
    p = store.placeholder
    client = conn.execute(f'SELECT name FROM operations_clients WHERE id={p}', (task['client_id'],)).fetchone()
    fields = [task['title'], (client[0] if client else task['client_id']) or 'Sin cliente']
    if name != 'hsc_aviso_agenda':
        fields.append(when(old_day, old_hour))
    if name != 'hsc_actividad_cancelada':
        fields.append(when(task['scheduled_date'], task['scheduled_time']))
    if name == 'hsc_aviso_agenda':
        names = []
        for uid in task['assigned_user_ids']:
            row = conn.execute(f'SELECT name FROM operations_users WHERE id={p}', (uid,)).fetchone()
            names.append(row[0] if row else 'Propietario' if uid == 'owner' else 'Responsable sin nombre')
        fields.append(', '.join(names) or 'Sin asignar')
    conn.execute(f'INSERT INTO operations_owner_wa(id,template,params,created_at) VALUES ({p},{p},{p},{p})',
                 (uuid.uuid4().hex, name, json.dumps(fields, ensure_ascii=False), stamp))


def drain(store, logger):
    if not active() or not store.enabled:
        return
    store.initialize()
    p = store.placeholder
    with store.connection() as conn:
        rows = conn.execute("SELECT id,template,params FROM operations_owner_wa "
                            "WHERE status='pending' ORDER BY created_at,id LIMIT 5").fetchall()
    for key, template, params in rows:
        # Commit the claim before networking; never replay an ambiguous delivery.
        with store.connection() as conn:
            claimed = conn.execute(f"UPDATE operations_owner_wa SET status='sending' WHERE id={p} "
                                   "AND status='pending'", (key,)).rowcount
        if not claimed:
            continue
        error, status = send_owner_template(template, json.loads(params))
        outcome = 'accepted' if status == 200 else 'unconfirmed'
        with store.connection() as conn:
            conn.execute(f'UPDATE operations_owner_wa SET status={p} WHERE id={p}', (outcome,key))
        if error:
            logger.warning("Aviso WhatsApp de Agenda no confirmado: %s (%s)", key, status)
