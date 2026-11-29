(() => {
  const d = document.createElement('dialog');
  d.className = 'quote-confirm';
  d.setAttribute('aria-labelledby','quote-confirm-title');
  d.setAttribute('aria-describedby','quote-confirm-copy');
  d.innerHTML = '<h2 id="quote-confirm-title"></h2><p id="quote-confirm-copy"></p><footer><button type="button" class="btn" autofocus>Volver</button><button type="button" class="btn quote-accept"></button></footer>';
  document.body.append(d);
  const [back,accept] = d.querySelectorAll('button');
  back.onclick = () => d.close('back');
  accept.onclick = () => d.close('yes');
  window.quoteConfirm = (message, action='Continuar') => {
    if (!d.showModal) return Promise.resolve(window.confirm(message));
    if (d.open) return Promise.resolve(false);
    d.querySelector('h2').textContent = action;
    d.querySelector('p').textContent = message;
    accept.textContent = action;
    d.classList.toggle('destructive', /eliminar|borrar|quitar|descartar|limpiar/i.test(action));
    d.returnValue = 'back';
    return new Promise(resolve => {
      d.addEventListener('close', () => resolve(d.returnValue==='yes'), {once:true});
      d.showModal();back.focus();
    });
  };
  const approved = new WeakSet();
  window.quoteGuard = (event, message, action) => {
    const el = event.currentTarget, submitter = event.submitter;
    if (approved.delete(el)) return true;
    event.preventDefault();
    window.quoteConfirm(message,action).then(ok => {
      if (!ok || !el.isConnected) return;
      if (el.tagName==='A') location.assign(el.href);
      else if (el.tagName==='FORM') {
        approved.add(el);
        try { el.requestSubmit(submitter || undefined); } finally { approved.delete(el); }
      } else if (el.form) el.form.requestSubmit(el);
    });
    return false;
  };
})();
