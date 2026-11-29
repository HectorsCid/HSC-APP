// Run the real review handler in isolation. No network or stamp function supplied.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync('templates/factura_nueva.html','utf8');
const code=html.slice(html.indexOf('async function openStampConfirmation()'),html.indexOf('async function performStamp()'));
assert.match(html,/getElementById\('btnTimbrar'\)\.onclick = openStampConfirmation/);
assert.match(html,/stampConfirmGo\.onclick = performStamp/);
async function review(){
  const fields={razon:{value:'Cliente prueba'},rfc:{value:'XAXX010101000'},metodo:{value:'PPD'},forma:{selectedOptions:[{textContent:'Por definir'}]},aliasFactura:{value:'Reparación'},totalCell:{textContent:'$116.00'},stampConfirmTitle:{},stampConfirmText:{}};
  let shown=false,focus=false;
  const ctx={document:{getElementById:id=>fields[id],body:{dataset:{billingEnvironment:'sandbox'}}},
    valReceptor:()=>true,valConceptos:()=>true,escapeHtml:s=>s,stampConfirmGo:{},stampConfirmCancel:{focus:()=>{focus=true}},
    stampConfirmSummary:{},stampState:{},stampConfirmModal:{classList:{add:()=>{shown=true}}},setTimeout:fn=>fn()};
  await vm.runInNewContext(code+';openStampConfirmation()',ctx);
  assert.ok(shown && focus);
  for(const value of ['Cliente prueba','PPD','116.00','Reparación']) assert.ok(ctx.stampConfirmSummary.innerHTML.includes(value));
}
review().then(()=>console.log('OK: revisar muestra el resumen sin timbrar y enfoca Regresar')).catch(e=>{console.error(e);process.exitCode=1});
