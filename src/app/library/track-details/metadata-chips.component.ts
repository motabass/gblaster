import { Component, input, signal } from '@angular/core';
import type { FieldTree } from '@angular/forms/signals';
import type { MatChipEditedEvent, MatChipInputEvent } from '@angular/material/chips';
import { MatChipGrid, MatChipInput, MatChipRemove, MatChipRow } from '@angular/material/chips';
import { MatFormField, MatHint, MatLabel } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';

/**
Edits one common metadata array using accessible Material chips.
*/
@Component({
  selector: 'metadata-chips',
  imports: [MatChipGrid, MatChipInput, MatChipRemove, MatChipRow, MatFormField, MatLabel, MatHint, MatIcon],
  template: `
    <mat-form-field appearance="outline">
      <mat-label>{{ label() }}</mat-label>
      <mat-chip-grid
        #grid
        [attr.aria-label]="label()"
      >
        @for (value of field()().value(); track $index) {
          <mat-chip-row
            [editable]="true"
            (edited)="edit($index, $event)"
            (removed)="remove($index)"
          >
            {{ value }}
            <button
              type="button"
              matChipRemove
              [attr.aria-label]="'Remove ' + value + ' from ' + label()"
            >
              <mat-icon svgIcon="close-thick"></mat-icon>
            </button>
          </mat-chip-row>
        }
      </mat-chip-grid>
      <input
        placeholder="Add value and press Enter"
        [matChipInputFor]="grid"
        [attr.aria-label]="'Add ' + label()"
        (matChipInputTokenEnd)="add($event)"
      />
      @if (error()) {
        <mat-hint role="alert">{{ error() }}</mat-hint>
      }
    </mat-form-field>
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
      --mat-chip-elevated-container-color: light-dark(#e2e2e2, #505050);
      --mat-chip-label-text-color: light-dark(#1a1a1a, #fff);
      --mat-chip-trailing-icon-color: light-dark(#1a1a1a, #fff);
    }
    mat-form-field {
      width: 100%;
    }
  `
})
export class MetadataChipsComponent {
  readonly label = input.required<string>();
  readonly kind = input.required<'text' | 'number'>();
  readonly field = input.required<FieldTree<(string | number)[]>>();
  protected readonly error = signal('');

  protected add(event: MatChipInputEvent): void {
    const result = this.#parse(event.value);
    if (!result) return;
    this.field()().value.update((values) => [...values, result.value]);
    event.chipInput.clear();
  }

  protected edit(index: number, event: MatChipEditedEvent): void {
    const result = this.#parse(event.value);
    if (!result) return;
    this.field()().value.update((values) =>
      values.map((current, position) => (position === index ? result.value : current))
    );
  }

  protected remove(index: number): void {
    this.field()().value.update((values) => values.filter((_, position) => position !== index));
    this.error.set('');
  }

  #parse(raw: string): { value: string | number } | undefined {
    const text = raw.trim();
    if (!text) {
      this.error.set('Enter a value.');
      return undefined;
    }
    if (this.kind() === 'number') {
      const value = Number(text);
      if (!Number.isFinite(value)) {
        this.error.set('Enter a valid number.');
        return undefined;
      }
      this.error.set('');
      return { value };
    }
    this.error.set('');
    return { value: text };
  }
}
