import type { OnInit } from '@angular/core';
import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatCheckbox } from '@angular/material/checkbox';
import { MatFormField, MatLabel, MatPrefix } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatIcon } from '@angular/material/icon';
import { MatOption } from '@angular/material/core';
import { MatSelect } from '@angular/material/select';
import { form, FormField } from '@angular/forms/signals';
import {
  MAT_DIALOG_DATA,
  MatDialogActions,
  MatDialogClose,
  MatDialogContent,
  MatDialogTitle
} from '@angular/material/dialog';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import {
  MatExpansionPanel,
  MatExpansionPanelContent,
  MatExpansionPanelHeader,
  MatExpansionPanelTitle
} from '@angular/material/expansion';
import { Id3TagsService } from '../../services/metadata-service/id3-tags.service';
import { COMMON_ARRAY_FIELDS, commonMetadataFormModel, visibleCommonFields } from './common-metadata-fields';
import { MetadataChipsComponent } from './metadata-chips.component';

export interface FileMetadataDialogData {
  fileName: string;
  file?: Promise<File>;
}

export interface MetadataEntry {
  path: string;
  value: string;
}

interface CoverImage {
  url: string;
  alt: string;
}

function scalarMetadataValue(value: unknown): string | undefined {
  if (value instanceof ArrayBuffer) return `ArrayBuffer (${value.byteLength} bytes)`;
  if (ArrayBuffer.isView(value)) return `${value.constructor.name} (${value.byteLength} bytes)`;
  if (value instanceof Blob) return `Blob (${value.type || 'unknown type'}, ${value.size} bytes)`;
  if (value instanceof Date) return value.toString();
  if (value === null || typeof value !== 'object') {
    return typeof value === 'string' && value === '' ? '""' : String(value);
  }
  return undefined;
}

/**
Converts metadata to text without expanding potentially large binary values.
*/
export function metadataEntries(metadata: unknown): MetadataEntry[] {
  const entries: MetadataEntry[] = [];

  function visit(value: unknown, path: string, ancestors: Set<object>): void {
    const scalar = scalarMetadataValue(value);
    if (scalar !== undefined) {
      entries.push({ path, value: scalar });
      return;
    }
    if (value === null || typeof value !== 'object') return;
    if (ancestors.has(value)) {
      entries.push({ path, value: '[Circular reference]' });
      return;
    }
    if (Array.isArray(value) && value.length > 0 && value.every((item) => item === null || typeof item !== 'object')) {
      entries.push({ path, value: Array.from(value, scalarMetadataValue).join(', ') });
      return;
    }
    const children = Object.entries(value);
    if (children.length === 0) {
      entries.push({ path, value: Array.isArray(value) ? '[]' : '{}' });
      return;
    }
    const nextAncestors = new Set(ancestors).add(value);
    for (const [key, child] of children) {
      const objectPath = path ? `${path}.${key}` : key;
      const childPath = Array.isArray(value) ? `${path}[${key}]` : objectPath;
      visit(child, childPath, nextAncestors);
    }
  }

  if (metadata !== null && typeof metadata === 'object' && Object.keys(metadata).length === 0) return entries;
  visit(metadata, '', new Set());
  return entries;
}

/**
Shows metadata freshly read from the selected file.
*/
@Component({
  imports: [
    MatDialogTitle,
    MatDialogContent,
    MatDialogActions,
    MatDialogClose,
    MatButton,
    MatProgressSpinner,
    MatExpansionPanel,
    MatExpansionPanelHeader,
    MatExpansionPanelTitle,
    MatExpansionPanelContent,
    FormField,
    MetadataChipsComponent,
    MatFormField,
    MatLabel,
    MatPrefix,
    MatInput,
    MatIcon,
    MatCheckbox,
    MatSelect,
    MatOption
  ],
  templateUrl: './file-metadata-dialog.component.html',
  styleUrl: './file-metadata-dialog.component.scss'
})
export class FileMetadataDialogComponent implements OnInit {
  protected readonly data = inject<FileMetadataDialogData>(MAT_DIALOG_DATA);
  readonly #tagsService = inject(Id3TagsService);
  readonly #destroyRef = inject(DestroyRef);
  readonly #imageUrls: string[] = [];
  protected readonly loading = signal(true);
  protected readonly error = signal<string | undefined>(undefined);
  protected readonly failedImages = signal<Set<string>>(new Set());
  readonly #model = signal(commonMetadataFormModel({}));
  protected readonly commonForm = form(this.#model);
  protected readonly commonFields = this.#model.asReadonly();
  protected readonly visibleFields = signal(visibleCommonFields({}));
  protected readonly availableFields = computed(() => {
    const fields = this.commonFields();
    const visible = this.visibleFields();
    return [...fields.text, ...fields.number, ...fields.boolean, ...fields.arrays]
      .map((field) => field.key)
      .filter((key) => !visible.has(key))
      .toSorted((a, b) => a.localeCompare(b));
  });
  protected readonly additionalSections = signal<{ title: string; entries: MetadataEntry[]; images?: CoverImage[] }[]>(
    []
  );

  constructor() {
    this.#destroyRef.onDestroy(() => {
      for (const url of this.#imageUrls) URL.revokeObjectURL(url);
    });
  }

  ngOnInit(): void {
    void this.#load();
  }

  protected markImageFailed(url: string): void {
    this.failedImages.update((failed) => new Set(failed).add(url));
  }

  protected addCommonField(key: string): void {
    const field = this.availableFields().find((candidate) => candidate === key);
    if (field) this.visibleFields.update((visible) => new Set(visible).add(field));
  }

  async #load(): Promise<void> {
    try {
      if (!this.data.file) {
        throw new Error('The original file is unavailable because this library entry has no saved file handle.');
      }
      const file = await this.data.file;
      if (this.#destroyRef.destroyed) return;
      const metadata = await this.#tagsService.extractAllMetadata(file);
      if (this.#destroyRef.destroyed) return;
      this.#model.set(commonMetadataFormModel(metadata.common));
      this.visibleFields.set(visibleCommonFields(metadata.common));
      const common = Object.fromEntries(
        Object.entries(metadata.common).filter(
          ([key, value]) => typeof value === 'object' && !Object.hasOwn(COMMON_ARRAY_FIELDS, key)
        )
      );
      const format = Object.fromEntries(Object.entries(metadata.format).filter(([key]) => key !== 'trackInfo'));
      const images = (metadata.common.picture ?? []).map((picture, index) => {
        const url = URL.createObjectURL(new Blob([new Uint8Array(picture.data)], { type: picture.format }));
        this.#imageUrls.push(url);
        const description = picture.description || picture.type || picture.name;
        return { url, alt: description ? `Cover art ${index + 1}: ${description}` : `Cover art ${index + 1}` };
      });
      this.additionalSections.set([
        ...(Object.keys(common).length > 0
          ? [{ title: 'Coverart', entries: metadataEntries({ common }), images }]
          : []),
        { title: 'Format information', entries: metadataEntries({ format }) },
        { title: 'Native information', entries: metadataEntries({ native: metadata.native }) }
      ]);
    } catch (error) {
      console.error('Could not read file metadata:', error);
      this.error.set(error instanceof Error ? error.message : 'Could not read file metadata.');
    } finally {
      this.loading.set(false);
    }
  }
}
