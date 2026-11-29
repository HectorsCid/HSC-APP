// Only the read-only status endpoint may be called while recovering a stamp.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const html=fs.readFileSync('templates/factura_nueva.html','utf8');
const excerpt=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
async function run(){
  const elements={},get=id=>elements[id]??={classList:{add(){}}};
  let reported='unknown',message='';
  const ctx={stampRequestId:'test:01',sessionStorage:{getItem:()=>'1'},document:{getElementById:get},
    stampConfirmGo:{},stampConfirmCancel:{},stampConfirmSummary:{},stampConfirmModal:get('modal'),
    setStampState:(_,text)=>message=text,
    fetch:async(url,options)=>{assert.equal(url,'/api/facturar/estado?intento=test%3A01');assert.equal(options.method,undefined);
      return {ok:true,json:async()=>({ok:true,state:reported,uuid:'confirmed-uuid'})};}};
  vm.runInNewContext(excerpt('const pendingKey=', 'function escapeHtml('),ctx);
  for(reported of ['unknown','processing','uncertain','completed']){
    await get('checkStamp').onclick();assert.ok(message);assert.equal(ctx.stampConfirmGo.hidden,true);
    await vm.runInNewContext(excerpt('async function performStamp()', "document.getElementById('btnTimbrar').onclick")+';performStamp()',ctx);
  }
  assert.match(message,/confirmed-uuid/);
}
run().then(()=>console.log('OK: recuperar y consultar sin volver a emitir')).catch(e=>{console.error(e);process.exitCode=1});
