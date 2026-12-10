import { ElementRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { RUNTIME_CONFIG } from './app-config';
import { IMAGE_PLACEHOLDER, StoreImageDirective } from './store-image.directive';

describe('shared catalog image handling', () => {
  let image: HTMLImageElement;
  let directive: StoreImageDirective;
  beforeEach(() => {
    image = document.createElement('img');
    TestBed.configureTestingModule({ providers: [
      { provide: ElementRef, useValue: new ElementRef(image) },
      { provide: RUNTIME_CONFIG, useValue: { selfHosted: true } }
    ] });
    directive = TestBed.runInInjectionContext(() => new StoreImageDirective());
  });

  it('shows an embedded fallback for missing photos without fetching an empty URL', () => {
    directive.storesImage = ' ';
    expect(directive.imageSrc).toBe(IMAGE_PLACEHOLDER);
    directive.storesImage = undefined;
    expect(directive.isFallback).toBe(true);
  });
  it('normalizes legacy local image URLs, including those from saved carts', () => {
    directive.storesImage = 'http://127.0.0.1:8103/storage/v1/object/public/products/agency/photo.png';
    expect(directive.imageSrc).toBe('/storage/v1/object/public/products/agency/photo.png');
  });
  it('handles missing files and remote failures without an error loop', () => {
    directive.storesImage = 'https://example.com/missing.jpg';
    directive.showFallback();
    directive.showFallback();
    expect(directive.imageSrc).toBe(IMAGE_PLACEHOLDER);
  });
  it('retries a different photo after a failure', () => {
    directive.storesImage = '/missing.jpg';
    directive.showFallback();
    directive.storesImage = '/new-photo.jpg';
    expect(directive.isFallback).toBe(false);
    expect(directive.imageSrc).toBe('/new-photo.jpg');
  });
  it('identifies a one-pixel demo image instead of displaying an empty picture', () => {
    directive.storesImage = '/one-pixel.png';
    Object.defineProperty(image, 'naturalWidth', { value: 1 });
    Object.defineProperty(image, 'naturalHeight', { value: 1 });
    directive.checkDimensions();
    expect(directive.isFallback).toBe(true);
  });
  it('preserves real product photos', () => {
    directive.storesImage = '/photo.png';
    Object.defineProperty(image, 'naturalWidth', { value: 640 });
    Object.defineProperty(image, 'naturalHeight', { value: 480 });
    directive.checkDimensions();
    expect(directive.imageSrc).toBe('/photo.png');
  });
});
