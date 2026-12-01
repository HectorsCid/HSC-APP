(()=>{
 const norm=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
 const codes=['Monitor','Ajuste','Interior','Tratamiento de aire','Configurador'];
 for(const [id,isError] of [['vrCodes',false],['vrErrors',true]]){
  const field=k=>document.getElementById(id+k),q=field('Query'),filter=field('Group'),rows=field('Rows'),more=field('More');
  const data=traversReference.filter(r=>codes.includes(r[0])!==isError);
  for(const group of new Set(data.map(r=>r[0])))filter.add(new Option(group,group));
  let limit=12;
  function render(){
   const needle=norm(q.value),compact=s=>s.replace(/[\s-]/g,''),matches=data.filter(([g,c,s,e])=>(!filter.value||filter.value===g)&&(norm([c,s,e,g].join(' ')).includes(needle)||compact(norm(c)).includes(compact(needle))));
   rows.replaceChildren();field('Count').textContent=matches.length?Math.min(matches.length,limit)+' de '+matches.length+' referencias':'Sin coincidencias. Prueba solo el código principal.';
   for(const [group,code,title,detail,page] of matches.slice(0,limit)){
    const card=document.createElement('article');card.className='vr-entry'+(isError?' vr-error':'');
    for(const [tag,value,cls] of [['span',code,'vr-code'],['small',' · '+group+' · pág. '+page,''],['strong',title,''],['p',detail,'']]){
     const el=document.createElement(tag);el.textContent=value;el.className=cls;if(tag==='p'){el.lang='en';const details=document.createElement('details'),summary=document.createElement('summary');summary.textContent='Texto del fabricante';details.append(summary,el);card.append(details)}else card.append(el);
    }if(group==='Monitor'&&/^1-(4[2-9]|5[0-3])$/.test(code)){const note=document.createElement('small');note.textContent='Disponible desde software 30-28. Consulta 1-20.';card.append(note)
    }rows.append(card)
   }more.hidden=limit>=matches.length;
  }
  q.oninput=filter.onchange=()=>{limit=12;render()};more.onclick=()=>{limit+=24;render()};render();
 }
})();
