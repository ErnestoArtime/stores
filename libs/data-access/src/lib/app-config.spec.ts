import { describe, it, expect } from 'vitest';
import { resolveProductImageUrl } from './app-config';

describe('self-hosted product images', () => {
  it('makes images uploaded on a loopback admin available on the public store', () => {
    expect(resolveProductImageUrl('http://127.0.0.1:8103/storage/v1/object/public/products/tenant/photo.png', true)).toBe('/storage/v1/object/public/products/tenant/photo.png');
  });
  it('preserves remote images and cloud storage URLs', () => {
    const remote='https://cdn.example.com/image.png';
    expect(resolveProductImageUrl(remote, true)).toBe(remote);
    expect(resolveProductImageUrl('http://localhost:8140/storage/v1/object/public/products/t/p.png')).toBe('http://localhost:8140/storage/v1/object/public/products/t/p.png');
  });
  it('preserves relative paths and never rewrites unrelated local URLs', () => {
    expect(resolveProductImageUrl('/storage/v1/object/public/products/t/p.png', true)).toBe('/storage/v1/object/public/products/t/p.png');
    expect(resolveProductImageUrl('http://localhost:8103/other', true)).toBe('http://localhost:8103/other');
  });
});
