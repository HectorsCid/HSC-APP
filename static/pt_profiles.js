/* Field profiles: gas choices identify equipment; they are not replacement gases. */
(function(root){
const cabinet='Gabinetes y cámaras', industrial='Máquinas de proceso';
const profiles=[
 [cabinet,'Frigobar','Gabinete compacto. Anota temperatura interior y ambiente con la puerta cerrada.','134a 600a'],
 [cabinet,'Enfriador de botellas','El ventilador distribuye el aire entre las bebidas. Anota carga de producto y temperatura de retorno.','134a 290'],
 [cabinet,'Congelador vertical · ventilación forzada','Compara con puertas cerradas y fuera del deshielo. El número de puertas no determina la presión.','134a 404A 290',['1 puerta','2 puertas','3 puertas']],
 [cabinet,'Cámara de congelación','Anota temperatura de cámara, ambiente exterior y tiempo transcurrido desde el deshielo.','404A'],
 ['Climatización','Minisplit','Registra modo, temperatura interior y exterior. En inverter también influye la velocidad del compresor. Identifica los puertos según el modo.','22 410A 32',['Convencional','Inverter'],['Enfriamiento','Calefacción']],
 [industrial,'Fábrica de hielo','La presión cambia durante el ciclo. Anota minuto del ciclo, temperatura del agua de entrada y del ambiente.','404A 290',null,['Congelación','Cosecha']],
 [industrial,'Fábrica de helado','Distingue el cilindro de congelación de la tolva. Anota temperatura de mezcla y etapa antes de comparar.','290 452A',['Helado suave','Por lote'],['Congelación','Conservación']],
 [industrial,'Enfriador de tablero','Enfría el interior de un gabinete eléctrico. Registra por separado la temperatura del tablero y la del aire exterior.','134a 513A'],
 [industrial,'Secadora de aire comprimido','Secadora frigorífica: enfría el aire para separar condensado. La presión de la red y el punto de rocío del aire no son presiones ni temperaturas de saturación del refrigerante.','134a 407C 513A']
];
const refs={
 '5:404A':['Hoshizaki · manual, pág. 76','https://secure.hoshizakiamerica.com/docs/manuals/KM_KMH_S_H(3)_(73208)_serv.pdf#page=76'],
 '5:290':['Hoshizaki · KM-530MAK','https://www.hoshizakiamerica.com/product/km-530mak/'],
 '6:290':['Taylor · C152','https://www.taylor-company.com/wp-content/uploads/2025/10/C152_Spec-Sheet.pdf'],
 '6:452A':['Frigomat · G20','https://www.taylor-company.co.uk/wp-content/uploads/2015/01/Frigomat_G20_Spec_Sheet_0322.pdf'],
 '7:134a':['Rittal · enfriamiento de gabinetes','https://www.rittal.com/lt-en/products/Kuehlart/Decision-support_Step2'],
 '7:513A':['Rittal · manual R-513A','https://www.rittal.com/imf/none/3_11354/3186937_Notice_d_utilisation_R_513A_EN/#page=42'],
 '8:513A':['KAESER · Kryosec','https://us.kaeser.com/products-and-solutions/compressed-air-treatment/dryers/refrigerated-dryers/kryosec-compressed-air-refrigeration-dryers/']
};
for(const g of ['134a','407C'])refs['8:'+g]=['Ingersoll Rand · Serie V','https://www.ingersollrand.com/en-us/products/air-compressors/air-compressor-dryers-and-filters/v-series-high-inlet-temperature/'];
function gases(i,kind){return i===6?[kind==='Por lote'?'452A':'290']:profiles[i][3].split(' ')}
function mountPtProfiles(api){
 const el=id=>document.getElementById(id),v=id=>el(id).value,txt=(id,s)=>el(id).textContent=s;
 const options=(id,opts)=>el(id).replaceChildren(...opts.map(([val,label])=>new Option(label,val)));
 let i=0,ctx={},assets=[];
 function mode(eq){el('ptRulePane').hidden=eq;el('ptEquipmentPane').hidden=!eq;
 for(const [id,on] of [['ptModeEquip',eq],['ptModeRule',!eq]]){el(id).className=on?'primary':'secondary';el(id).setAttribute('aria-pressed',String(on))}
 if(eq&&!el('ptProfile').hidden){loadAssets();update()}}
 function loadAssets(){ctx={};document.dispatchEvent(new CustomEvent('hsc-pt-equipment',{detail:ctx}));assets=ctx.assets||[];
 const prior=v('peAsset');options('peAsset',[['','Elige el equipo físico'],...assets.map((a,n)=>[String(n),a.name])]);if(assets[prior])el('peAsset').value=prior}
 function clear(){for(const id of ['peLow','peHigh','peNote'])el(id).value='';txt('peStatus','')}
 function configureGas(){options('peGas',[['','Selecciona según la placa'],...gases(i,v('peKind')).map(g=>[g,'R-'+g]),['other','Mi gas no aparece']]);el('peModel').value='';clear();update()}
 function open(n){i=n;const [,title,description,,kinds,stages]=profiles[i];txt('peTitle',title);txt('peDescription',description);
 el('ptFamilies').hidden=true;el('ptProfile').hidden=false;el('peKindLabel').hidden=!kinds;
 options('peKind',(kinds||[]).map(k=>[k,k]));options('peStage',(stages||['Operación estable','Arranque']).map(s=>[s,s]));
 el('peAsset').value='';loadAssets();configureGas()}
 const groups=new Map();
 profiles.forEach(([group,title,desc],n)=>{if(!groups.has(group)){const d=document.createElement('details'),s=document.createElement('summary');s.textContent=group;d.open=!groups.size;d.append(s);el('ptFamilyCards').append(d);groups.set(group,d)}
 const b=document.createElement('button'),t=document.createElement('strong'),sub=document.createElement('small');b.type='button';b.className='pt-equipment-card';t.textContent=title;sub.textContent=profiles[n][3].split(' ').map(g=>'R-'+g).join(' · ');b.append(t,sub);b.onclick=()=>open(n);groups.get(group).append(b)});
 function storageKey(){const a=assets[v('peAsset')];if(!ctx.user||!a)return null;return 'hsc.pt.stable:'+JSON.stringify([ctx.user,a.client,a.id,i,v('peKind'),v('peGas'),v('peStage'),v('peModel'),api.meters()])}
 function reading(id,phase){const g=v('peGas'),p=v(id);if(!p||!g||g==='other')return null;
 return root.HscPT.convert('R-'+g+(['404A','407C','410A','452A','513A'].includes(g)?':'+phase:''),false,Number(p),api.meters())}
 function update(){const g=v('peGas'),ready=g&&g!=='other',stage=v('peStage');el('peBody').hidden=!ready;el('peMissing').hidden=g!=='other';
 txt('peConditions',stage==='Arranque'||stage==='Cosecha'?'Etapa transitoria: no compares con una lectura estable.':'Compara únicamente con el mismo modelo, etapa y condiciones.');
 if(!ready)return;
 txt('peLocation',api.location()+' · Corrección de altitud solo en la conversión P-T.');
 el('peModelLabel').hidden=!(i===5&&g==='404A');
 const exact=i===5&&g==='404A'&&v('peModel')==='KM-1601SWH'&&stage==='Congelación';
 txt('peReference',exact?'Minuto 5 de congelación, ambiente 21 °C y agua de entrada 10 °C: succión 43 psig · alta 241 psig. Punto de referencia del manual, no una presión de carga.':'Sin presión de operación documentada aquí para este modelo y etapa. La regla convierte tu medición; no indica cuánto gas cargar.');
 const source=refs[i+':'+g];el('peSources').replaceChildren();if(source){const a=document.createElement('a');a.href=source[1];a.textContent=source[0];a.target='_blank';a.rel='noopener noreferrer';el('peSources').append(a)}
 for(const [id,phase] of [['peLow','vapor'],['peHigh','liquid']]){const t=reading(id,phase);txt(id+'T',v(id)===''?'—':t==null?'Fuera de tabla':t.toFixed(1)+' °C')}
 const key=storageKey();let last=null;try{if(key)last=JSON.parse(localStorage.getItem(key))}catch{}
 txt('peHistory',last?'Última confirmada: '+last.date+' · Baja '+last.low+' / alta '+last.high+' psig · '+last.note:key?'Aún no hay lectura estable guardada.':'Selecciona un equipo para consultar su referencia.');
 el('peSave').disabled=!key||['Arranque','Cosecha'].includes(stage)||reading('peLow','vapor')==null||reading('peHigh','liquid')==null||!v('peNote').trim()}
 el('peSave').onclick=()=>{update();if(el('peSave').disabled)return;try{localStorage.setItem(storageKey(),JSON.stringify({date:new Date().toLocaleDateString('es-MX'),low:v('peLow'),high:v('peHigh'),note:v('peNote').trim()}));update();txt('peStatus','Lectura guardada en este dispositivo.')}catch{txt('peStatus','No se pudo guardar en este dispositivo.')}};
 el('ptModeEquip').onclick=()=>mode(true);el('ptModeRule').onclick=()=>mode(false);el('ptFamilyBack').onclick=()=>{el('ptProfile').hidden=true;el('ptFamilies').hidden=false};
 el('peRule').onclick=()=>{mode(false);api.openGas('R-'+v('peGas'))};el('peKind').onchange=configureGas;
 for(const id of ['peGas','peStage','peAsset','peModel'])el(id).onchange=()=>{if(id==='peGas')el('peModel').value='';clear();update()};
 for(const id of ['peLow','peHigh','peNote'])el(id).oninput=update;
}
root.mountPtProfiles=mountPtProfiles;if(typeof module!=='undefined')module.exports={profiles,gases};
})(typeof window==='undefined'?globalThis:window);
