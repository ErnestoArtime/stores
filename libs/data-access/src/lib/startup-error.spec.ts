import { afterEach, describe, expect, it } from 'vitest';
import { showStartupError } from './startup-error';

describe('startup failure recovery', () => {
  afterEach(() => document.body.replaceChildren());

  it('replaces the loading state with an accessible error and retry link', () => {
    document.body.innerHTML = '<section id="stores-boot-status">Cargando</section>';
    showStartupError();
    expect(document.querySelector('[role=alert]')?.textContent).toContain('No se pudo abrir');
    expect(document.querySelector('a')?.getAttribute('href')).toBe('');
    expect(document.querySelectorAll('#stores-boot-status')).toHaveLength(1);
  });

  it('also recovers if Angular already cleared the initial root', () => {
    document.body.innerHTML = '<stores-root></stores-root>';
    showStartupError();
    showStartupError();
    expect(document.querySelectorAll('#stores-boot-status')).toHaveLength(1);
    expect(document.querySelector('h1')?.textContent).toBe('No se pudo abrir la página');
  });
});
