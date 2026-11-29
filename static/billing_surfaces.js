// For messages the user must read before navigating away (e.g. a REP already issued).
window.billingNotice = (message, title='Aviso de facturación') => new Promise(resolve=>{
  const d=document.createElement('dialog');
  d.className='quote-confirm';d.setAttribute('aria-label',title);
  const h=document.createElement('h2'),p=document.createElement('p'),button=document.createElement('button');
  h.textContent=title;p.textContent=message;p.style.whiteSpace='pre-line';
  button.type='button';button.textContent='Entendido';button.className='btn quote-accept';
  d.append(h,p,button);document.body.append(d);
  button.onclick=()=>d.close();
  d.addEventListener('close',()=>{d.remove();resolve();},{once:true});
  d.showModal();button.focus();
});
