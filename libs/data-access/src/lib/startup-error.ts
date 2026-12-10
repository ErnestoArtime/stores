/** Keep a failed initialization visible instead of leaving an empty app root. */
export function showStartupError(): void {
  let status = document.getElementById('stores-boot-status');
  if (!status) {
    status = document.createElement('section');
    status.id = 'stores-boot-status';
    document.body.appendChild(status);
  }
  status.setAttribute('role', 'alert');
  status.style.cssText = 'max-width:32rem;margin:15vh auto;padding:24px;font-family:system-ui,sans-serif;line-height:1.6;color:#111827';
  const title = document.createElement('h1');
  title.textContent = 'No se pudo abrir la página';
  const message = document.createElement('p');
  message.textContent = 'Comprueba tu conexión y el enlace de la agencia. Puedes volver a intentarlo sin borrar tus datos.';
  const retry = document.createElement('a');
  retry.href = '';
  retry.textContent = 'Volver a intentar';
  status.replaceChildren(title, message, retry);
}
