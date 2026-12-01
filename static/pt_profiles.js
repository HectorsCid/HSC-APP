/* Field profiles: gas choices identify equipment; they are not replacement gases. */
(function(root){
const cabinet='Gabinetes y cámaras', industrial='Máquinas de proceso';
const profiles=[
 [cabinet,'Frigobar','Gabinete compacto. Anota temperatura interior y ambiente con la puerta cerrada.','134a 600a'],
 [cabinet,'Enfriador de botellas','El ventilador distribuye el aire entre las bebidas. Anota carga de producto y temperatura de retorno.','134a 290'],
 [cabinet,'Congelador vertical · ventilación forzada','Compara con puertas cerradas y fuera del deshielo. El número de puertas no determina la presión.','134a 404A 290',['1 puerta','2 puertas','3 puertas']],
 [cabinet,'Cámara de refrigeración o congelación','Elige la aplicación. Compara con la cámara estable y fuera del deshielo.','404A',['Congelación','Refrigeración']],
 ['Climatización','Minisplit','Registra modo, temperatura interior y exterior. En inverter también influye la velocidad del compresor. Identifica los puertos según el modo.','22 410A 32',['Convencional','Inverter'],['Enfriamiento','Calefacción']],
 [industrial,'Fábrica de hielo','La presión cambia durante el ciclo. Anota minuto del ciclo, temperatura del agua de entrada y del ambiente.','404A 290',null,['Congelación','Cosecha']],
 [industrial,'Fábrica de helado','Distingue el cilindro de congelación de la tolva. Anota temperatura de mezcla y etapa antes de comparar.','290 404A 452A',['Helado suave','Por lote'],['Congelación','Conservación']],
 [industrial,'Enfriador de tablero','Enfría el interior de un gabinete eléctrico. Registra por separado la temperatura del tablero y la del aire exterior.','134a 513A'],
 [industrial,'Secadora de aire comprimido','Secadora frigorífica: enfría el aire para separar condensado. La presión de la red y el punto de rocío del aire no son presiones ni temperaturas de saturación del refrigerante.','134a 407C 513A'],
 [cabinet,'Refrigerador doméstico','Refrigerador de casa. Confirma el refrigerante de placa y compara fuera del deshielo, con el equipo estable.','134a 600a']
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
const stable='Operación estable',cold='Congelación',cool='Enfriamiento';
const perlick='https://manuals.plus/m/b150cf4ea72f2e94476fd0ed0d7af49b81d11b8e0e6d7a38e612bd54e2787ead.pdf#page=24';
const lg='https://www.lg.com/us/support/products/documents/MFL67647124-English.pdf#page=2';
const records=[
 [0,'134a',stable,'Perlick HP24RS · versión R-134a','15','110','Ambiente 21 °C. Bajo cubierta, una zona de media temperatura; tabla 7-1.',perlick],
 [1,'134a',stable,'Perlick BBS60 · Back Bar','15–20','120–180','En marcha, tras estabilizar 10 min. Tabla 6-1; varía con el ambiente y punto del ciclo.','https://www.webstaurantstore.com/documents/pdf/perlick-back-bar-service-manual.pdf#page=18'],
 [2,'134a',stable,'Perlick HP24FS · bajo cubierta, una puerta','4 inHg vacío','105','Ambiente 21 °C. Baja expresada en pulgadas de mercurio de vacío, no en psig positivos. Tabla 7-1.',perlick,'1 puerta'],
 [4,'22',cool,'LG · guía MFL67647124','56.8–71.3',null,'Exterior 35 °C; válvula de gas, después de 15–20 min en frío. Solo unidades cubiertas por esta guía.',lg],
 [4,'410A',cool,'LG · guía MFL67647124','120–135',null,'Exterior 35 °C; válvula de gas, después de 15–20 min en frío. Solo unidades cubiertas por esta guía.',lg],
 [4,'32',cool,'LG · guía MFL05739501','120–135',null,'Exterior 35 °C; válvula de gas, después de 10–15 min en frío. Solo unidades cubiertas por esta guía.','https://media.us.lg.com/m/6507be1a22f4b08c/original/IM_Air-Conditioner-MFL05739501-Installation-Manual_10_24-pdf.pdf#page=36'],
 [5,'404A',cold,'Hoshizaki KM-1601SWH','43','241','Congelación; ambiente 21 °C, agua de entrada 10 °C. Condensador por agua.',refs['5:404A'][1]],
 [5,'290',cold,'Hoshizaki F-330BAK · hielo en escamas','26','165','Producción continua por sinfín; ambiente 21 °C y agua de entrada 10 °C.','https://secure.hoshizakiamerica.com/docs/manuals/F-330BAK(-C)_serv.pdf#page=69'],
 [6,'404A',cold,'Icetro ISI-271 · helado suave','21','300–330','Modo automático, mezcla en cilindro y presión estable; producto entre −8.8 y −7.7 °C. Alta a 27 °C de ambiente, condensador por aire.','https://middleby-cdn.com/installations_instructions/Icetro_ISI-271THSN_SoftServe_ServiceManual_1.pdf#page=9','Helado suave'],
 [8,'134a',stable,'Quincy QRHT 25','30.4–33.3',null,'Valor nominal a 20 °C; evaporación 1–2 °C. Presión del refrigerante, no de la línea de aire.','https://media.aircompressorstore.com/wp-content/uploads/2023/02/21152421/QRHT-25-instruction-manual-new.pdf#page=12']
];
function gases(i,kind){return i===6?(kind==='Por lote'?['452A']:['290','404A']):profiles[i][3].split(' ')}
function reference(i,g,stage,kind){return records.find(r=>r[0]===i&&r[1]===g&&r[2]===stage&&(!r[8]||r[8]===kind))}
function fieldLow(i,g,stage,kind){
 if(i===5&&g==='404A'&&stage==='Inicio de congelación · Manitowoc')return 60;
 if(i===4&&stage===cool)return {'22':65,'410A':120,'32':120}[g];
 if(stage!==stable)return;
 if(i===3&&g==='404A')return {'Congelación':25,'Refrigeración':40}[kind];
 if(i===2&&g==='404A')return 30;
 if(i===2&&g==='134a')return '17–23';
 if(i===9&&g==='134a')return 5;
 if(i===7&&g==='134a')return 30;
}
function mountPtProfiles(api){
 const el=id=>document.getElementById(id),v=id=>el(id).value,txt=(id,s)=>el(id).textContent=s;
 function choices(id,values,changed){const group=el(id+'Buttons');group.replaceChildren();el(id).value=values[0]||'';
 for(const value of values){const b=document.createElement('button');b.type='button';b.className='secondary';b.textContent=value;b.setAttribute('aria-pressed',String(value===values[0]));
 b.onclick=()=>{el(id).value=value;for(const peer of group.children)peer.setAttribute('aria-pressed',String(peer===b));changed()};group.append(b)}}
 let i=0;
 function mode(eq){el('ptRulePane').hidden=eq;el('ptEquipmentPane').hidden=!eq;
 for(const [id,on] of [['ptModeEquip',eq],['ptModeRule',!eq]]){el(id).className=on?'primary':'secondary';el(id).setAttribute('aria-pressed',String(on))}
 }
 const colors={'404A':'#ffb061','22':'#74d69d','134a':'#81bcff','600a':'#ff9290','600':'#ff9290','290':'#c1cad4','410A':'#ffa9d6','32':'#73dcdf','452A':'#c1adff','407C':'#ffe597','513A':'#aadcc8'};
 function selectGas(g){el('peGas').value=g;
 for(const b of el('peButtons').children)b.setAttribute('aria-pressed',String(b.dataset.gas===g));
 const stages=i===5&&g==='404A'?[cold,'Inicio de congelación · Manitowoc']:[profiles[i][5]?.[0]||stable];
 choices('peStage',stages,update);el('peStageLabel').hidden=stages.length<2||g==='other';
 txt('peStageCaption',stages.length===1&&g!=='other'?'Referencia: '+stages[0]:'');
 update()}
 function configureGas(){const group=el('peButtons'),list=gases(i,v('peKind'));group.replaceChildren();
 for(const g of [...list,'other']){const b=document.createElement('button');b.type='button';b.dataset.gas=g;b.className=g==='other'?'pe-other':'pe-chip';b.textContent=g==='other'?'Mi gas no aparece':'R-'+g;if(colors[g])b.style.setProperty('--gas',colors[g]);b.onclick=()=>selectGas(g);group.append(b)}
 selectGas(list[0])}
 function open(n){i=n;const [,title,description,,kinds,stages]=profiles[i];txt('peTitle',title);txt('peDescription',description);
 el('ptFamilies').hidden=true;el('ptProfile').hidden=false;el('peKindLabel').hidden=!kinds;
 choices('peKind',kinds||[],configureGas);
 configureGas()}
 const groups=new Map();
 profiles.forEach(([group,title,desc],n)=>{if(!groups.has(group)){const d=document.createElement('div'),s=document.createElement('h3');s.textContent=group;d.append(s);el('ptFamilyCards').append(d);groups.set(group,d)}
 const b=document.createElement('button'),t=document.createElement('strong'),sub=document.createElement('small');b.type='button';b.className='pt-equipment-card';t.textContent=title;sub.textContent=profiles[n][3].split(' ').map(g=>'R-'+g).join(' · ');b.append(t,sub);b.onclick=()=>open(n);groups.get(group).append(b)});
 function update(){
 const g=v('peGas'),stage=v('peStage'),r=reference(i,g,stage,v('peKind'));
 el('peBody').hidden=!g||g==='other';el('peMissing').hidden=g!=='other';
 if(el('peBody').hidden)return;
 const field=fieldLow(i,g,stage,v('peKind'));el('peField').hidden=field==null;
 txt('peFieldLow',field==null?'':'≈ '+field);
 txt('peModelName',r?r[3]:field!=null?'Sin tabla de fabricante para esta selección':'Sin referencia para esta selección');
 el('peReadouts').hidden=!r;
 if(r){for(const [id,value] of [['peLow',r[4]],['peHigh',r[5]]]){
 txt(id,value||'—');txt(id+'Unit',!value?'No publicada':value.includes('inHg')?'':'psig');}}
 txt('peConditions',r?r[6]:'No hay una presión de operación verificada aquí para este gas y etapa.');
 const source=r?['Ver tabla del fabricante',r[7]]:refs[i+':'+g];
 el('peSources').replaceChildren();if(source){const a=document.createElement('a');a.href=source[1];a.textContent=source[0];a.target='_blank';a.rel='noopener noreferrer';el('peSources').append(a)}
 }
 el('ptModeEquip').onclick=()=>mode(true);el('ptModeRule').onclick=()=>mode(false);el('ptFamilyBack').onclick=()=>{el('ptProfile').hidden=true;el('ptFamilies').hidden=false};
 el('peRule').onclick=()=>{mode(false);api.openGas('R-'+v('peGas'))};
}
root.mountPtProfiles=mountPtProfiles;if(typeof module!=='undefined')module.exports={profiles,gases,records,reference,fieldLow};
})(typeof window==='undefined'?globalThis:window);
