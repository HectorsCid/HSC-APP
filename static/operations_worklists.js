(function(root){
  'use strict';
  const progress=(list,reports)=>list.items.map(item=>{
    const matches=reports.filter(r=>r.equipment_id===item.equipment_id&&String(r.round)===String(item.round)&&r.completed);
    const report=matches.find(r=>!r.pending_upload)||matches[0];
    return {...item,report_id:report?.id||'',done:Boolean(report),pending_upload:Boolean(report?.pending_upload)};
  });
  const editorDefaults=(list,{id,client,actor,date})=>list?JSON.parse(JSON.stringify(list)):{
    id,title:'Mi jornada',client_id:client,assigned_user_id:actor,target_date:date,items:[],status:'active',revision:0
  };
  function mount(api){
    const $=s=>document.querySelector(s),esc=api.escape,uid=()=>crypto.randomUUID();
    const key=`hsc-worklist-selection-${api.account.id}`;
    function confirmDelete(list){
      const dialog=$('#worklistDeleteDialog');if(!dialog||dialog.open)return Promise.resolve(false);
      $('#worklistDeleteTitle').textContent=list.title?`¿Eliminar «${list.title}»?`:'¿Eliminar esta lista?';
      dialog.returnValue='cancel';
      dialog.onclick=e=>{const b=dialog.getBoundingClientRect();if(e.target===dialog&&(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom))dialog.close('cancel')};
      $('#worklistDeleteConfirm').onclick=()=>dialog.close('delete');
      return new Promise(resolve=>{dialog.addEventListener('close',()=>resolve(dialog.returnValue==='delete'),{once:true});dialog.showModal()});
    }
    const returnButton=document.createElement('button');returnButton.id='returnToWorklist';returnButton.type='button';returnButton.className='secondary';returnButton.textContent='☑ Volver a mi jornada';returnButton.hidden=true;returnButton.onclick=()=>{api.show('worklist');render()};document.querySelector('[data-view="equipment"]').prepend(returnButton);
    let selected='';try{selected=localStorage.getItem(key)||''}catch(_){}
    let editor=null,busy=false,editingFromClient=false,pickerFilter='all',team=[];
    const canSee=list=>api.account.isOwner||list.assigned_user_id===api.account.id||(list.shared_user_ids||[]).includes(api.account.id)||list.origin==='client';
    const owns=list=>api.account.isOwner||list.assigned_user_id===api.account.id;
    const doneFor=(id,round)=>api.state().reports.some(r=>r.equipment_id===id&&String(r.round)===String(round)&&r.completed);
    const photo=id=>{const item=api.state().equipment.find(e=>e.id===id);return `<span class="equipment-photo">${api.photo?api.photo(item?.photo||'','❄'):''}</span>`;};
    function sharing(){
      const field=$('#worklistSharing');field.hidden=editor.origin==='client';if(field.hidden)return;
      const members=editor.shared_user_ids||[];
      const people=[...team];for(const id of members)if(!people.some(p=>p.id===id))people.push({id,name:'Técnico no disponible'});
      $('#worklistCollaborators').innerHTML=people.filter(p=>p.id!==editor.assigned_user_id).map(p=>`<label><input type="checkbox" data-share-user="${esc(p.id)}" ${members.includes(p.id)?'checked':''} ${owns(editor)?'':'disabled'}> ${esc(p.name)}</label>`).join('');
      $('#worklistSharingCount').textContent=members.length?`· ${members.length}`:'';
      document.querySelectorAll('[data-share-user]').forEach(input=>input.onchange=()=>{editor.shared_user_ids=[...document.querySelectorAll('[data-share-user]:checked')].map(i=>i.dataset.shareUser);sharing()});
    }
    const today=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`};
    const dateLabel=value=>new Date(value+'T12:00:00').toLocaleDateString('es-MX',{day:'numeric',month:'short',year:'numeric'});
    const clientName=id=>api.state().clients.find(c=>c.id===id)?.name||id;
    const personName=id=>!id?'Lista del cliente':id===api.account.id?api.account.name:api.state().users.find(u=>u.id===id)?.name||'Técnico';
    const row=()=>api.state().worklists.find(l=>l.id===selected&&(l.status!=='deleted'||l.sync_error));
    const choose=id=>{selected=id;try{localStorage.setItem(key,id)}catch(_){}api.show('worklist');render()};
    const equipmentName=id=>api.state().equipment.find(e=>e.id===id)?.name||'Equipo no disponible';
    function renderClientWorklists(state){
      const container=$('#clientWorklistCards');if(!container)return;
      const lists=state.worklists.filter(l=>l.client_id===state.selectedClient&&['active','completed'].includes(l.status)&&canSee(l)).sort((a,b)=>Number(a.status==='completed')-Number(b.status==='completed')||a.target_date.localeCompare(b.target_date));
      const section=$('#clientWorklistSection');if(section)section.hidden=!lists.length;
      const drawer=$('#clientListsDrawer');if(drawer){drawer.hidden=!lists.length;if(drawer.dataset.listClient!==state.selectedClient){drawer.open=false;drawer.dataset.listClient=state.selectedClient}}
      const primary=$('#clientToday');
      if(primary){
        const mine=lists.filter(l=>l.status==='active'&&l.target_date===today()&&(l.assigned_user_id===api.account.id||(l.shared_user_ids||[]).includes(api.account.id)));
        const next=mine.find(l=>l.id===selected)||mine[0],items=next?progress(next,state.reports):[];
        const rows=$('#journeyRows'),more=$('#journeyMore'),editBtn=$('#journeyEdit');
        if(rows.dataset.list!==next?.id){rows.dataset.list=next?.id||'';rows.dataset.expanded='no'}
        primary.hidden=!!next;primary.onclick=()=>edit(null,true);
        editBtn.hidden=!next;editBtn.onclick=()=>next&&edit(next,true);
        $('#journeyHint').textContent=!next?'Sin lista para hoy':!items.length?'Lista sin equipos':items.filter(i=>i.done).length+' de '+items.length+' atendidos';
        const expanded=rows.dataset.expanded==='yes',visible=expanded?items:items.slice(0,5);
        rows.innerHTML=visible.map((item,i)=>`<button type="button" class="journey-row" data-journey-index="${i}"><span>${esc(equipmentName(item.equipment_id))}</span>${item.done?'<small>✓ Atendido</small>':''}<span aria-hidden="true">›</span></button>`).join('');
        rows.onclick=e=>{
          const btn=e.target.closest('[data-journey-index]');if(!btn||!next)return;
          const item=visible[Number(btn.dataset.journeyIndex)];if(!item)return;
          selected=next.id;try{localStorage.setItem(key,selected)}catch(_){}
          api.openEquipment(next.client_id,item.equipment_id,item.round);render();
        };
        more.hidden=items.length<=5;more.textContent=expanded?'Ver menos':'Ver los '+items.length+' equipos';
        more.setAttribute('aria-expanded',String(expanded));
        more.onclick=()=>{rows.dataset.expanded=expanded?'no':'yes';renderClientWorklists(api.state())};
      }
      container.innerHTML=lists.map(list=>{
        const items=progress(list,state.reports),done=items.filter(i=>i.done).length;
        return `<article class="client-worklist-card"><header><b>${esc(list.title)}</b><button type="button" class="mini-btn" data-open-client-worklist="${esc(list.id)}" aria-label="Abrir lista ${esc(list.title)}">☑ Abrir lista</button><button type="button" class="mini-btn" data-edit-client-worklist="${esc(list.id)}" aria-label="Editar lista ${esc(list.title)}">✎ Editar</button><details class="client-worklist-options"><summary aria-label="Opciones de la lista ${esc(list.title)}">⋯</summary><div><button type="button" data-client-work-action="${list.status==='active'?'tomorrow':'reopen'}:${esc(list.id)}">${list.status==='active'?'Pasar a mañana':'Reabrir'}</button>${list.status==='active'?`<button type="button" data-client-work-action="close:${esc(list.id)}">Cerrar lista</button>`:''}<button type="button" data-client-work-action="delete:${esc(list.id)}">Eliminar lista</button></div></details></header><small>${list.origin==='client'?'Creada por el cliente · ':''}${esc(dateLabel(list.target_date))} · ${list.status==='completed'?'Cerrada · ':''}${done}/${items.length} con reporte${list.pending_upload?' · pendiente de enviar':''}</small><div class="client-worklist-items">${items.map((item,index)=>`<button type="button" class="${item.done?'done':''}" data-client-work-item="${esc(list.id)}:${esc(item.id)}">${item.done?'✓':index+1}. ${esc(equipmentName(item.equipment_id))}</button>`).join('')}</div></article>`;
      }).join('');
      container.querySelectorAll('[data-open-client-worklist]').forEach(button=>button.onclick=()=>choose(button.dataset.openClientWorklist));
      container.querySelectorAll('[data-edit-client-worklist]').forEach(button=>button.onclick=()=>{const list=state.worklists.find(l=>l.id===button.dataset.editClientWorklist);if(list)edit(list,true)});
      container.querySelectorAll('[data-client-work-item]').forEach(button=>button.onclick=()=>{const [listId,itemId]=button.dataset.clientWorkItem.split(':');const list=state.worklists.find(l=>l.id===listId),item=list?.items.find(i=>i.id===itemId);if(item){selected=listId;api.openEquipment(list.client_id,item.equipment_id,item.round)}});
      container.querySelectorAll('[data-client-work-action]').forEach(button=>button.onclick=async()=>{
        const [action,id]=button.dataset.clientWorkAction.split(':'),list=state.worklists.find(l=>l.id===id);if(!list)return;
        if(action==='delete'&&!await confirmDelete(list))return;
        if(action==='close'&&progress(list,state.reports).some(i=>!i.done)&&!confirm('Quedan equipos sin reporte. ¿Cerrar sólo la lista?'))return;
        const tomorrow=new Date();tomorrow.setDate(tomorrow.getDate()+1);
        const next=action==='tomorrow'?{...list,target_date:todayFrom(tomorrow)}:{...list,status:action==='reopen'?'active':action==='close'?'completed':'deleted'};
        if(await save(next))render();
      });
      container.querySelectorAll('[data-client-work-action]').forEach(button=>{const [action,id]=button.dataset.clientWorkAction.split(':'),list=state.worklists.find(l=>l.id===id);if(action==='delete'&&list&&list.origin!=='client'&&!owns(list))button.hidden=true;});
    }
    const todayFrom=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
    function render(){
      const state=api.state(),all=state.worklists.filter(l=>(l.status!=='deleted'||l.sync_error)&&canSee(l));
      renderClientWorklists(state);
      const active=all.filter(l=>l.status==='active');
      $('#worklistSummary').textContent=active.length?`${active.length} lista(s) abiertas · se conservan aunque cambie el día`:'Organiza los equipos en el orden que vas a trabajarlos';
      const history=$('#worklistFilter').value==='completed';
      const visible=all.filter(l=>(l.status==='completed')===history).sort((a,b)=>a.target_date.localeCompare(b.target_date)||a.title.localeCompare(b.title));
      $('#worklistCards').innerHTML=visible.map(list=>{
        const n=progress(list,state.reports).filter(i=>i.done).length;
        return `<button class="user-card" data-worklist="${esc(list.id)}"><span class="reminder-icon">☑</span><span class="card-copy"><b>${esc(list.title)}</b><small>${esc(clientName(list.client_id))} · ${esc(personName(list.assigned_user_id))}</small><small>${esc(dateLabel(list.target_date))} · ${n}/${list.items.length} con reporte${list.pending_upload?' · Cambios pendientes de enviar':''}</small></span><span class="chevron">›</span></button>`;
      }).join('')||'<div class="empty">No hay listas en esta sección.</div>';
      document.querySelectorAll('[data-worklist]').forEach(b=>b.onclick=()=>choose(b.dataset.worklist));
      const list=row();
      if(list&&!canSee(list)){selected='';returnButton.hidden=true;$('#worklistDetailContent').hidden=true;$('#worklistMissing').hidden=false;return;}
      returnButton.hidden=!list||!list.items.some(i=>i.equipment_id===state.selectedEquipment);
      $('#worklistDetailContent').hidden=!list;$('#worklistMissing').hidden=Boolean(list);
      if(!list)return;
      $('#worklistTitle').textContent=list.title+(list.shared_user_ids?.length?' · Compartida':'');
      $('#worklistDelete').hidden=list.origin!=='client'&&!owns(list);
      $('#worklistConflict').hidden=!list.sync_error;$('#worklistConflictText').textContent=list.sync_error||'';
      const items=progress(list,state.reports);
      $('#worklistInfo').textContent=`${clientName(list.client_id)} · ${personName(list.assigned_user_id)} · ${dateLabel(list.target_date)} · ${items.filter(i=>i.done).length}/${items.length} con reporte${list.pending_upload?' · Guardada aquí, pendiente de enviar':''}`;
      $('#worklistClose').textContent=list.status==='completed'?'Reabrir lista':'Cerrar lista';
      $('#worklistItems').innerHTML=items.map((item,index)=>`<button class="equipment-card" data-work-item="${esc(item.id)}"><span class="reminder-icon">${item.done?'✓':index+1}</span><span class="card-copy"><b>${esc(equipmentName(item.equipment_id))}</b><small>${esc(item.equipment_id)} · R${esc(item.round)} · ${item.pending_upload?'Reporte guardado aquí · pendiente de enviar':item.done?'Ya tiene reporte':'Por hacer'}</small></span><span class="chevron">›</span></button>`).join('');
      document.querySelectorAll('[data-work-item]').forEach(b=>b.onclick=()=>{const item=list.items.find(i=>i.id===b.dataset.workItem);api.openEquipment(list.client_id,item.equipment_id,item.round);render()});
    }
    function renderPicker(){
      const selectedIds=new Set(editor.items.map(i=>i.equipment_id)),client=editor.client_id,search=$('#worklistSearch').value.trim().toLocaleLowerCase();
      const round=$('#worklistRound').value;
      const normalize=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase();
      const terms=normalize(search).split(/\s+/).filter(Boolean);
      const candidates=client?api.state().equipment.filter(e=>e.client_id===client&&e.active!==false&&terms.every(term=>normalize([e.id,e.name,e.brand,e.model,e.location].join(' ')).includes(term))&&(pickerFilter==='all'||(pickerFilter==='done')===doneFor(e.id,round))):[];
      $('#worklistChoices').innerHTML=candidates.map(e=>{const done=doneFor(e.id,round);return `<button type="button" class="secondary work-choice" aria-pressed="${selectedIds.has(e.id)}" data-add-work="${esc(e.id)}">${photo(e.id)}<span class="card-copy"><b>${esc(e.name)}</b><small>${esc(e.id)} · R${esc(round)} · ${done?'Realizado':'Pendiente'}</small></span><span class="status-dot ${done?'done':''}" aria-label="${done?'Realizado':'Pendiente'}"></span><span aria-hidden="true">${selectedIds.has(e.id)?'✓':'＋'}</span></button>`}).join('')||(client?'<p class="muted">No hay más equipos con ese filtro.</p>':'<p class="muted">Elige un cliente para ver sus equipos.</p>');
      document.querySelectorAll('[data-work-filter]').forEach(button=>{const active=button.dataset.workFilter===pickerFilter;button.classList.toggle('active',active);button.setAttribute('aria-pressed',String(active));});
      $('#worklistSelected').innerHTML=editor.items.map((item,index)=>`<div class="work-selected"><span class="card-copy">${index+1}. ${esc(equipmentName(item.equipment_id))}<small>${esc(item.equipment_id)} · R${esc(item.round)}</small></span><span class="work-order"><button type="button" class="mini-btn" data-move-work="${index}" data-step="-1" aria-label="Subir ${esc(item.equipment_id)}" ${index===0?'disabled':''}>↑</button><button type="button" class="mini-btn" data-move-work="${index}" data-step="1" aria-label="Bajar ${esc(item.equipment_id)}" ${index===editor.items.length-1?'disabled':''}>↓</button><button type="button" class="mini-btn" data-remove-work="${index}" aria-label="Quitar ${esc(item.equipment_id)}">×</button></span></div>`).join('')||'<p class="muted">Agrega equipos a tu recorrido.</p>';
      $('#worklistSelectedCount').textContent=`Mi recorrido · ${editor.items.length}`;
      $('#worklistSelected').querySelectorAll('.work-selected').forEach((row,index)=>{const item=editor.items[index],done=doneFor(item.equipment_id,item.round);row.querySelector('.card-copy').insertAdjacentHTML('beforeend',`<small class="work-state"><span class="status-dot ${done?'done':''}"></span> ${done?'Realizado':'Pendiente'}</small>`);});
      $('#workRoute').hidden=!editor.items.length;
      if(api.hydrate)api.hydrate($('#worklistChoices'),8);
      document.querySelectorAll('[data-add-work]').forEach(b=>b.onclick=()=>{const idx=editor.items.findIndex(i=>i.equipment_id===b.dataset.addWork);if(idx>=0){editor.items.splice(idx,1);renderPicker();return}if(editor.items.length>=200){api.toast('Máximo 200 equipos por lista.');return;}editor.items.push({id:uid(),equipment_id:b.dataset.addWork,round:$('#worklistRound').value});renderPicker()});
      document.querySelectorAll('[data-move-work]').forEach(b=>b.onclick=()=>{const i=Number(b.dataset.moveWork),j=i+Number(b.dataset.step);[editor.items[i],editor.items[j]]=[editor.items[j],editor.items[i]];renderPicker()});
      document.querySelectorAll('[data-remove-work]').forEach(b=>b.onclick=()=>{editor.items.splice(Number(b.dataset.removeWork),1);renderPicker()});
    }
    function edit(list=null,fromClient=false){
      editingFromClient=fromClient;pickerFilter='all';$('#workRoute').open=true;
      const state=api.state(), client=fromClient?state.selectedClient:'';
      if(!list&&fromClient&&!client){api.toast('Abre un cliente antes de crear la lista.');return;}
      editor=editorDefaults(list,{id:list?.id||uid(),client,actor:api.account.id,date:today()});
      const chooseClient=!list&&!fromClient;
      $('#worklistClientField').hidden=!chooseClient;
      $('#worklistClient').disabled=!chooseClient;
      $('#worklistClient').required=chooseClient;
      if(chooseClient){$('#worklistClient').innerHTML='<option value="">Selecciona un cliente</option>'+state.clients.map(c=>`<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('');$('#worklistClient').value='';}
      $('#worklistRound').value=(editor.client_id&&api.round(editor.client_id))||'1';$('#worklistSearch').value='';$('#worklistEditorError').textContent='';renderPicker();$('#worklistEditor').classList.add('open');
      $('#worklistSharing').open=false;sharing();$('#worklistSharingStatus').textContent='Cargando técnicos…';
      const editingId=editor.id;
      if(api.loadTeam)api.loadTeam().then(users=>{if(!editor||editor.id!==editingId||!$('#worklistEditor').classList.contains('open'))return;team=users;sharing();$('#worklistSharingStatus').textContent=users.length?'':'No hay otros técnicos activos.';}).catch(()=>{$('#worklistSharingStatus').textContent='No se pudieron cargar los técnicos. La selección anterior se conserva.';});
    }
    async function save(list){
      if(busy)return false;busy=true;$('#saveWorklist').disabled=true;
      try{const mutation=uid();await api.save({id:`worklist:${mutation}`,url:'/api/operaciones/worklists',body:{...list,mutation_id:mutation,expected_revision:list.revision||0},files:[],label:'Guardar jornada'});api.send();return true}
      catch(error){api.toast(error.message);$('#worklistEditorError').textContent=error.message;return false}
      finally{busy=false;$('#saveWorklist').disabled=false}
    }
    $('#openWorklists').onclick=()=>{api.show('worklists');render();if(api.account.isOwner)api.loadUsers().then(render).catch(()=>{})};
    $('#newClientWorklist').onclick=()=>edit(null,true);
    $('#newWorklist').onclick=()=>edit();$('#worklistFilter').onchange=render;
    $('#worklistEdit').onclick=()=>{if(row())edit(row())};
    $('#closeWorklistEditor').onclick=()=>$('#worklistEditor').classList.remove('open');
    $('#worklistSearch').oninput=renderPicker;
    $('#worklistRound').onchange=renderPicker;
    document.querySelectorAll('[data-work-filter]').forEach(button=>button.onclick=()=>{pickerFilter=button.dataset.workFilter;renderPicker()});
    $('#worklistClient').onchange=()=>{if($('#worklistClient').disabled)return;if(editor.items.length&&!confirm('Cambiar de cliente quitará los equipos de esta lista, no sus reportes.')){$('#worklistClient').value=editor.client_id;return;}editor.client_id=$('#worklistClient').value;editor.items=[];$('#worklistRound').value=(editor.client_id&&api.round(editor.client_id))||'1';renderPicker()};
    $('#worklistForm').onsubmit=async e=>{e.preventDefault();if(!editor.client_id||!editor.items.length){$('#worklistEditorError').textContent=!editor.client_id?'Elige un cliente.':'Agrega al menos un equipo.';return;}const result={...editor};if(await save(result)){$('#worklistEditor').classList.remove('open');if(editingFromClient){selected=result.id;render()}else choose(result.id);api.toast('Lista guardada en este dispositivo; se enviará según tu preferencia.')}};
    $('#worklistTomorrow').onclick=async()=>{const list=row();if(!list)return;const d=new Date();d.setDate(d.getDate()+1);const date=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;await save({...list,target_date:date,status:'active'});render()};
    $('#worklistClose').onclick=async()=>{const list=row();if(!list)return;if(list.status==='active'&&progress(list,api.state().reports).some(i=>!i.done)&&!confirm('Quedan equipos sin reporte. ¿Cerrar sólo esta lista? No modifica equipos ni reportes.'))return;await save({...list,status:list.status==='active'?'completed':'active'});render()};
    $('#worklistDelete').onclick=async()=>{const list=row();if(list&&await confirmDelete(list))if(await save({...list,status:'deleted'})){api.show('worklists');render()}};
    $('#backToWorklists').onclick=()=>api.show('worklists');
    $('#worklistCompare').onclick=async()=>{
      const opener=$('#worklistCompare');opener.disabled=true;
      try{
        const {server,action,count}=await api.compareProposal(selected),local=action.body;
        const dialog=document.createElement('dialog');dialog.style.cssText='width:min(94vw,640px);max-height:88dvh;overflow:auto;padding:18px;background:var(--surface);color:var(--text);border:1px solid var(--line);border-radius:16px';
        dialog.setAttribute('aria-label','Comparar lista de trabajo');
        const add=(tag,text)=>{const el=document.createElement(tag);el.textContent=text;dialog.append(el);return el;};
        add('h2','Comparar: '+server.title);
        add('p','Propuesta del '+new Date(action.createdAt).toLocaleString('es-MX')+'. Se revisa sólo este cambio. Otros pendientes de esta lista: '+(count-1)+'.');
        const choice=(label,a,b)=>{
          const wrapper=add('label',label+' '),select=document.createElement('select');wrapper.style.display='block';wrapper.style.margin='12px 0';
          select.add(new Option('Servidor: '+a,'server'));select.add(new Option('Teléfono: '+b,'local'));wrapper.append(select);return ()=>select.value==='local';
        };
        const fields=[['title','Nombre'],['status','Estado'],['client_id','Cliente'],['assigned_user_id','Responsable'],['target_date','Fecha'],['shared_user_ids','Compartida con']];
        const picks={};for(const [k,label] of fields){const fmt=v=>Array.isArray(v)?v.join(', ')||'Nadie':String(v??'');const a=fmt(server[k]??(k==='shared_user_ids'?[]:'')),b=fmt(local[k]??(k==='shared_user_ids'?[]:''));if(a!==b)picks[k]=choice(label,a,b);}
        const ids=l=>l.items.map(i=>i.equipment_id),aIds=ids(server),bIds=ids(local);
        const name=id=>id+' · '+equipmentName(id);
        add('p','Orden del servidor: '+aIds.join(' → '));add('p','Orden del teléfono: '+bIds.join(' → '));
        const localOrder=aIds.join('|')!==bIds.join('|')?choice('Orden (los equipos adicionales quedan al final)','Orden del servidor','Orden del teléfono'):()=>false;
        const items=new Map();for(const id of new Set([...aIds,...bIds])){
          const a=server.items.find(i=>i.equipment_id===id),b=local.items.find(i=>i.equipment_id===id);
          if(a&&b&&String(a.round)===String(b.round)){items.set(id,()=>a);continue;}
          const pick=choice(name(id),a?'Ronda '+a.round:'No incluir',b?'Ronda '+b.round:'No incluir');items.set(id,()=>pick()?b:a);
        }
        add('p','Se conserva la opción del servidor salvo donde elijas la del teléfono. Cerrar no modifica nada.');
        const status=add('p','');status.setAttribute('role','status');
        const close=add('button','Cerrar');close.className='secondary';close.onclick=()=>dialog.close();
        const save=add('button','Guardar selección');save.className='primary';save.onclick=async()=>{
          const body={...server,expected_revision:server.revision,mutation_id:uid()};for(const [k,pick] of Object.entries(picks))if(pick())body[k]=local[k]??(k==='shared_user_ids'?[]:'');
          const order=localOrder()?[...bIds,...aIds]:[...aIds,...bIds];body.items=[...new Set(order)].map(id=>items.get(id)()).filter(Boolean);
          if(!body.items.length){status.textContent='Elige al menos un equipo.';return;}
          if(body.status==='deleted'&&!await confirmDelete(body))return;
          save.disabled=true;close.disabled=true;status.textContent='Guardando…';
          try{await api.resolveProposal(action,body);dialog.close();render();api.toast('Selección confirmada. Se resolvió esta propuesta.');}catch(e){status.textContent=e.message+' Si la lista cambió, cierra y vuelve a comparar.';}finally{save.disabled=false;close.disabled=false;}
        };
        dialog.oncancel=event=>{if(save.disabled)event.preventDefault();};dialog.onclose=()=>dialog.remove();document.body.append(dialog);dialog.showModal();
      }catch(error){api.toast(error.message);}finally{opener.disabled=false;}
    };
    $('#worklistRestoreServer').onclick=async()=>{if(!confirm('¿Descartar los cambios pendientes de esta lista en este dispositivo y recuperar la versión confirmada? Los reportes y otras listas se conservan.'))return;try{await api.discardProposal(selected);render()}catch(error){api.toast(error.message)}};
    return {render,review(id){choose(id);if(row()?.sync_error)$('#worklistCompare').click();}};
  }
  const api={mount,progress,editorDefaults};if(typeof module!=='undefined')module.exports=api;else root.HscWorklists=api;
})(typeof window!=='undefined'?window:globalThis);
