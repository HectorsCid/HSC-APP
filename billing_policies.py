"""Expediente comercial de pólizas, separado del CFDI y del registro de timbrado."""
import hashlib
import json
import re
import csv
import io
import time
from datetime import date, timedelta
from flask import Blueprint, current_app, jsonify, request, Response
from werkzeug.utils import secure_filename

bp = Blueprint("billing_policies", __name__, url_prefix="/api/facturacion/polizas")
MONTH = re.compile(r"[0-9]{4}-(?:0[1-9]|1[0-2])")
MAX_PDF = 8 * 1024 * 1024


class PolicyError(ValueError):
    pass


def annual_contract(key,name):
    return next((p for p in commercial() if p["key"]==key and p["name"]==name
                 and p["rfc"]=="VCM1401063I9" and p["branch"].strip().casefold()=="lote 86"),None)


def signature_contacts(key,name):
    rows=sql("SELECT signer,recipient FROM billing_policy_signers WHERE client_id=? AND policy=?",(key,name))
    return dict(signer=rows[0][0],recipient=rows[0][1]) if rows else dict(signer="",recipient="")


@bp.post("/<key>/firmante")
def configure_signer(key):
    from smtp_mailer import authorized_to_send,parse_recipients
    b=request.get_json() or {}
    name=b.get("policy","")
    if not annual_contract(key,name): raise PolicyError("Configura primero la póliza del Lote 86.")
    if sql("SELECT 1 FROM billing_contract_rules WHERE client_id=? AND policy=?",(key,name)):
        raise PolicyError("Abre Configurar esta póliza para actualizar los contactos.")
    if not authorized_to_send(b.get("send_key"),request.cookies.get("hsc_mail_trusted","")):
        return jsonify(ok=False,error="Se necesita la clave de envío para autorizar al firmante."),403
    try:
        signer=parse_recipients(b.get("signer"))
        recipient=parse_recipients(b.get("recipient"))
    except ValueError as exc: raise PolicyError(str(exc)) from exc
    if len(signer)!=1: raise PolicyError("Elige un solo firmante.")
    sql("INSERT INTO billing_policy_signers VALUES (?,?,?,?) ON CONFLICT(client_id,policy) DO UPDATE SET signer=excluded.signer,recipient=excluded.recipient",
        (key,name,signer[0],"; ".join(recipient)),write=True)
    return jsonify(ok=True)


@bp.post("/<key>/oc-anual")
def annual_order(key):
    name=request.form.get("policy","");year=request.form.get("year","")
    p=assigned_policy(key,client(key)["rfc"],name)
    if contract_rules(key,name).get("scope")!="year" or not re.fullmatch(r"20[0-9]{2}",year):raise PolicyError("Selecciona una póliza con OC anual y un año de servicio válido.")
    upload=request.files.get("file");data=read_pdf(upload)
    from cfdi_drive import backup_policy_file
    backup_policy_file(p,["Órdenes de compra",year],"OC-"+year+".pdf",data)
    sql("""INSERT INTO billing_policy_orders VALUES (?,?,?,?,?,?) ON CONFLICT(client_id,policy,period)
        DO UPDATE SET filename=excluded.filename,digest=excluded.digest,content=excluded.content""",
        (key,name,year,secure_filename(upload.filename) or "OC.pdf",hashlib.sha256(data).hexdigest(),data),write=True)
    return jsonify(ok=True)


@bp.get("/<key>/oc-anual")
def view_annual_order(key):
    name=request.args.get("policy","")
    year=request.args.get("year","")
    assigned_policy(key,client(key)["rfc"],name)
    if not re.fullmatch(r"20[0-9]{2}",year) or contract_rules(key,name).get("scope")!="year":
        raise PolicyError("Selecciona la póliza y el año de servicio.")
    rows=sql("SELECT content FROM billing_policy_orders WHERE client_id=? AND policy=? AND period=?",(key,name,year))
    if not rows:
        return jsonify(ok=False,error="No hay OC para ese año."),404
    return Response(bytes(rows[0][0]),mimetype="application/pdf",headers={
        "Cache-Control":"private, no-store","Content-Disposition":f'inline; filename="OC-{year}.pdf"',
        "X-Content-Type-Options":"nosniff","Content-Security-Policy":"sandbox"})


@bp.errorhandler(PolicyError)
def invalid(exc):
    return jsonify(ok=False, error=str(exc)), 400


def sql(query, params=(), *, write=False):
    store = current_app.extensions["operations_store"]
    if not store.enabled:
        raise PolicyError("No está conectada la base de Operaciones.")
    store.initialize()
    with store.connection() as conn:
        cursor = conn.execute(query.replace("?", store.placeholder), params)
        return [] if write else cursor.fetchall()


def clients(key=None):
    store = current_app.extensions["operations_store"]
    if not store.enabled:
        raise PolicyError("No está conectada la base de Operaciones.")
    rows = []
    configured=commercial()
    for c in store.list_clients(client_id=key):
        ident = current_app.extensions["policy_identity"](c)
        owned=[p for p in configured if p["key"]==c["id"] and p["rfc"]==ident["rfc"]]
        if c["policy_active"] or owned:
            rows.append(dict(id=c["id"], name=c["name"], rfc=ident["rfc"], photo=c["has_photo"], email=ident.get("email","")))
    for p in configured:
        if (not key or key==p["key"]) and not any(row["id"]==p["key"] for row in rows):
            rows.append(dict(id=p["key"], name=p["client"],rfc=p["rfc"],photo=False,email=""))
    return rows


def commercial():
    rows=current_app.extensions.get("commercial_policies",lambda:[])()
    return [dict(p,key=p["key"] or "fiscal-"+p["rfc"]) for p in rows if p["rfc"]]


def assigned_policy(key,rfc,name):
    match=[p for p in commercial() if p["key"]==key and p["rfc"]==rfc and p["name"]==name]
    if len(match)!=1:
        raise PolicyError("La póliza no está configurada para este cliente y lote.")
    return match[0]


def client(key):
    rows = clients(key)
    if not rows:
        raise PolicyError("El cliente no tiene una póliza activa.")
    return rows[0]


def rules(key):
    rows = sql("SELECT rules FROM billing_policy_rules WHERE client_id=?", (key,))
    return json.loads(rows[0][0]) if rows else {}


def contract_rules(key,name):
    rows=sql("SELECT rules FROM billing_contract_rules WHERE client_id=? AND policy=?",(key,name))
    if rows:
        return json.loads(rows[0][0])
    if annual_contract(key,name):
        return dict(previous=rules(key).get("previous",False),signed=True,oc=True,scope="year",
                    email=signature_contacts(key,name)["recipient"],automatic=[])
    if any(p["key"]==key and p["name"]==name for p in commercial()):
        return dict(scope="none",automatic=[],review=bool(rules(key)))
    return rules(key)  # Historial anterior sin contrato comercial.


@bp.post("/<key>/contract-rules")
def save_contract_rules(key):
    from smtp_mailer import authorized_to_send,parse_optional_recipients,parse_recipients
    b=request.get_json() or {};name=b.get("policy","")
    assigned_policy(key,client(key)["rfc"],name)
    scope=b.get("scope");special=annual_contract(key,name)
    if scope not in ("none","invoice","month","year"):raise PolicyError("Selecciona el alcance de la OC.")
    automatic=b.get("auto") is True
    signed=b.get("signed") is True
    if special and (scope!="year" or not signed or automatic):
        raise PolicyError("Esta póliza conserva OC anual, firma y entrega final manual.")
    signer=str(b.get("signer") or "").strip() if signed else ""
    if not signed and str(b.get("signer") or "").strip():raise PolicyError("Activa la firma o deja vacío el firmante.")
    if automatic or signer or special:
        if not authorized_to_send(b.get("send_key"),request.cookies.get("hsc_mail_trusted","")):
            return jsonify(ok=False,error="Se necesita la clave de envío."),403
    try:
        email="; ".join((parse_recipients if automatic or special else parse_optional_recipients)(b.get("email")))
        cc="; ".join(parse_optional_recipients(b.get("cc")))
        if signer and len(parse_recipients(signer))!=1:raise ValueError("Indica un solo firmante.")
        if special and not signer:raise ValueError("Indica el firmante.")
    except ValueError as exc:raise PolicyError(str(exc)) from exc
    cfg=dict(scope=scope,signed=signed,oc=scope!="none",email=email,cc=cc,signer=signer,
             previous=b.get("previous") is True,automatic=[name] if automatic else [],
             subject=str(b.get("subject") or "")[:4000],message=str(b.get("message") or "")[:4000])
    sql("INSERT INTO billing_contract_rules VALUES (?,?,?) ON CONFLICT(client_id,policy) DO UPDATE SET rules=excluded.rules",
        (key,name,json.dumps(cfg)),write=True)
    return jsonify(ok=True)


def invoices(c):
    from facturacion_bp import billing_client_groups
    if not c["rfc"]:
        return []
    groups, _ = billing_client_groups(customer_tax_id=c["rfc"])
    return [i for g in groups if g["rfc"] == c["rfc"] for i in g["invoices"]]


def link(inv, c, name, period, *, queue=True):
    if not name or len(name)>100 or not MONTH.fullmatch(period):
        raise PolicyError("Indica la póliza y el mes del servicio.")
    sql("""INSERT INTO billing_policy_invoices(invoice_id,client_id,rfc,policy,period) VALUES (?,?,?,?,?)
        ON CONFLICT(invoice_id) DO UPDATE SET policy=excluded.policy,period=excluded.period
        WHERE billing_policy_invoices.client_id=excluded.client_id AND billing_policy_invoices.rfc=excluded.rfc""",
        (inv,c["id"],c["rfc"],name,period),write=True)
    if not sql("SELECT 1 FROM billing_policy_invoices WHERE invoice_id=? AND client_id=? AND rfc=?", (inv,c["id"],c["rfc"])):
        raise PolicyError("Esta factura ya está vinculada a otro cliente.")
    if queue and not annual_contract(c["id"],name) and name in contract_rules(c["id"],name).get("automatic",[]):
        sql("""INSERT INTO billing_policy_mail(invoice_id,client_id,policy,state,due) VALUES (?,?,?,'waiting',0)
            ON CONFLICT(invoice_id) DO UPDATE SET client_id=excluded.client_id,policy=excluded.policy,state='waiting',due=0,note=''
            WHERE billing_policy_mail.state IN ('waiting','manual')""",(inv,c["id"],name),write=True)


def tag_template(inv, template, rfc, period, schedule_id=""):
    if schedule_id:
        from facturacion_bp import _read_invoice_schedules
        sch=next((s for s in _read_invoice_schedules() if s["id"]==schedule_id),None)
        if not sch or sch["template_id"]!=template:
            raise PolicyError("La programación no corresponde a esta plantilla.")
        if sch.get("policy_name"):
            p=assigned_policy(sch.get("policy_client"),rfc,sch["policy_name"])
            cfg=contract_rules(p["key"],p["name"])
            if cfg.get("previous"):
                period=(date.fromisoformat(period+"-01")-timedelta(days=1)).isoformat()[:7]
            link(inv,client(p["key"]),p["name"],period,queue=False)
            special=annual_contract(p["key"],p["name"])
            if cfg.get("signer") or (special and signature_contacts(p["key"],p["name"])["signer"]):
                sql("""INSERT INTO billing_policy_mail(invoice_id,client_id,policy,state,due,note)
                    VALUES (?,?,?,'sign_wait',0,'Por solicitar firma') ON CONFLICT(invoice_id) DO NOTHING""",(inv,p["key"],p["name"]),write=True)
            elif not special and p["name"] in cfg.get("automatic",[]):
                link(inv,client(p["key"]),p["name"],period,queue=True)
            return True
    # A legacy template is not a contract. Keep historical invoice links intact.
    return False


@bp.get("")
def index():
    from email_tracking import delivery_status, read_email_deliveries
    rows=clients()
    tracked={(c["id"],c["rfc"]):c for c in rows}
    deliveries=read_email_deliveries()
    contracts=commercial()
    for c in rows:
        c["policy_count"]=sum(p["key"]==c["id"] and p["rfc"]==c["rfc"] for p in contracts)
    for key,rfc,inv in sql("SELECT client_id,rfc,invoice_id FROM billing_policy_invoices"):
        c=tracked.get((key,rfc))
        if c is not None:
            c["history"]=True
            if not delivery_status("factura",inv,deliveries).get("sent"):
                c["unconfirmed"]=c.get("unconfirmed",0)+1
    return jsonify(ok=True, clients=[c for c in rows if c["policy_count"] or c.get("history")])


@bp.get("/<key>")
def detail(key):
    from facturacion_bp import _read_invoice_templates
    from email_tracking import delivery_status, read_email_deliveries
    c=client(key)
    links={i:(n,m) for i,n,m in sql("SELECT invoice_id,policy,period FROM billing_policy_invoices WHERE client_id=? AND rfc=?", (key,c["rfc"]))}
    sql("UPDATE billing_policy_mail SET state='uncertain',note='Verifica Enviados antes de reenviar.' WHERE client_id=? AND state='sending' AND due<?",
        (key,int(time.time())-1800),write=True)
    deliveries=read_email_deliveries()
    try:
        rows=invoices(c)
    except RuntimeError as exc:
        return jsonify(ok=False,error=str(exc)),503
    jobs={i:(s,n) for i,s,n in sql("SELECT invoice_id,state,note FROM billing_policy_mail WHERE client_id=?",(key,))}
    for row in rows:
        row["policy"],row["period"]=links.get(row["id"],("",""))
        row["email_delivery"]=delivery_status("factura", row["id"], deliveries)
        row["auto_state"],row["auto_note"]=jobs.get(row["id"],("",""))
    templates=[dict(id=t["id"],name=t["name"]) for t in _read_invoice_templates()
               if c["rfc"] and str((t.get("receiver") or {}).get("tax_id") or "").upper()==c["rfc"]]
    configured=[dict(p) for p in commercial() if p['key']==key and p['rfc']==c['rfc']]
    for p in configured:
        cfg=p["rules"]=contract_rules(key,p["name"])
        if annual_contract(key,p["name"]):
            p["signature"]=(dict(signer=cfg["signer"],recipient=cfg["email"]) if "signer" in cfg else signature_contacts(key,p["name"]))
        if cfg.get("scope")=="year":
            p["orders"]=dict(sql("SELECT period,filename FROM billing_policy_orders WHERE client_id=? AND policy=? AND length(period)=4",(key,p["name"])))
    return jsonify(ok=True,client=c,rules=rules(key),templates=templates,invoices=rows,configured=configured)


@bp.post("/<key>/rules")
def save_rules(key):
    from facturacion_bp import _read_invoice_templates
    c=client(key)
    if any(p["key"]==key and p["rfc"]==c["rfc"] for p in commercial()):
        raise PolicyError("Actualiza la pantalla y usa Configurar esta póliza. No se cambió ningún envío.")
    body=request.get_json() or {}
    ids=body.get("templates") or []
    templates={t["id"]:t["name"] for t in _read_invoice_templates() if t["id"] in ids and c["rfc"] and (t.get("receiver") or {}).get("tax_id","").upper()==c["rfc"]}
    if set(templates)!=set(ids):
        raise PolicyError("Revisa las plantillas seleccionadas.")
    for other, raw in sql("SELECT client_id,rules FROM billing_policy_rules"):
        if other!=key and set(templates).intersection(json.loads(raw).get("templates",{})):
            raise PolicyError("Una plantilla ya está asignada a otra póliza.")
    cfg={k:str(body.get(k) or "").strip()[:4000] for k in ("email","cc","subject","message")}
    cfg.update({k:body.get(k) is True for k in ("signed","oc","previous")},templates=templates)
    names=set(templates.values())|{row[0] for row in sql("SELECT DISTINCT policy FROM billing_policy_invoices WHERE client_id=?",(key,))}
    auto=body.get("automatic") or []
    names.update(p['name'] for p in commercial() if p['key']==key and p['rfc']==c['rfc'])
    if not isinstance(auto,list) or any(not isinstance(n,str) or n not in names for n in auto):
        raise PolicyError("Selecciona una póliza válida para el envío automático.")
    if auto:
        from smtp_mailer import authorized_to_send,parse_recipients,parse_optional_recipients
        if not authorized_to_send(body.get("send_key"), request.cookies.get("hsc_mail_trusted","")):
            return jsonify(ok=False,error="Necesitas la clave de envío para autorizar el correo automático."),403
        try:
            parse_recipients(cfg["email"] or c["email"])
            parse_optional_recipients(cfg["cc"])
        except ValueError as exc:
            raise PolicyError(str(exc)) from exc
    cfg["automatic"]=sorted(set(auto))
    sql("INSERT INTO billing_policy_rules VALUES (?,?) ON CONFLICT(client_id) DO UPDATE SET rules=excluded.rules",
        (key,json.dumps(cfg)),write=True)
    for (name,) in sql("SELECT DISTINCT policy FROM billing_policy_mail WHERE client_id=? AND state='waiting'",(key,)):
        enabled=name in auto
        sql("UPDATE billing_policy_mail SET state=?,due=0,note=? WHERE client_id=? AND policy=? AND state='waiting'",
            ("waiting" if enabled else "manual","" if enabled else "Envío manual",key,name),write=True)
    return jsonify(ok=True)


@bp.post("/<key>/link")
def manual_link(key):
    c=client(key)
    b=request.get_json() or {}
    inv=b.get("id")
    if not any(i["id"]==inv for i in invoices(c)):
        raise PolicyError("La factura no corresponde al RFC de este cliente.")
    if b.get("unlink") is not True:
        name=str(b.get("policy") or "").strip()
        if not sql("SELECT 1 FROM billing_policy_invoices WHERE client_id=? AND rfc=? AND invoice_id=? AND policy=?", (key,c['rfc'],inv,name)):
            assigned_policy(key,c['rfc'],name)
    if sql("SELECT 1 FROM billing_policy_mail WHERE invoice_id=? AND state IN ('sending','sign_sending','final_sending')",(inv,)):
        raise PolicyError("El correo está en proceso. Espera antes de editar el vínculo.")
    sql("UPDATE billing_policy_mail SET state='manual',note='Envío manual' WHERE invoice_id=? AND client_id=? AND state IN ('waiting','sign_wait')",(inv,key),write=True)
    if b.get("unlink") is True:
        sql("DELETE FROM billing_policy_invoices WHERE client_id=? AND invoice_id=?", (key,inv),write=True)
    else:
        link(inv,c,str(b.get("policy") or "").strip(),str(b.get("period") or ""),queue=b.get("queue") is True)
    return jsonify(ok=True)


def context(key, inv):
    c=client(key)
    rows=sql("SELECT policy,period FROM billing_policy_invoices WHERE invoice_id=? AND client_id=? AND rfc=?",(inv,key,c["rfc"]))
    if not rows:
        raise PolicyError("La factura ya no está vinculada a esta póliza.")
    return c, *rows[0]


def read_pdf(upload):
    if not upload:
        raise PolicyError("Selecciona un PDF.")
    data=upload.stream.read(MAX_PDF+1)
    if len(data)>MAX_PDF or not data.startswith(b"%PDF-"):
        raise PolicyError("Selecciona un PDF válido de hasta 8 MB.")
    return data


@bp.post("/<key>/<inv>/oc")
def save_order(key,inv):
    _,name,period=context(key,inv)
    upload=request.files.get("file")
    data=read_pdf(upload)
    scope=request.form.get("scope","invoice")
    configured=contract_rules(key,name).get("scope")
    if configured and configured!=scope:raise PolicyError("La OC no corresponde al alcance configurado en la póliza.")
    if scope=="year": period=period[:4]
    elif scope=="invoice": period="invoice:"+inv
    elif scope!="month": raise PolicyError("Alcance de OC no válido.")
    sql("""INSERT INTO billing_policy_orders VALUES (?,?,?,?,?,?) ON CONFLICT(client_id,policy,period)
        DO UPDATE SET filename=excluded.filename,digest=excluded.digest,content=excluded.content""",
        (key,name,period,secure_filename(upload.filename) or "OC.pdf",hashlib.sha256(data).hexdigest(),data),write=True)
    sql("UPDATE billing_policy_mail SET due=0 WHERE client_id=? AND policy=? AND state='waiting'",(key,name),write=True)
    return jsonify(ok=True)


@bp.post("/<key>/<inv>/signed")
def save_signed(key,inv):
    _,name,period=context(key,inv)
    u=request.files.get("file")
    content=read_pdf(u)
    p=annual_contract(key,name)
    if p:
        from cfdi_drive import backup_policy_file
        backup_policy_file(p,[period,"Firmadas"],secure_filename(inv)+"-firmada.pdf",content)
    sql("""INSERT INTO billing_policy_signed VALUES (?,?,?,?) ON CONFLICT(invoice_id)
        DO UPDATE SET filename=excluded.filename,content=excluded.content WHERE billing_policy_signed.client_id=excluded.client_id""",
        (inv,key,secure_filename(u.filename) or "Firmada.pdf",content),write=True)
    sql("UPDATE billing_policy_mail SET due=0 WHERE invoice_id=? AND state='waiting'",(inv,),write=True)
    return jsonify(ok=True)


@bp.get("/<key>/relacion.csv")
def export_relation(key):
    from email_tracking import read_email_deliveries,delivery_status
    c=client(key)
    first,last=request.args.get("desde",""),request.args.get("hasta","")
    if not MONTH.fullmatch(first) or not MONTH.fullmatch(last) or first>last or first.startswith("0000"):
        raise PolicyError("Selecciona un periodo válido.")
    def idx(v): return int(v[:4])*12+int(v[5:])-1
    if idx(last)-idx(first)>=120: raise PolicyError("Selecciona hasta diez años.")
    links=sql("SELECT invoice_id,policy,period FROM billing_policy_invoices WHERE client_id=? AND rfc=? AND period BETWEEN ? AND ? ORDER BY period,policy",(key,c["rfc"],first,last))
    selected=request.args.get("poliza","")
    if selected:
        known=any(p["key"]==key and p["rfc"]==c["rfc"] and p["name"]==selected for p in commercial())
        if not known and not sql("SELECT 1 FROM billing_policy_invoices WHERE client_id=? AND rfc=? AND policy=? LIMIT 1",(key,c["rfc"],selected)):
            raise PolicyError("La póliza no corresponde al cliente.")
        links=[link for link in links if link[1]==selected]
    docs={r["id"]:r for r in invoices(c)} if links else {}
    if any(i not in docs for i,_,_ in links): raise PolicyError("El historial aún no confirma todas las facturas vinculadas. Actualízalo antes de descargar.")
    names=sorted({n for _,n,_ in links}|
                 {p["name"] for p in commercial() if p["key"]==key and p["rfc"]==c["rfc"]}) or [""]
    groups={}
    if selected: names=[selected]
    for i,n,m in links: groups.setdefault((m,n),[]).append(docs[i])
    statuses=read_email_deliveries() if links else {}
    out=io.StringIO()
    writer=csv.writer(out)
    def row(*values):
        writer.writerow(["'"+str(v) if str(v).lstrip().startswith(("=","+","-","@")) else v for v in values])
    row("Cliente","Mes del servicio","Póliza","Fecha de emisión","Folio interno","Folio fiscal","Estado","Último envío registrado")
    for ix in range(idx(first),idx(last)+1):
        m=f"{ix//12:04d}-{ix%12+1:02d}"
        for n in names:
            covered=False
            for d in sorted(groups.get((m,n),[]),key=lambda d:(d.get("date") or "",str(d.get("folio") or ""))):
                delivery=delivery_status("factura",d["id"],statuses)
                invalid=d.get("cancellation_status") in ("pending","canceled") or d.get("active") is False
                covered|=not invalid
                state=(d.get("status_label") or "Cancelación") if invalid else ("Enviada" if delivery["sent"] else "Sin envío registrado")
                row(c["name"],m,n,(d.get("date") or "")[:10],d.get("folio"),d.get("uuid"),state,delivery["last_sent_at"])
            if not covered: row(c["name"],m,n,"","","","Pendiente · sin factura vigente vinculada","")
    filename=secure_filename(f"Relacion-{c['name']}-{first}-{last}.csv")
    return Response("\ufeff"+out.getvalue(),content_type="text/csv; charset=utf-8",headers={"Content-Disposition":f'attachment; filename="{filename}"',"Cache-Control":"no-store"})


def packet(key,inv,download=False):
    from facturacion_bp import _invoice_pdf_metadata, list_invoice_support_documents, download_invoice_support_documents
    c,name,month=context(key,inv)
    cfg=contract_rules(key,name)
    if cfg.get("review"):raise PolicyError("Confirma los requisitos y destinatarios en Configurar esta póliza antes de preparar su envío.")
    special=annual_contract(key,name)
    info=dict(scope=cfg.get("scope"),email=cfg.get("email","") if "scope" in cfg else cfg.get("email") or c["email"],cc=cfg.get("cc",""),subject=cfg.get("subject",""),message=cfg.get("message",""),
              policy=name,period=month,signed=cfg.get("signed",False),required=cfg.get("oc",False),oc="")
    cols="filename,digest,period"+(",content" if download else "")
    rows=sql(f"SELECT {cols} FROM billing_policy_orders WHERE client_id=? AND policy=? AND period IN (?,?,?) ORDER BY period DESC",(key,name,"invoice:"+inv,month,month[:4]))
    scope=cfg.get("scope")
    if scope:
        period_key={"invoice":"invoice:"+inv,"month":month,"year":month[:4]}.get(scope)
        rows=[row for row in rows if row[2]==period_key]
    extra=[]
    marker=""
    if special:
        rows=[row for row in rows if row[2]==month[:4]]
        signed=sql("SELECT filename,content FROM billing_policy_signed WHERE client_id=? AND invoice_id=?",(key,inv))
        info.update(annual=True,required=True,signed=True,email=cfg.get("email",""),cc="",signed_file=signed[0][0] if signed else "",signed_digest=hashlib.sha256(bytes(signed[0][1])).hexdigest() if signed else "")
    elif not scope and (not rows or rows[0][2] != "invoice:"+inv):
        meta=_invoice_pdf_metadata(inv)
        folder=meta.get("drive_folder_name") or meta.get("internal_folio")
        if folder and meta.get("client_name"):
            docs=[d for d in list_invoice_support_documents(meta["client_name"],folder)
                  if (d.get("appProperties") or {}).get("hscCategory")=="orden_compra"]
            if len(docs)==1:
                doc=docs[0]; info["oc"]=doc["name"]; marker=doc["id"]
                if download:
                    extra=download_invoice_support_documents(meta["client_name"],folder,[marker])
                    if len(extra)!=1: raise PolicyError("No se pudo recuperar la OC de esta factura.")
            elif len(docs)>1:
                info["required"]=True
                info["warning"]="Hay varias OC en el expediente. Vincula la correcta solo a esta factura antes de enviar."
    if rows and not info["oc"] and not info.get("warning"):
        row=rows[0]
        info["oc"]=row[0]; marker=row[1]
        if download: extra=[dict(data=bytes(row[3]),filename=row[0],content_type="application/pdf")]
    if special and download and signed:
        extra.append(dict(data=bytes(signed[0][1]),filename=signed[0][0],content_type="application/pdf"))
    info["token"]=hashlib.sha256(json.dumps([key,inv,info,marker],sort_keys=True).encode()).hexdigest()
    return info,extra


@bp.get("/<key>/<inv>/packet")
def prepare(key,inv):
    info,_=packet(key,inv)
    return jsonify(ok=True,packet=info)


def claim(query,params):
    store=current_app.extensions["operations_store"]
    with store.connection() as conn:
        return conn.execute(query.replace("?",store.placeholder),params).rowcount==1


def current_invoice(inv,rfc):
    import facturacion_bp as billing
    doc=billing._facturama_invoice_row(billing._fm_request("GET",f"/api/cfdi/{inv}",params={"type":"issued"}))
    if doc["id"]!=inv or doc["customer_tax_id"]!=rfc or doc["type"]!="I" or doc["cancellation_status"]!="active":
        raise PolicyError("Revisa el RFC y la vigencia de la factura.")
    xml=billing._decode_facturama_file(billing._fm_request("GET",f"/Cfdi/xml/issued/{inv}"))
    pdf=billing._facturama_printable_pdf(xml,inv)
    if not xml or not pdf:raise PolicyError("No se recuperaron los documentos de la factura.")
    return doc["folio"] or doc["uuid"],pdf,xml


@bp.post("/<key>/<inv>/solicitar-firma")
def request_signature(key,inv):
    from smtp_mailer import authorized_to_send
    b=request.get_json() or {}
    if not authorized_to_send(b.get("send_key"),request.cookies.get("hsc_mail_trusted","")):
        return jsonify(ok=False,error="Necesitas la clave de envío."),403
    _,name,_=context(key,inv)
    cfg=contract_rules(key,name)
    if not annual_contract(key,name) or not (cfg.get("signer") or signature_contacts(key,name)["signer"]):
        raise PolicyError("Configura primero el firmante del Lote 86.")
    if not claim("""INSERT INTO billing_policy_mail(invoice_id,client_id,policy,state,due,note)
        VALUES (?,?,?,'sign_wait',0,'Por solicitar firma') ON CONFLICT(invoice_id) DO UPDATE SET
        policy=excluded.policy,state='sign_wait',due=0,note='Por solicitar firma'
        WHERE billing_policy_mail.state='manual' AND billing_policy_mail.client_id=excluded.client_id""",(inv,key,name)):
        raise PolicyError("Ya hay una solicitud o entrega registrada. No se duplicó el correo.")
    return jsonify(ok=True)


def signature_job():
    from smtp_mailer import send_email_with_attachments
    now=int(time.time())
    rows=sql("SELECT invoice_id,client_id,policy FROM billing_policy_mail WHERE state='sign_wait' AND due<=? ORDER BY due LIMIT 1",(now,))
    if not rows:return
    inv,key,name=rows[0]
    if not claim("UPDATE billing_policy_mail SET due=? WHERE invoice_id=? AND state='sign_wait' AND due<=?",(now+900,inv,now)):return
    try:
        c,actual,period=context(key,inv)
        cfg=contract_rules(key,name)
        signer=cfg.get("signer") or (signature_contacts(key,name)["signer"] if annual_contract(key,name) else "")
        if actual!=name or not signer:
            raise PolicyError("Revisa la póliza y el firmante.")
        folio,pdf,_=current_invoice(inv,c["rfc"])
    except Exception:
        sql("UPDATE billing_policy_mail SET note='No se pudo preparar la solicitud de firma',due=? WHERE invoice_id=? AND state='sign_wait'",(now+1800,inv),write=True)
        return
    if not claim("UPDATE billing_policy_mail SET state='sign_sending',note='Solicitud en proceso; verifica Enviados antes de repetir' WHERE invoice_id=? AND state='sign_wait' AND due=?",(inv,now+900)):return
    try:
        send_email_with_attachments(recipient=signer,subject=f"Solicitud de firma · Factura {folio} · {name}",
            body=f"Buen día, adjunto la factura {folio} del servicio de {period}. Por favor, devuélvela firmada. Gracias.",
            attachments=[dict(filename=f"Factura-{folio}.pdf",content_type="application/pdf",data=pdf)])
        state,note=("waiting" if name in cfg.get("automatic",[]) else "sign_sent"),"Esperando factura firmada"
    except Exception:
        state,note="sign_uncertain","Solicitud sin confirmar. Revisa el correo enviado."
    sql("UPDATE billing_policy_mail SET state=?,note=?,due=0 WHERE invoice_id=? AND state='sign_sending'",(state,note,inv),write=True)


@bp.post("/<key>/<inv>/expediente")
def final_packet(key,inv):
    import facturacion_bp as billing
    from email_tracking import record_email_delivery
    b=request.get_json() or {}
    if not billing.authorized_to_send(b.get("send_key"),request.cookies.get("hsc_mail_trusted","")):
        return jsonify(ok=False,error="Necesitas la clave de envío."),403
    info,extras=packet(key,inv,download=True)
    if not info.get("annual") or not info["email"] or len(extras)!=2 or info["token"]!=b.get("token"):
        raise PolicyError("Falta la OC anual, la firmada o el destinatario final, o el expediente cambió.")
    if sum(len(a["data"]) for a in extras)>15*1024*1024:raise PolicyError("Los adjuntos superan 15 MB.")
    c,name,period=context(key,inv)
    folio,pdf,xml=current_invoice(inv,c["rfc"])
    sql("INSERT INTO billing_policy_mail(invoice_id,client_id,policy,state,due) VALUES (?,?,?,'manual',0) ON CONFLICT(invoice_id) DO NOTHING",(inv,key,name),write=True)
    if not claim("""UPDATE billing_policy_mail SET state='final_sending',note='Envío final en proceso'
        WHERE invoice_id=? AND client_id=? AND policy=? AND state IN ('manual','sign_sent','sign_wait','sign_uncertain','waiting')""",(inv,key,name)):
        raise PolicyError("Ya existe un envío final o un envío en proceso. Verifica su estado.")
    try:
        sent=billing.send_cfdi_email(recipient=info["email"],cc="",subject=f"Factura {folio} · {name} · {period}",
            body=f"Buen día, adjunto el expediente completo de la factura {folio} correspondiente a {period}.",
            folio=folio,pdf_bytes=pdf,xml_bytes=xml,extra_attachments=extras)
        record_email_delivery("factura",inv,recipients=sent.get("recipients"),folio=folio,message_id=sent.get("message_id"))
    except Exception:
        sql("UPDATE billing_policy_mail SET state='final_uncertain',note='Verifica Enviados antes de repetir' WHERE invoice_id=?",(inv,),write=True)
        raise PolicyError("El envío final no quedó confirmado. Revisa Enviados.")
    sql("UPDATE billing_policy_mail SET state='final_sent',note='Expediente enviado' WHERE invoice_id=?",(inv,),write=True)
    return jsonify(ok=True)


def deliver_ready():
    """Una consulta indexada en reposo; como máximo una preparación por ciclo."""
    import facturacion_bp as billing
    from email_tracking import delivery_status,record_email_delivery,email_thread_headers
    now=int(time.time())
    signature_job()
    candidates=sql("SELECT invoice_id,client_id,policy,due FROM billing_policy_mail WHERE state='waiting' AND due<=? ORDER BY due,invoice_id LIMIT 1",(now,))
    if not candidates:return
    inv,key,name,old=candidates[0]
    lease=now+900
    def update(stmt,params):
        store=current_app.extensions["operations_store"]
        with store.connection() as conn:
            return conn.execute(stmt.replace("?",store.placeholder),params).rowcount==1
    if not update("UPDATE billing_policy_mail SET due=? WHERE invoice_id=? AND due=? AND state='waiting'",(lease,inv,old)):return
    def end(state,note,delay=0):
        return update("UPDATE billing_policy_mail SET state=?,note=?,due=? WHERE invoice_id=? AND due=? AND state='waiting'",
                      (state,note,now+delay,inv,lease))
    try:
        c,policy,period=context(key,inv)
        cfg=contract_rules(key,name)
        if annual_contract(key,policy) or policy!=name or name not in cfg.get("automatic",[]):return end("manual","Envío manual")
        if delivery_status("factura",inv)["sent"]:return end("sent","Ya enviada")
        scheduled=current_app.extensions.get("scheduled_email_queue")
        if scheduled and any(j.get("state") in ("pending","sending","sent","uncertain") for j in scheduled.list("factura",inv)):
            return end("manual","Hay otro envío programado o previo. Revisa su estado.")
        if cfg.get("signed") and not sql("SELECT 1 FROM billing_policy_signed WHERE invoice_id=? AND client_id=?",(inv,key)):
            return end("waiting","Falta la factura firmada",86400)
        info,extras=packet(key,inv,download=True)
        if info["required"] and not info["oc"]:return end("waiting","Falta vincular la OC correcta",3600)
        if info["signed"]:
            files=sql("SELECT filename,content FROM billing_policy_signed WHERE invoice_id=? AND client_id=?",(inv,key))
            if not files:return end("waiting","Falta la factura firmada",86400)
            extras.append(dict(filename=files[0][0],data=bytes(files[0][1]),content_type="application/pdf"))
        if sum(len(a["data"]) for a in extras)>15*1024*1024:return end("manual","Los adjuntos superan 15 MB. Revisa el envío.")
        doc=billing._facturama_invoice_row(billing._fm_request("GET",f"/api/cfdi/{inv}",params={"type":"issued"}))
        if doc["id"]!=inv or not c["rfc"] or doc["customer_tax_id"]!=c["rfc"] or doc["type"]!="I" or doc["cancellation_status"]!="active":
            return end("manual","Verifica el RFC y la vigencia de la factura.")
        xml=billing._decode_facturama_file(billing._fm_request("GET",f"/Cfdi/xml/issued/{inv}"))
        pdf=billing._facturama_printable_pdf(xml,inv)
        if not xml or not pdf:raise PolicyError("Faltan PDF o XML")
        folio=doc["folio"] or doc["uuid"]
        def fill(s):return s.replace("{folio}",folio).replace("{poliza}",name).replace("{periodo}",period)
        fields=dict(recipient=info["email"],cc=info["cc"],subject=fill(info["subject"] or "Factura {folio} · {poliza} · {periodo}"),
                    body=fill(info["message"] or "Buen día, adjunto la factura de {poliza} correspondiente a {periodo}."),
                    folio=folio,pdf_bytes=pdf,xml_bytes=xml,extra_attachments=extras,**email_thread_headers("factura",inv))
        if delivery_status("factura",inv)["sent"]:return end("sent","Ya enviada")
        if not end("sending","Procesando envío; verificar antes de reenviar."):return
    except Exception:
        current_app.logger.exception("No se pudo preparar el correo de póliza %s",inv)
        end("waiting","No se pudo preparar el expediente. Se reintentará.",1800)
        return
    try:
        result=billing.send_cfdi_email(**fields)
        record_email_delivery("factura",inv,recipients=result.get("recipients"),cc=result.get("cc"),folio=folio,message_id=result.get("message_id"))
        state,note="sent","Enviada"
    except Exception:
        current_app.logger.exception("Envío de póliza sin confirmación: %s",inv)
        state,note="uncertain","No se confirmó el envío. Revisa Enviados antes de reenviar."
    sql("UPDATE billing_policy_mail SET state=?,note=? WHERE invoice_id=? AND state='sending'",(state,note,inv),write=True)
