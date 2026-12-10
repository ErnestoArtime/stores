import { Directive, ElementRef, Input, inject } from '@angular/core';
import { RUNTIME_CONFIG, resolveProductImageUrl } from './app-config';

// Embedded vector: available offline and does not depend on another image host.
export const IMAGE_PLACEHOLDER = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180" viewBox="0 0 320 180"><rect width="320" height="180" fill="#f3f4f6"/><g fill="none" stroke="#9ca3af" stroke-width="3"><rect x="135" y="45" width="50" height="44" rx="5"/><circle cx="149" cy="58" r="4"/><path d="m138 83 14-15 10 10 8-8 12 13"/></g><text x="160" y="123" text-anchor="middle" font-family="sans-serif" font-size="14" fill="#4b5563">Imagen no disponible</text></svg>'
);

@Directive({
  selector: 'img[storesImage]',
  standalone: true,
  host: {
    '[src]': 'imageSrc',
    '[attr.data-image-fallback]': 'isFallback ? "true" : null',
    '(error)': 'showFallback()',
    '(load)': 'checkDimensions()'
  }
})
export class StoreImageDirective {
  private readonly element = inject<ElementRef<HTMLImageElement>>(ElementRef);
  private readonly config = inject(RUNTIME_CONFIG, { optional: true });
  imageSrc = IMAGE_PLACEHOLDER;

  @Input() set storesImage(value: string | null | undefined) {
    this.imageSrc = resolveProductImageUrl(value?.trim() || '', this.config?.selfHosted) || IMAGE_PLACEHOLDER;
  }

  get isFallback(): boolean { return this.imageSrc === IMAGE_PLACEHOLDER; }

  showFallback(): void {
    if (!this.isFallback) this.imageSrc = IMAGE_PLACEHOLDER;
  }

  checkDimensions(): void {
    const image = this.element.nativeElement;
    if (!this.isFallback && image.naturalWidth <= 1 && image.naturalHeight <= 1) this.showFallback();
  }
}
