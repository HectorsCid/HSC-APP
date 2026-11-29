document.addEventListener('DOMContentLoaded', () => {
  const byId = id => document.getElementById(id);
  const select = byId('cliente'), trigger = byId('cliente-trigger');
  const dialog = byId('cliente-dialog'), query = byId('cliente-busca'), list = byId('cliente-resultados');
  if (!dialog.showModal) return; // El selector original sigue disponible.
  const fold = text => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  function sync() {
    trigger.textContent = select.value ? select.value + '  ·  Cambiar cliente' : 'Buscar y elegir cliente';
    if (byId('cond-resumen')) byId('cond-resumen').textContent = ['vigencia','anticipo','tiempo'].map(id => byId(id).value.trim()).filter(Boolean).join(' · ') || 'Sin especificar';
  }
  function render() {
    list.replaceChildren();
    const tokens = fold(query.value.trim()).split(/\s+/);
    for (const option of select.options) {
      if (!option.value || !tokens.every(token => fold(option.text).includes(token))) continue;
      const button = document.createElement('button');
      button.type = 'button';
      const chosen = option.value === select.value;
      button.setAttribute('aria-pressed', String(chosen));
      const initials = document.createElement('span');
      initials.className = 'picker-initials';
      initials.setAttribute('aria-hidden','true');
      initials.textContent = option.text.trim().split(/\s+/).slice(0,2).map(s => s[0]).join('').toUpperCase();
      button.append(initials, document.createTextNode(option.text + (chosen ? '  ✓' : '')));
      button.onclick = () => {
        if (select.value !== option.value) {
          select.value = option.value;
          select.dispatchEvent(new Event('change', {bubbles:true}));
        }
        dialog.close();
      };
      list.append(button);
    }
    if (!list.children.length) list.textContent = 'No hay clientes con ese nombre.';
  }
  function openPicker() {
    query.value = ''; render();
    if (!dialog.open) dialog.showModal();
    query.focus();
  }
  select.hidden = true; trigger.hidden = false; sync();
  trigger.onclick = openPicker;
  select.addEventListener('invalid', event => { event.preventDefault(); openPicker(); });
  byId('cliente-cerrar').onclick = () => dialog.close();
  dialog.addEventListener('close', () => trigger.focus());
  query.addEventListener('input', render);
  dialog.addEventListener('keydown', event => {
    const buttons = Array.from(list.querySelectorAll('button'));
    if (event.key === 'Enter' && event.target === query) {
      event.preventDefault(); buttons[0]?.click(); return;
    }
    if (!['ArrowDown','ArrowUp'].includes(event.key) || !buttons.length) return;
    event.preventDefault();
    const i = buttons.indexOf(event.target);
    buttons[Math.max(0, Math.min(buttons.length-1, i + (event.key === 'ArrowDown' ? 1 : -1)))].focus();
  });
  select.addEventListener('change',sync);
  select.addEventListener('picker-sync',sync);
  for (const id of ['vigencia','anticipo','tiempo']) byId(id)?.addEventListener('input',sync);
});
