import type { Signal } from '@angular/core';
import { Component, computed, input, output } from '@angular/core';
import type { FieldTree } from '@angular/forms/signals';
import { FormField } from '@angular/forms/signals';
import { MatCheckbox } from '@angular/material/checkbox';
import { MatExpansionPanel, MatExpansionPanelHeader, MatExpansionPanelTitle } from '@angular/material/expansion';
import { MatFormField, MatLabel, MatPrefix } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatInput } from '@angular/material/input';
import { MatOption } from '@angular/material/core';
import { MatSelect } from '@angular/material/select';
import type { CommonFieldKey, CommonMetadataFormModel } from './common-metadata-fields';
import { commonMetadataTagPatch } from './common-metadata-tag-patch';
import { MetadataChipsComponent } from './metadata-chips.component';
import { MetadataSearchComponent } from './metadata-search.component';
import type { ICommonTagsResult } from 'music-metadata';

/**
Edits the supported common metadata fields.
*/
@Component({
  selector: 'common-metadata-editor',
  imports: [
    FormField,
    MatCheckbox,
    MatExpansionPanel,
    MatExpansionPanelHeader,
    MatExpansionPanelTitle,
    MatFormField,
    MatIcon,
    MatInput,
    MatLabel,
    MatOption,
    MatPrefix,
    MatSelect,
    MetadataChipsComponent,
    MetadataSearchComponent
  ],
  templateUrl: './common-metadata-editor.component.html',
  styles: `
    .common-field {
      display: block;
      width: 100%;
      padding-block: 0.4rem;
    }

    .field-changed {
      --mat-form-field-outlined-outline-color: var(--theme-primary-50);
      --mat-form-field-outlined-hover-outline-color: var(--theme-primary-50);
      --mat-form-field-outlined-focus-outline-color: var(--theme-primary-50);
    }

    mat-checkbox.field-changed {
      outline: 2px solid var(--theme-primary-50);
      outline-offset: 2px;
      border-radius: 4px;
    }

    mat-expansion-panel {
      --mat-expansion-container-background-color: light-dark(#fff, #212121);
      --mat-expansion-container-text-color: light-dark(#1a1a1a, #fff);
      --mat-expansion-header-text-color: light-dark(#1a1a1a, #fff);
      --mat-expansion-header-indicator-color: light-dark(#1a1a1a, #fff);

      margin-block: 1rem;
    }
  `
})
export class CommonMetadataEditorComponent {
  readonly model = input.required<Signal<CommonMetadataFormModel>>();
  readonly commonForm = input.required<FieldTree<CommonMetadataFormModel>>();
  readonly originalMetadata = input.required<Signal<ICommonTagsResult | undefined>>();
  readonly visibleFields = input.required<Signal<ReadonlySet<CommonFieldKey>>>();
  readonly fieldAdded = output<CommonFieldKey>();
  readonly fileName = input.required<string>();
  readonly metadataSelected = output<Partial<ICommonTagsResult>>();

  protected readonly changedFields = computed(() => {
    const original = this.originalMetadata()();
    if (!original) return new Set<CommonFieldKey>();
    const model = this.model()();
    const changes = commonMetadataTagPatch(model, original);
    return new Set(Object.keys(changes) as CommonFieldKey[]);
  });

  protected readonly availableFields = computed(() => {
    const fields = this.model()();
    const visible = this.visibleFields()();
    return [...fields.text, ...fields.number, ...fields.boolean, ...fields.arrays]
      .map((field) => field.key)
      .filter((key) => !visible.has(key))
      .toSorted((a, b) => a.localeCompare(b));
  });

  protected addCommonField(key: string): void {
    const field = this.availableFields().find((candidate) => candidate === key);
    if (field) this.fieldAdded.emit(field);
  }
}
