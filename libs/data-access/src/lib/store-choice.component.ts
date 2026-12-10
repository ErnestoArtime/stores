import { CommonModule } from '@angular/common';
import { Component, ElementRef, Input, ViewChild, forwardRef } from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';

export interface StoreChoiceOption { value: string | number; label: string; }
let sequence = 0;

@Component({
  selector: 'stores-choice', standalone: true, imports: [CommonModule],
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => StoreChoiceComponent), multi: true }],
  template: `
    <button #trigger type="button" class="choice-trigger" [disabled]="disabled" [attr.aria-expanded]="opened" aria-haspopup="dialog" [attr.aria-controls]="id" (click)="open()">
      <span><span class="choice-label">{{ label }}</span><span class="choice-value">{{ selectedLabel }}</span></span><span aria-hidden="true">⌄</span>
    </button>
    <dialog #dialog [id]="id" [attr.aria-labelledby]="id + '-title'" (close)="afterClose()" (click)="backdrop($event)">
      <div class="choice-panel">
        <h2 [id]="id + '-title'">{{ label }}</h2>
        <p class="choice-help">Selecciona una opción para tu pedido.</p>
        <fieldset><legend class="sr-only">{{ label }}</legend>
          <label class="choice-option" *ngFor="let option of options" [class.selected]="pending === option.value">
            <input type="radio" [name]="id" [checked]="pending === option.value" (change)="pending = option.value" />
            <span>{{ option.label }}</span>
          </label>
        </fieldset>
        <div class="choice-actions"><button type="button" class="btn" (click)="cancel()">Cancelar</button><button type="button" class="btn btn-primary" [disabled]="!hasPending" (click)="apply()">Aplicar</button></div>
      </div>
    </dialog>
  `,
  styles: [`
    :host { display: block; min-width: 0; }
    .choice-trigger { display:flex;align-items:center;justify-content:space-between;gap:var(--space-md);width:100%;min-height:var(--control-height);padding:var(--space-sm) var(--space-md);border:var(--rule-fine) solid var(--color-rule-2);border-radius:var(--radius-input);background:var(--color-surface);color:var(--color-ink);font:inherit;text-align:left;cursor:pointer; }
    .choice-trigger>span:first-child { min-width:0; }.choice-label { display:block;font-size:var(--text-sm);color:var(--color-muted); }.choice-value { display:block;font-weight:600;overflow-wrap:anywhere; }
    .choice-trigger:disabled { opacity:.5;cursor:not-allowed; }.choice-trigger:focus-visible { outline:3px solid var(--color-focus);outline-offset:3px; }
    dialog { position:fixed;inset:0;margin:auto;width:min(32rem,calc(100% - 32px));height:fit-content;max-height:80dvh;padding:0;border:var(--rule-fine) solid var(--color-ink);border-radius:var(--radius-card);background:var(--color-surface);color:var(--color-ink);font-family:var(--font-body); }
    dialog::backdrop { background:var(--color-overlay); }.choice-panel { padding:var(--space-lg); }h2 { margin:0;font:700 var(--text-xl)/1.2 var(--font-display); }.choice-help { color:var(--color-muted);font-size:var(--text-sm);margin:var(--space-sm) 0 var(--space-lg); }
    fieldset { display:grid;gap:var(--space-sm);border:0;padding:0;margin:0;max-height:45dvh;overflow-y:auto; }.choice-option { display:flex;align-items:center;gap:var(--space-md);min-height:56px;padding:var(--space-md);border:var(--rule-fine) solid var(--color-rule);border-radius:var(--radius-input);cursor:pointer; }.choice-option.selected { border-color:var(--color-ink);background:var(--color-paper-2);font-weight:600; }.choice-option input { width:20px;height:20px;flex-shrink:0;accent-color:var(--color-accent); }.choice-option input:focus-visible { outline:3px solid var(--color-focus);outline-offset:3px; }
    .choice-actions { display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:var(--space-sm);margin-top:var(--space-lg); } .btn { min-height:var(--control-height);padding:var(--space-sm) var(--space-md);border:var(--rule-fine) solid var(--color-ink);border-radius:var(--radius-input);background:var(--color-surface);color:var(--color-ink);font:600 var(--text-base) var(--font-body);cursor:pointer;white-space:nowrap; }.btn-primary { background:var(--color-ink);color:var(--color-surface); }.btn:disabled { opacity:.5;cursor:not-allowed; }.btn:focus-visible { outline:3px solid var(--color-focus);outline-offset:3px; }
    @media(hover:hover) { .choice-trigger:hover:not(:disabled),.choice-option:hover { background:var(--color-paper-2); }.btn-primary:hover:not(:disabled) { background:var(--color-ink-2); } }
    .btn:active:not(:disabled) { transform:translateY(1px); }@media(prefers-reduced-motion:reduce) { .btn:active { transform:none; } }
  `]
})
export class StoreChoiceComponent implements ControlValueAccessor {
  @Input() label = '';
  @Input() placeholder = 'Seleccionar';
  @Input() options: StoreChoiceOption[] = [];
  @Input() disabled = false;
  @ViewChild('dialog', { static: true }) dialog!: ElementRef<HTMLDialogElement>;
  @ViewChild('trigger', { static: true }) trigger!: ElementRef<HTMLButtonElement>;
  readonly id = `stores-choice-${sequence++}`;
  value: string | number = '';
  pending: string | number = '';
  opened = false;
  private change: (value: string | number) => void = () => {};
  private touched: () => void = () => {};
  get selectedLabel(): string { return this.options.find(option => option.value === this.value)?.label ?? this.placeholder; }
  get hasPending(): boolean { return this.options.some(option => option.value === this.pending); }
  writeValue(value: string | number | null): void { this.value = value ?? ''; }
  registerOnChange(fn: (value: string | number) => void): void { this.change = fn; }
  registerOnTouched(fn: () => void): void { this.touched = fn; }
  setDisabledState(disabled: boolean): void { this.disabled = disabled; }
  open(): void {
    if (this.disabled) return;
    this.pending = this.value;
    this.opened = true;
    this.dialog.nativeElement.showModal();
    requestAnimationFrame(() => {
      if (this.dialog.nativeElement.open) (this.dialog.nativeElement.querySelector<HTMLInputElement>('input:checked') ?? this.dialog.nativeElement.querySelector<HTMLInputElement>('input'))?.focus();
    });
  }
  apply(): void {
    if (!this.hasPending) return;
    this.value = this.pending;
    this.change(this.value);
    this.cancel();
  }
  cancel(): void { this.dialog.nativeElement.close(); }
  afterClose(): void { this.opened = false; this.touched(); this.trigger.nativeElement.focus({ preventScroll: true }); }
  backdrop(event: MouseEvent): void { if (event.target === this.dialog.nativeElement) this.cancel(); }
}
