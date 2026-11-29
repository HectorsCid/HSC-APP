// Exercise the actual preload without fiscal services or a stamping endpoint.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const html=fs.readFileSync('templates/factura_nueva.html','utf8');
const slice=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
const preload=slice('(async function prefillFromQuote()', '// -------- Timbrar');
async function run(mode){
  const els={},get=id=>els[id]??={hidden:true,options:[]};
  let requests=0,reloads=0,timeout;
  const ctx={needsStampCheck:false,pageQuoteId:mode==='manual'?'':'123',quoteReady:mode==='manual',AbortController,
    document:{getElementById:get},location:{reload(){reloads++}},window:{},estado:{},
    setTimeout(fn,ms){if(ms===30000)timeout=fn;},clearTimeout(){},msg(){},calc(){},render(){},updateFiscalStatus(){},
    loadFiscalCatalogs:async()=>{if(mode==='timeout')timeout();},
    fetch:async(url,opts)=>{requests++;assert.equal(url,'/api/cotizaciones/123');assert.equal(opts.method,undefined);
      return {ok:mode!=='http',json:async()=>mode==='html'?JSON.parse('<html>'):{ok:true,items:mode==='empty'?[]:[{descripcion:'Trabajo'}]}};}};
  await vm.runInNewContext(preload,ctx);
  if(mode==='manual'){assert.equal(requests,0);assert.ok(ctx.quoteReady);return;}
  if(mode==='success'){assert.ok(ctx.quoteReady);assert.equal(get('btnTimbrar').disabled,false);return;}
  assert.equal(ctx.quoteReady,false);assert.equal(get('btnTimbrar').disabled,true);
  assert.equal(get('quoteLoadActions').hidden,false);get('retryQuote').onclick();assert.equal(reloads,1);
  await vm.runInNewContext(slice('async function openStampConfirmation()', 'async function performStamp()')+';openStampConfirmation()',ctx);
  await vm.runInNewContext(slice('async function performStamp()', "document.getElementById('btnTimbrar').onclick")+';performStamp()',ctx);
  assert.equal(requests,1);
}
assert.match(html,/href="\/facturas\/nueva">Crear factura sin vínculo/);
Promise.all(['manual','success','http','html','empty','timeout'].map(run)).then(()=>console.log('OK: carga, fallos, recuperación y bloqueo sin timbrar')).catch(e=>{console.error(e);process.exitCode=1});
