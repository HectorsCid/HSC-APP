/* Seguimiento de pólizas. No timbra ni envía al abrir una factura. */
window.HscPolicies=(()=>{
  const list=document.querySelector('#policyClients'),detail=document.querySelector('#policyDetail'),mail=document.querySelector('#policyMail');
  const base='/api/facturacion/polizas', enc=encodeURIComponent;
  const e=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let directory=null,key='',model=null,seq=0,view=0,selected='',year='';
  async function api(url,opts){
    const res=await fetch(url,opts);const d=await res.json().catch(()=>({}));
    if(!res.ok||!d.ok)throw Error(d.error||'No se pudo consultar el expediente. Intenta nuevamente.');
    return d;
  }
  const post=(url,body)=>api(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const path=()=>base+'/'+enc(key);
  function formError(form,message){
    let note=form.querySelector('[data-form-error]');
    if(!note){note=document.createElement('p');note.dataset.formError='';note.setAttribute('role','alert');form.append(note);}
    note.textContent=message;
  }
  const text=(host,msg)=>{host.textContent=msg;};
  function cards(){
    const q=document.querySelector('#q').value.trim().toLowerCase();
    const rows=directory.filter(c=>[c.name,c.rfc].join(' ').toLowerCase().includes(q));
    list.innerHTML=rows.map(c=>`<button class="policy-tile" data-key="${e(c.id)}">
      <span class="policy-logo">${c.photo?`<img loading="lazy" alt="" width="48" height="48" src="/api/operaciones/photo/client/${enc(c.id)}">`:e(c.name.slice(0,2).toUpperCase())}</span><strong>${e(c.name)}</strong><small>${c.policy_count?e(c.policy_count)+' póliza(s) por lote':'Historial de facturas'}${c.unconfirmed?' · '+e(c.unconfirmed)+' sin envío registrado':''}</small></button>`).join('')||(q?'Sin coincidencias.':'Todavía no hay pólizas. Crea la primera en Editar cliente → Configurar lote.');
    list.querySelectorAll('[data-key]').forEach(b=>b.onclick=()=>open(b.dataset.key));
    if(key&&!rows.some(c=>c.id===key))back();
  }
  function back(){++seq;key='';model=null;selected='';year='';list.hidden=false;detail.hidden=true;detail.replaceChildren();document.querySelector('#policyBack').hidden=true;}
  document.querySelector('#policyBack').onclick=()=>{const id=key;back();[...list.querySelectorAll('[data-key]')].find(b=>b.dataset.key===id)?.focus();};
  let requested=null;
  async function show(force=false){
    const n=++view;
    try{
      if(!directory||force){text(list,'Cargando clientes…');const d=await api(base);if(n!==view)return;directory=d.clients;}
      const previous=key;cards();
      if(requested){const target=requested;requested=null;
        if(!directory.some(c=>c.id===target.id)){text(list,'Este cliente no tiene una póliza disponible.');return;}
        await open(target.id,target);
      }else if(force&&key&&previous===key)await open(key);
    }catch(err){text(list,err.message);}
  }
  async function open(id,contract){
    if(key!==id){selected='';year='';}
    key=id;model=null;const n=++seq;list.hidden=true;detail.hidden=false;document.querySelector('#policyBack').hidden=false;text(detail,'Consultando facturas…');
    try{const d=await api(path());if(n!==seq)return;
      if(contract){const matches=(d.configured||[]).filter(p=>p.name===contract.name);
        if(matches.length!==1||matches[0].branch!==contract.branch)throw Error('Esta póliza ya no está configurada en ese lote. Regresa a Clientes para elegirla.');
        selected=contract.name;
      }
      model=d;render();
      if(contract?.rules)detail.querySelector('#sheet-rules')?.showModal();}
    catch(err){if(n===seq)text(detail,err.message);}
  }
  const field=(label,name,value='',type='text')=>`<label>${label}<input class="cm-input" type="${type}" name="${name}" value="${e(value)}"></label>`;
  const check=(label,name,v)=>`<label><input type="checkbox" name="${name}" ${v?'checked':''}> ${label}</label>`;
  const delivery=i=>i.email_delivery?.sent?'Enviada · '+(i.email_delivery.last_sent_at||'').slice(0,10):'Por enviar';
  function render(){
    const {client:c,invoices:all}=model;
    const other=all.filter(i=>!i.policy);
    const configured=model.configured||[];
    const names=[...new Set([...configured.map(p=>p.name),...all.map(i=>i.policy).filter(Boolean)])];
    const branch=n=>configured.find(p=>p.name===n)?.branch||'Historial sin lote asignado';
    if(!names.includes(selected))selected=names.length===1?names[0]:'';
    if(!selected){
      detail.innerHTML=`<h2>${e(c.name)}</h2><h3>${names.length?'Elige una póliza':'Sin pólizas disponibles'}</h3><div class="policy-options">${names.map(n=>`<button class="policy-tile" data-pick="${e(n)}"><strong>${e(n)}</strong><small>${e(branch(n))}</small></button>`).join('')}</div>`;
      detail.querySelectorAll('[data-pick]').forEach(b=>b.onclick=()=>{selected=b.dataset.pick;year='';render();});
      return;
    }
    const policy=all.filter(i=>i.policy===selected), periods=policy.map(i=>i.period).filter(Boolean).sort();
    const parts=new Intl.DateTimeFormat('en',{timeZone:'America/Mexico_City',year:'numeric',month:'2-digit'}).formatToParts(new Date());
    const now=k=>parts.find(p=>p.type===k).value,month=now('year')+'-'+now('month');
    if(!year)year=now('year');
    const first=periods[0]||month,years=[];
    const contract=configured.find(p=>p.name===selected),r=contract?.rules||{},annual=contract?.signature?contract:null,yearly=r.scope==="year";
    for(let y=Math.min(+first.slice(0,4),+now('year'));y<=Math.max(+(periods.at(-1)||month).slice(0,4),+now('year'));y++)years.push(String(y));
    const months=['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
    const timeline=months.map((label,index)=>{
      const period=year+'-'+String(index+1).padStart(2,'0');
      if(period<first)return null;
      const docs=policy.filter(i=>i.period===period);
      const valid=docs.filter(i=>!invoiceLifecycle(i).blocksPayment);
      const missing=!valid.length&&period>=first&&period<=month;
      const state=valid.length?(annual?[...new Set(valid.map(i=>i.auto_note||(i.email_delivery?.sent?'Envío anterior registrado':'Sin envío registrado')))].join(' · '):valid.every(i=>i.email_delivery?.sent)?'Enviada':'Sin envío registrado'):missing?'Sin factura vigente vinculada':period>month?'Próximo':'Sin historial';
      const line=`<strong>${label}</strong><span>${valid.map(i=>'Factura '+e(i.folio||i.uuid)).join(' · ')}</span><small>${e(state)}</small>`;
      return {label,missing,html:docs.length?`<details class="policy-month"><summary>${line}</summary>${docs.map(row).join('')}</details>`:`<div class="policy-month ${missing?'policy-gap':''}">${line}</div>`};
    }).filter(Boolean);
    const gaps=timeline.filter(m=>m.missing).map(m=>m.label);
    function row(i){
      const canceled=invoiceLifecycle(i).blocksPayment;
      return `<div class="balance-pending-row"><div><strong>${e(i.policy?i.period+' · '+i.policy:'Factura '+i.folio)}</strong><small>Folio ${e(i.folio)} · ${e((i.date||'').slice(0,10))} · ${e(canceled?invoiceLifecycle(i).label:i.email_delivery?.sent?delivery(i):i.auto_note||(i.auto_state==='waiting'?'Automático pendiente':delivery(i)))}</small></div>
        <strong>${e(moneyMx(i.total))}</strong><div class="actions">
        ${i.policy&&!canceled?`<button class="btn btn-primary" data-mail="${e(i.id)}">${i.email_delivery?.sent?'Revisar envío':'Preparar envío'}</button>`:''}
        <a class="btn" href="/api/invoices/${enc(i.id)}/pdf" target="_blank">PDF</a>
        <button class="btn" data-link="${e(i.id)}">${i.policy?'Editar vínculo':'Vincular a póliza'}</button></div></div>`;
    }
    const actions=[
      ...(yearly?[['order','Orden de compra',year+' · '+(contract.orders?.[year]?'Cargada':'Falta cargar'),'▤']]:[]),
      ['relation','Descargar relación','Por periodo · Excel','↓'],['other','Otras facturas',other.length+' sin póliza','▦'],
      ...(contract?[['rules','Configurar esta póliza',r.review?'Revisar reglas anteriores':'OC, firma y destinatarios','⚙']]:[])
    ];
    const panel=id=>`<dialog class="policy-sheet" id="sheet-${id}" aria-labelledby="title-${id}"><header><h3 id="title-${id}">${actions.find(a=>a[0]===id)[1]}</h3><button type="button" class="btn" data-dismiss>Cerrar</button></header>`;
    detail.innerHTML=`${names.length>1?'<button class="btn" id="choosePolicy">← Elegir otra póliza</button>':''}<p>${e(c.name)} · ${e(branch(selected))}</p>
      <div class="panel-head"><h2>${e(selected)}</h2><label>Año <select id="policyYear">${years.map(y=>`<option ${y===year?'selected':''}>${y}</option>`).join('')}</select></label></div>
      <div class="policy-actions">${actions.map(([id,label,state,icon])=>`<button type="button" data-sheet="${id}" aria-haspopup="dialog"><span aria-hidden="true">${icon}</span><strong>${label}</strong><small>${e(state)}</small></button>`).join('')}</div>
      ${yearly?`${panel('order')}<p>${e(year)} · ${e(contract.orders?.[year]||'Sin OC cargada')}</p>${contract.orders?.[year]?`<a class="btn" target="_blank" rel="noopener" href="${path()}/oc-anual?policy=${enc(selected)}&amp;year=${enc(year)}">Ver OC</a>`:''}<form id="annualOrder"><label>Año de servicio <input type="number" name="year" min="2000" max="2099" required value="${e(year)}"></label><label>Orden de compra (PDF)<input type="file" required name="file" accept="application/pdf"></label><button class="btn">Guardar OC anual</button></form></dialog>`:''}
      <h3>Meses de servicio</h3>
      <p class="${gaps.length?'policy-gap':''}">${gaps.length?'Sin factura vinculada: '+gaps.join(', '):'Sin meses pendientes en el periodo revisado.'}</p>
      <small>Seguimiento desde ${e(first)}${periods.length?' (primer mes vinculado)':' (mes actual; aún sin historial)'} hasta el mes actual.</small>
      <section aria-label="Detalle mensual">${timeline.map(m=>m.html).join('')}</section>
      ${contract?`${panel('rules')}<form id="policyRules" class="schedule-form-grid">
      ${r.review?`<p class="wide">Antes se configuraba por cliente: OC ${model.rules.oc?'requerida':'opcional'}, firma ${model.rules.signed?'requerida':'opcional'}, destinatario: ${e(model.rules.email||'sin configurar')}. Confirma aquí lo que aplica únicamente a esta póliza.</p>`:''}
      <label>Orden de compra<select name="scope" ${annual?'disabled':''}>${Object.entries({none:'No requerida',invoice:'Por factura',month:'Por mes de servicio',year:'Por año de servicio'}).map(([v,t])=>`<option value="${v}" ${v===(r.scope||'none')?'selected':''}>${t}</option>`).join('')}</select></label>
      ${yearly?`<button type="button" class="btn" data-config-order>OC ${e(year)} · ${contract.orders?.[year]?'Ver o reemplazar':'Adjuntar PDF'}</button>`:''}
      ${annual?'<strong>Solicitud de firma automática · entrega final manual</strong>':check('Requiere factura firmada','signed',r.signed)}
      ${field('Firmante · recibe el PDF de nuevas facturas programadas','signer',r.signer||annual?.signature.signer,'email')}
      ${field('Destinatario final','email',r.email)}${annual?'':field('CC','cc',r.cc)}
      ${annual?'':field('Asunto','subject',r.subject||'Factura {folio} · {poliza} · {periodo}')}
      ${annual?'':`<label>Mensaje<textarea name="message">${e(r.message||'')}</textarea></label>`}
      ${check('Facturar el mes de servicio anterior','previous',r.previous)}
      ${annual?'':check('Entrega automática cuando esté completo','auto',r.automatic?.includes(selected))}
      ${field('Clave de envío (si el equipo no está autorizado)','send_key','','password')}
      <button class="btn">Guardar configuración</button></form></dialog>`:''}
      ${panel('relation')}<form method="get" action="${path()}/relacion.csv">
      <input type="hidden" name="poliza" value="${e(selected)}">${field('Desde','desde',first.slice(0,4)===year?first:year+'-01','month')}${field('Hasta','hasta',year===now('year')?month:year+'-12','month')}
      <button class="btn">Descargar CSV para Excel</button></form></dialog>
      ${panel('other')}${other.map(row).join('')||'Sin otras facturas.'}</dialog>
      ${c.rfc?'':'<p>Vincula el RFC del cliente en Operaciones para consultar su facturación.</p>'}`;
    detail.querySelector('#policyYear').onchange=ev=>{year=ev.target.value;render();};
    if(yearly){
      const bind=(sel,send)=>{const form=detail.querySelector(sel);form.onsubmit=async ev=>{
        ev.preventDefault();const b=form.querySelector('button'),id=key; b.disabled=true;
        const data=new FormData(form);data.set('policy',selected);
        try{await send(data);if(id===key)await open(id);}catch(err){formError(form,err.message);}finally{b.disabled=false;}
      };};
      bind('#annualOrder',data=>api(path()+'/oc-anual',{method:'POST',body:data}));
    }
    const choose=detail.querySelector('#choosePolicy');if(choose)choose.onclick=()=>{selected='';year='';render();};
    const report=detail.querySelector('form[action]');
    detail.querySelectorAll('[data-config-order]').forEach(b=>b.onclick=()=>{detail.querySelector('#sheet-rules').close();detail.querySelector('#sheet-order').showModal();});
    detail.querySelectorAll('[data-sheet]').forEach(b=>b.onclick=()=>detail.querySelector('#sheet-'+b.dataset.sheet).showModal());
    detail.querySelectorAll('[data-dismiss]').forEach(b=>b.onclick=()=>b.closest('dialog').close());
    report.onsubmit=async ev=>{
      ev.preventDefault();const p=new URLSearchParams(new FormData(report)),b=report.querySelector('button');
      if(!p.get('desde')||!p.get('hasta')||p.get('desde')>p.get('hasta')){formError(report,'El mes final debe ser igual o posterior al inicial.');return;}
      formError(report,'');
      b.disabled=true;b.textContent='Preparando relación…';
      try{
        const res=await fetch(report.action+'?'+p);
        if(!res.ok||!res.headers.get('Content-Type')?.includes('text/csv'))throw Error((await res.json().catch(()=>({}))).error||'No se pudo descargar la relación.');
        const url=URL.createObjectURL(await res.blob()),a=document.createElement('a');
        a.href=url;a.download='Relación '+c.name+' '+p.get('desde')+' a '+p.get('hasta')+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
      }catch(err){formError(report,err.message);}finally{b.disabled=false;b.textContent='Descargar CSV para Excel';}
    };
    if(contract)detail.querySelector('#policyRules').onsubmit=async ev=>{
      ev.preventDefault();const f=ev.target,d=new FormData(f),id=key;
      try{await post(path()+'/contract-rules',{...Object.fromEntries(d),policy:selected,scope:annual?'year':d.get('scope'),signed:!!annual||d.has('signed'),previous:d.has('previous'),auto:d.has('auto')});if(key===id)await open(id);}
      catch(err){formError(f,err.message);}
    };
    detail.querySelectorAll('[data-link]').forEach(b=>b.onclick=()=>edit(all.find(i=>i.id===b.dataset.link)));
    detail.querySelectorAll('[data-mail]').forEach(b=>b.onclick=()=>compose(all.find(i=>i.id===b.dataset.mail)));
  }
  function dialog(title,html){
    mail.setAttribute('aria-label',title);
    mail.innerHTML=`<div class="cm-head"><strong>${e(title)}</strong><button class="btn" data-close>Cerrar</button></div><div class="cm-body">${html}<p role="status"></p></div>`;
    mail.querySelector('[data-close]').onclick=()=>mail.close();
    if(!mail.open)mail.showModal();
  }
  function edit(i){
    const id=key,url=path()+'/link';
    const opts=(model.configured||[]).map(p=>[p.name,p.branch+' · '+p.name]);
    if(i.policy&&!opts.some(([n])=>n===i.policy))opts.push([i.policy,i.policy+' · histórica']);
    dialog('Vincular factura '+i.folio,`<form><label>Póliza del cliente<select name="policy" required><option value="">Elige una póliza</option>${opts.map(([n,label])=>`<option value="${e(n)}" ${n===i.policy?'selected':''}>${e(label)}</option>`).join('')}</select></label>${!opts.length?'<p>Crea una póliza en Editar cliente → Configurar lote.</p>':''}${field('Mes del servicio','period',i.period||i.date.slice(0,7),'month')}
      ${model.configured?.some(p=>p.rules?.automatic?.includes(p.name))&&!i.email_delivery?.sent?check('Aplicar envío automático a esta factura si la póliza lo permite','queue',false):''}
      <button class="btn btn-primary">Guardar vínculo</button>${i.policy?'<button type="button" class="btn" data-remove>Quitar vínculo</button>':''}</form>`);
    async function save(unlink){
      try{const d=new FormData(mail.querySelector('form'));await post(url,{id:i.id,...Object.fromEntries(d),queue:d.has('queue'),unlink});mail.close();await open(id);}
      catch(err){text(mail.querySelector('[role=status]'),err.message);}
    }
    mail.querySelector('form').onsubmit=ev=>{ev.preventDefault();save(false);};
    const rm=mail.querySelector('[data-remove]');if(rm)rm.onclick=()=>save(true);
  }
  let composer=0;
  async function compose(i){
    const n=++composer,id=key,url=path()+'/'+enc(i.id);
    dialog('Factura '+i.folio,'Preparando el correo…');
    try{
      const [d,status]=await Promise.all([api(url+'/packet'),api('/api/email/status')]);
      if(!mail.open||n!==composer||key!==id)return;
      const p=d.packet, fill=s=>s.replace(/\{(folio|poliza|periodo)\}/g,(_,k)=>({folio:i.folio,poliza:p.policy,periodo:p.period})[k]);
      if(p.annual){
        dialog('Expediente · Factura '+i.folio,`<p>Lote 86 · Servicio ${e(p.period)}</p><p>PDF original y XML incluidos.</p><p>OC ${e(p.period.slice(0,4))}: ${e(p.oc||'Falta cargarla en la póliza')}</p><form id="signedOnly"><label>Factura firmada: ${e(p.signed_file||'Pendiente')}<input name="file" required type="file" accept="application/pdf"></label><button class="btn">Guardar firmada</button></form><p>Entrega final: ${e(p.email||'Configura el destinatario en Configurar esta póliza')}</p><form id="finalFour">${status.trusted?'':field('Clave de envío','send_key','','password')}<button class="btn btn-primary" ${!p.oc||!p.signed_file||!p.email||['final_sent','final_sending','final_uncertain'].includes(i.auto_state)?'disabled':''}>Enviar 4 documentos</button></form>`);
        if(['','manual'].includes(i.auto_state)&&!i.email_delivery?.sent&&!p.signed_file){
          const button=document.createElement('button');button.type='button';button.className='btn';button.textContent='Solicitar firma al contacto configurado';
          mail.querySelector('#finalFour').prepend(button);
          button.onclick=async()=>{button.disabled=true;try{await post(url+'/solicitar-firma',{send_key:mail.querySelector('[name=send_key]')?.value||''});mail.close();await open(id);}
            catch(err){text(mail.querySelector('[role=status]'),err.message);button.disabled=false;}};
        }
        for(const [sel,final] of [['#signedOnly',false],['#finalFour',true]]){
          const f=mail.querySelector(sel);f.onsubmit=async ev=>{ev.preventDefault();const b=ev.submitter;b.disabled=true;
            try{if(final){await post(url+'/expediente',{token:p.token,...Object.fromEntries(new FormData(f))});mail.close();await open(id);}
                else{await api(url+'/signed',{method:'POST',body:new FormData(f)});await compose(i);}}
            catch(err){text(mail.querySelector('[role=status]'),err.message);b.disabled=false;}
          };
        }
        return;
      }
      dialog('Enviar factura '+i.folio,`${i.email_delivery?.sent?`<p>Último envío: ${e(i.email_delivery.last_sent_at)} · ${e((i.email_delivery.recipients||[]).join(', '))}</p>`:''}<p>PDF y XML incluidos · ${e(p.policy)} · ${e(p.period)}</p>
      <p>${e(p.warning|| (p.oc?'OC incluida: '+p.oc:p.required?'Falta la orden de compra.':'Sin orden de compra vinculada.'))}</p>
      ${p.scope==='none'?'':`<details ${p.required&&!p.oc?'open':''}><summary>${p.oc?'Cambiar OC':'Vincular OC'}</summary><form id="uploadPolicyOC">
      <input type="file" name="file" accept="application/pdf" required><select name="scope">${Object.entries({invoice:"Solo esta factura",month:"Esta póliza y mes",year:"Esta póliza todo el año"}).filter(([v])=>!p.scope||p.scope===v).map(([v,t])=>`<option value="${v}">${t}</option>`).join("")}</select>
      <button class="btn">Guardar OC</button></form></details>`}
      ${i.auto_state==='waiting'&&p.signed?`<form id="autoSigned"><label>Factura firmada (PDF)<input name="file" type="file" accept="application/pdf" required></label><button class="btn">Guardar para envío automático</button></form>`:''}
      <form id="sendPolicyMail" class="schedule-form-grid">${field('Para','email',p.scope?p.email:p.email||i.customer_email)}${field('CC','cc',p.cc)}
      ${field('Asunto','subject',fill(p.subject||'Factura {folio} · {poliza} · {periodo}'))}
      <label>Mensaje<textarea name="message" class="cm-input">${e(fill(p.message||'Buen día, adjunto la factura {folio} de {poliza}, correspondiente a {periodo}.'))}</textarea></label>
      ${p.signed?'<label>Factura firmada (PDF)<input name="signed_pdf" type="file" accept="application/pdf" required></label>':''}
      ${status.trusted?'':field('Clave de envío','send_key','','password')}
      <button class="btn btn-primary" ${p.required&&!p.oc?'disabled':''}>${i.email_delivery?.sent?'Volver a enviar':'Enviar correo'}</button></form>`);
      if(['waiting','sending'].includes(i.auto_state))mail.querySelector('#sendPolicyMail').hidden=true;
      const signed=mail.querySelector('#autoSigned');
      if(signed)signed.onsubmit=async ev=>{
        ev.preventDefault();const b=signed.querySelector('button');b.disabled=true;
        try{await api(url+'/signed',{method:'POST',body:new FormData(signed)});mail.close();await show(true);}
        catch(err){text(mail.querySelector('[role=status]'),err.message);b.disabled=false;}
      };
      if(mail.querySelector('#uploadPolicyOC'))mail.querySelector('#uploadPolicyOC').onsubmit=async ev=>{
        ev.preventDefault();const f=ev.target,b=f.querySelector('button');b.disabled=true;
        try{await api(url+'/oc',{method:'POST',body:new FormData(f)});await compose(i);}
        catch(err){text(mail.querySelector('[role=status]'),err.message);}finally{b.disabled=false;}
      };
      mail.querySelector('#sendPolicyMail').onsubmit=async ev=>{
        ev.preventDefault();const f=ev.target,form=new FormData(f),b=f.querySelector('button');
        form.set('policy_client',id);form.set('policy_token',p.token);form.set('folio',i.folio||i.uuid);
        if(!String(form.get('email')).trim()){text(mail.querySelector('[role=status]'),'Indica el destinatario.');return;}
        b.disabled=true;b.textContent='Enviando…';mail.querySelector('[data-close]').disabled=true;mail.oncancel=evt=>evt.preventDefault();
        try{const sent=await api('/api/invoices/'+enc(i.id)+'/email',{method:'POST',body:form});mail.close();pageMsg.className='flash ok';pageMsg.textContent=sent.message;await show(true);}
        catch(err){text(mail.querySelector('[role=status]'),err.message);b.disabled=false;b.textContent='Enviar correo';}
        finally{mail.oncancel=null;mail.querySelector('[data-close]').disabled=false;}
      };
    }catch(err){if(n===composer&&mail.open)text(mail.querySelector('[role=status]'),err.message);}
  }
  document.querySelector('#policyReload').onclick=()=>show(true);
  return {show,requestContract(id,branch,name,rules=false){requested={id,branch,name,rules};}};
})();
