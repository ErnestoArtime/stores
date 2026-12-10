import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { StoreChoiceComponent } from './store-choice.component';

describe('store choice value contract', () => {
  let component: StoreChoiceComponent;
  let change: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [StoreChoiceComponent] });
    const fixture = TestBed.createComponent(StoreChoiceComponent);
    component = fixture.componentInstance;
    component.options = [{ value: 'cash', label: 'Efectivo' }, { value: 5, label: '5%' }];
    fixture.detectChanges();
    component.dialog.nativeElement.showModal = vi.fn();
    component.dialog.nativeElement.close = vi.fn();
    change = vi.fn();
    component.registerOnChange(change);
  });
  it('displays the label without changing the stored value', () => {
    component.writeValue('cash');
    expect(component.selectedLabel).toBe('Efectivo');
    expect(change).not.toHaveBeenCalled();
  });
  it('applies numeric values without converting them to strings', () => {
    component.pending = 5;
    component.apply();
    expect(change).toHaveBeenCalledWith(5);
    expect(component.value).toBe(5);
  });
  it('cancel leaves the original selection intact', () => {
    component.writeValue('cash');
    component.pending = 5;
    component.cancel();
    expect(component.value).toBe('cash');
    expect(change).not.toHaveBeenCalled();
  });
  it('does not apply values missing from the option list', () => {
    component.pending = 'not-listed';
    component.apply();
    expect(change).not.toHaveBeenCalled();
  });
  it('does not open a disabled control', () => {
    component.setDisabledState(true);
    component.open();
    expect(component.dialog.nativeElement.showModal).not.toHaveBeenCalled();
  });
});
