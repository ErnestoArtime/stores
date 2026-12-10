import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'stores-page-header',
  standalone: true,
  imports: [CommonModule],
  template: `
    <header class="topbar">
      <div>
        <p>{{ section }}</p>
        <h1>{{ title }}</h1>
      </div>
      <div class="actions" *ngIf="hasActions">
        <ng-content select="[actions]"></ng-content>
      </div>
    </header>
  `,
  styles: [`
    :host { display: block; min-width: 0; max-width: 100%; }

    .topbar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      min-width: 0;
    }

    .topbar > div:first-child { min-width: 0; }

    .topbar p {
      margin: 0 0 6px;
      font-size: 0.78rem;
      font-weight: 800;
      text-transform: uppercase;
      color: #6b7280;
    }

    .topbar h1 {
      margin: 0;
      font-size: clamp(1.7rem, 3vw, 2.45rem);
      overflow-wrap: anywhere;
    }

    .actions {
      display: flex;
      gap: 10px;
      align-items: center;
      min-width: 0;
      max-width: 100%;
    }

    @media (max-width: 700px) {
      .topbar { align-items: stretch; flex-direction: column; }
      .actions { overflow-x: auto; padding-bottom: 2px; }
    }
  `]
})
export class PageHeaderComponent {
  @Input() section = '';
  @Input() title = '';
  @Input() hasActions = false;
}
