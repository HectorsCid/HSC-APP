// TC-900E Power v04 and 2HP v05, section 6.5, Celsius columns.
// Columns: meaning, minimum, maximum, unit, factory value. Array index + 1 = F number.
const tc900Tables = {
  power:[
    ["Acceso a configuración","0","999","","0"],
    ["Espera al energizar","0 (no)","30","min","0 (no)"],
    ["Intervalo entre deshielos","1","999","min","240"],
    ["Temperatura objetivo normal","-50","105","°C","-15"],
    ["Diferencial normal","0.1","20","°C","2"],
    ["Temperatura objetivo económica","-50","105","°C","-10"],
    ["Diferencial económico","0.1","20","°C","2.0"],
    ["Objetivo mínimo permitido","-50","105","°C","-50"],
    ["Objetivo máximo permitido","-50","105","°C","105"],
    ["Puerta cerrada: espera para ahorro","0 (no)","999","min","0 (no)"],
    ["Diferencia S3−S1 para activar ahorro","0.1","20","°C","2.0"],
    ["Diferencia S3−S1 para salir de ahorro","0.1","20","°C","5.0"],
    ["Tiempo máximo en ahorro","0 (no)","100(tOFF)","h","0 (no)"],
    ["Límite de congelación rápida","-50","105","°C","-25"],
    ["Duración máxima de congelación rápida","0 (no)","999","min","0 (no)"],
    ["Modo del ventilador en refrigeración","0","7","","0"],
    ["Ciclo del ventilador: encendido","1","99","min","2"],
    ["Ciclo del ventilador: apagado","1","99","min","8"],
    ["Compresor si falla S1","0","2","","1"],
    ["Compresor encendido si falla S1","0","999","min","0"],
    ["Compresor apagado si falla S1","0","999","min","0"],
    ["Recogida de gas antes del deshielo","0 (no)","999","min","0 (no)"],
    ["Duración máxima de deshielo","0 (no)","90","min","30"],
    ["Tipo de deshielo: eléctrico o gas caliente","0","1","","0"],
    ["Inicio del deshielo: tiempo o temperatura","0","1","","0"],
    ["Puerta abierta: deshielo inmediato","0 (no)","999","min","0 (no)"],
    ["Temperatura para iniciar deshielo","-50","105","°C","-5.0"],
    ["Temperatura para terminar deshielo","-50","105","°C","30.0"],
    ["Ventilador durante deshielo","OFF","On","","On"],
    ["Deshielo al energizar","0 (no)","1","","0 (no)"],
    ["Retención de lectura S1 durante deshielo","-1 (no)","99","min","-1 (no)"],
    ["Tiempo de goteo","0 (no)","99","min","1"],
    ["Espera máxima para volver a ventilar","0 (no)","30","min","1"],
    ["Temperatura para volver a ventilar","-50","105","°C","20.0"],
    ["Tiempo mínimo de compresor encendido","0 (no)","999","s","60"],
    ["Tiempo mínimo de compresor apagado","0 (no)","999","s","60"],
    ["Paro del ventilador por evaporador caliente","-50","105","°C","30.0"],
    ["Puerta abierta: paro del ventilador","-1 (no)","999","min","-1 (no)"],
    ["Puerta abierta: paro de salidas","0 (no)","999","min","0 (no)"],
    ["Corte por condensador caliente","0 (no)","105","°C","55.0"],
    ["Diferencial de protección del condensador","0.1","20","°C","1.0"],
    ["Paro si no se alcanza el objetivo","0 (no)","999","min","0 (no)"],
    ["Alarma de ambiente frío","-50","105","°C","-50"],
    ["Alarma de ambiente caliente","-50","105","°C","105"],
    ["Retardo de alarma de temperatura","0 (no)","99","min","0 (no)"],
    ["Alarma de condensador caliente","0","105","°C","45.0"],
    ["Alarma por puerta abierta","0 (no)","999","min","0 (no)"],
    ["Aviso sonoro","OFF","On","","OFF"],
    ["Uso de entrada digital 1 / S3","0 (OFF)","13","","0 (OFF)"],
    ["Uso de entrada digital 2","0 (OFF)","10","","0 (OFF)"],
    ["Corrección de lectura S1","-20","20","°C","0.0"],
    ["Corrección de lectura S2","-20.1 (OFF)","20","°C","0.0"],
    ["Corrección de lectura S3","-20","20","°C","0.0"],
    ["Filtro de lectura S1","0","9","","0"],
    ["Tiempo para bloquear teclas","14 (no)","60","s","14 (no)"],
    ["Permitir apagado del control","0 (no)","2","","0 (no)"],
  ],
  hp:[
    ["Acceso a configuración","0","999","","0"],
    ["Diferencial normal","0.1","20","°C","2"],
    ["Corrección de lectura S1","-20","20","°C","0"],
    ["Objetivo mínimo permitido","-50","105","°C","-50"],
    ["Objetivo máximo permitido","-50","105","°C","105"],
    ["Espera al energizar","0 (no)","30","min","0 (no)"],
    ["Alarma de ambiente caliente","-50","105","°C","105"],
    ["Intervalo entre deshielos","1","999","min","240"],
    ["Tiempo mínimo de compresor encendido","0 (no)","999","s","0"],
    ["Tiempo mínimo de compresor apagado","0 (no)","999","s","0"],
    ["Compresor si falla S1","0","2","","1"],
    ["Deshielo al energizar","NO","YES","","NO"],
    ["Temperatura para terminar deshielo","-50","105","°C","30"],
    ["Duración máxima de deshielo","0 (no)","90","min","30"],
    ["Ventilador durante deshielo","0 (OFF)","1 (ON)","","0 (OFF)"],
    ["Tipo de deshielo: eléctrico o gas caliente","0","1","","0"],
    ["Retención de lectura S1 durante deshielo","-1 (no)","99","min","-1 (no)"],
    ["Tiempo de goteo","0 (no)","99","min","1"],
    ["Temperatura para volver a ventilar","-50","105","°C","20"],
    ["Espera máxima para volver a ventilar","0 (no)","30","min","1"],
    ["Modo del ventilador en refrigeración","0","7","","4"],
    ["Paro del ventilador por evaporador caliente","-50","105","°C","30"],
    ["Recogida de gas antes del deshielo","0 (no)","999","min","0 (no)"],
    ["Filtro de lectura S1","0","9","","0"],
    ["Tiempo para bloquear teclas","14 (no)","60","s","14 (no)"],
    ["Temperatura objetivo normal","-50","105","°C","-15"],
    ["Temperatura objetivo económica","-50","105","°C","-10"],
    ["Diferencial económico","0.1","20","°C","2"],
    ["Puerta cerrada: espera para ahorro","0 (no)","999","min","0 (no)"],
    ["Diferencia S3−S1 para activar ahorro","0.1","20","°C","2"],
    ["Diferencia S3−S1 para salir de ahorro","0.1","20","°C","5"],
    ["Tiempo máximo en ahorro","0 (no)","100(tOFF)","h","0 (no)"],
    ["Límite de congelación rápida","-50","105","°C","-25"],
    ["Duración máxima de congelación rápida","0 (no)","999","min","0 (no)"],
    ["Ciclo del ventilador: encendido","1","99","min","2"],
    ["Ciclo del ventilador: apagado","1","99","min","8"],
    ["Compresor encendido si falla S1","0","999","min","0"],
    ["Compresor apagado si falla S1","0","999","min","0"],
    ["Inicio del deshielo: tiempo o temperatura","0","1","","0"],
    ["Puerta abierta: deshielo inmediato","0 (no)","999","min","0 (no)"],
    ["Temperatura para iniciar deshielo","-50","105","°C","-50"],
    ["Puerta abierta: paro del ventilador","-1 (no)","999","min","-1 (no)"],
    ["Puerta abierta: paro de salidas","0 (no)","999","min","0 (no)"],
    ["Corte por condensador caliente","0 (no)","105","°C","55"],
    ["Diferencial de protección del condensador","0.1","20","°C","5"],
    ["Paro si no se alcanza el objetivo","0 (no)","999","min","0 (no)"],
    ["Alarma de ambiente frío","-50","105","°C","-50"],
    ["Retardo de alarma de temperatura","0 (no)","99","min","0 (no)"],
    ["Alarma de condensador caliente","0","105","°C","45"],
    ["Alarma por puerta abierta","0 (no)","999","min","0 (no)"],
    ["Aviso sonoro","0 (OFF)","1 (ON)","","0 (OFF)"],
    ["Uso de entrada digital 1 / S3","0 (OFF)","13","","0 (OFF)"],
    ["Uso de entrada digital 2","0 (OFF)","10","","0 (OFF)"],
    ["Corrección de lectura S2","-20.1 (OFF)","20","°C","0"],
    ["Corrección de lectura S3","-20","20","°C","0"],
    ["Permitir apagado del control","0 (no)","2","","0 (no)"],
  ],
};
function mountProgram(prefix,tables,keys,fixed){
 const id=s=>document.getElementById(prefix+s.slice(2)), version=fixed?{value:fixed}:id('tcProgVersion'), query=id('tcQuery'), toggle=id('tcStars');
 let favorites=new Set(),only=false;
 const key=()=>keys[version.value];
 const norm=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
 function render(){
   const rows=id('tcRows');rows.replaceChildren();let count=0;
   toggle.setAttribute('aria-pressed',String(only));toggle.textContent=only?'★ Solo favoritas':'☆ Solo favoritas';
   (tables[version.value]||[]).forEach(([name,min,max,unit,original],i)=>{
     const code='F'+String(i+1).padStart(2,'0'),star=favorites.has(code);
     if((only&&!star)||!norm(code+' '+name).includes(norm(query.value)))return;
     const line=document.createElement('div'),info=document.createElement('div'),b=document.createElement('b'),value=document.createElement('span'),range=document.createElement('small'),btn=document.createElement('button');
     if(unit==='—')unit='';
     line.className='tc-line';b.textContent=code+' · '+name;value.textContent=original==='—'?'Sin valor de fábrica':('Fábrica: '+original+' '+unit).trim();range.textContent=min==='—'?'':('Rango: '+min+' a '+max+' '+unit).trim();btn.type='button';btn.dataset.code=code;btn.textContent=star?'★':'☆';btn.setAttribute('aria-label','Destacar '+code);btn.setAttribute('aria-pressed',String(star));info.append(b,value,range);line.append(info,btn);rows.append(line);count++;
   });
   id('tcCount').textContent=count?count+' funciones':(only?'No hay favoritas que coincidan.':'Sin coincidencias.');
 }
 function select(){only=false;query.value='';favorites=new Set();try{favorites=new Set(JSON.parse(localStorage.getItem(key())||'[]'))}catch(_){}id('tcControls').hidden=!tables[version.value];render()}
 version.onchange=select;query.oninput=render;toggle.onclick=()=>{only=!only;render()};
 id('tcRows').onclick=e=>{const code=e.target.closest('button')?.dataset.code;if(!code)return;if(favorites.has(code))favorites.delete(code);else favorites.add(code);try{localStorage.setItem(key(),JSON.stringify([...favorites]))}catch(_){}render();(id('tcRows').querySelector('[data-code="'+code+'"]')||toggle).focus({preventScroll:true})};
 select();
}
mountProgram('tc',tc900Tables,{power:'hsc.tc900.favorite.power-v04',hp:'hsc.tc900.favorite.2hp-v05'});
for(const [model,v] of [['mt512','13'],['mt514','03']])mountProgram(model,mtPrograms,{[model]:'hsc.favorite.'+model+'.v'+v},model);
