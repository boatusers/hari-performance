(() => {
  let pendingPrompt = null;
  let installing = false;
  let installed = false;
  let banner, button, dialog, steps, message;
  const standalone = window.matchMedia('(display-mode: standalone)');
  const isStandalone = () => standalone.matches || navigator.standalone === true;
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  function update() {
    if (!banner) return;
    banner.hidden = installed || isStandalone();
    button.disabled = installing;
    if (banner.hidden && dialog.open) dialog.close();
  }

  // Capture the browser event before the rest of the application loads.
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    pendingPrompt = event;
    update();
    if (dialog?.open) {
      dialog.close();
      button.focus();
      message.textContent = 'Ya puedes pulsar «Instalar la aplicación».';
    }
  });
  window.addEventListener('appinstalled', () => {
    installed = true;
    pendingPrompt = null;
    update();
  });
  standalone.addEventListener('change', update);

  function showHelp() {
    steps.replaceChildren();
    const instructions = isIOS ? [
      'Abre este enlace en Safari. Si estás en WhatsApp o Instagram, usa su menú para abrirlo en Safari.',
      'Pulsa Compartir y elige «Añadir a pantalla de inicio». Puede aparecer dentro de «Más».',
      'Si aparece «Abrir como app web», actívalo. Pulsa «Añadir».'
    ] : /Android/i.test(navigator.userAgent) ? [
      'Abre este enlace en Chrome. Si estás en WhatsApp o Instagram, usa su menú para abrirlo en el navegador.',
      'Abre el menú ⋮ y elige «Instalar aplicación» o «Añadir a pantalla de inicio». Confirma la instalación.',
      'Si no aparece la opción, recarga la página con conexión. Si ya la instalaste, ábrela desde su icono.'
    ] : [
      'En Chrome o Edge, pulsa el icono de instalación de la barra de direcciones o busca «Instalar» en el menú del navegador.',
      'En Safari de Mac, usa Archivo y «Añadir al Dock». Si tu navegador no ofrece instalación, abre el enlace en Chrome o Edge.'
    ];
    for (const text of instructions) {
      const item = document.createElement('li');
      item.textContent = text;
      steps.append(item);
    }
    dialog.showModal();
  }

  document.addEventListener('DOMContentLoaded', () => {
    banner = document.createElement('section');
    banner.className = 'pwa-install';
    banner.setAttribute('aria-label', 'Instalar la aplicación');
    banner.innerHTML = '<button class="pwa-install-button" type="button"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M5 16v4h14v-4"/></svg><span>Instalar la aplicación</span></button><p class="pwa-install-status" role="status"></p>';
    button = banner.querySelector('button');
    message = banner.querySelector('p');
    dialog = document.createElement('dialog');
    dialog.className = 'pwa-install-dialog';
    dialog.setAttribute('aria-labelledby', 'pwa-install-title');
    dialog.innerHTML = '<h2 id="pwa-install-title">Instala HARI Performance</h2><p>Ten tus clases a mano desde la pantalla de inicio.</p><ol></ol><form method="dialog"><button type="submit">Entendido</button></form>';
    steps = dialog.querySelector('ol');
    document.body.append(dialog);
    document.querySelector('main').prepend(banner);
    button.addEventListener('click', async () => {
      if (installing) return;
      if (!pendingPrompt) { showHelp(); return; }
      const prompt = pendingPrompt;
      pendingPrompt = null;
      installing = true;
      message.textContent = '';
      update();
      try {
        // Must be called directly from the user's click.
        await prompt.prompt();
        const choice = await prompt.userChoice;
        if (choice.outcome === 'dismissed') {
          message.textContent = 'Instalación cancelada. Puedes volver a intentarlo desde el menú del navegador.';
        } else if (!installed) {
          message.textContent = 'Solicitud aceptada. El navegador está completando la instalación.';
        }
      } catch {
        showHelp();
      } finally {
        installing = false;
        update();
      }
    });
    update();
  });

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch(() => {
        // Browsers may disable service workers in private browsing.
      });
    });
  }
})();
