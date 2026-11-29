import type { OnInit } from '@angular/core';
import { Component, computed, inject, signal } from '@angular/core';
import { MatButton } from '@angular/material/button';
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

export interface FileMetadataDialogData {
  fileName: string;
  file?: Promise<File>;
}

export interface MetadataEntry {
  path: string;
  value: string;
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
    MatExpansionPanelContent
  ],
  templateUrl: './file-metadata-dialog.component.html',
  styleUrl: './file-metadata-dialog.component.scss'
})
export class FileMetadataDialogComponent implements OnInit {
  protected readonly data = inject<FileMetadataDialogData>(MAT_DIALOG_DATA);
  readonly #tagsService = inject(Id3TagsService);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | undefined>(undefined);
  protected readonly entries = signal<MetadataEntry[]>([]);
  protected readonly visibleEntries = computed(() => this.entries().filter((entry) => !this.#isAdditional(entry)));
  protected readonly additionalEntries = computed(() => this.entries().filter((entry) => this.#isAdditional(entry)));

  #isAdditional(entry: MetadataEntry): boolean {
    return (
      entry.path === 'native' ||
      entry.path.startsWith('native.') ||
      entry.path === 'format' ||
      entry.path.startsWith('format.') ||
      entry.path === 'quality' ||
      entry.path.startsWith('quality.')
    );
  }

  ngOnInit(): void {
    void this.#load();
  }

  async #load(): Promise<void> {
    try {
      if (!this.data.file) {
        throw new Error('The original file is unavailable because this library entry has no saved file handle.');
      }
      const file = await this.data.file;
      const metadata = await this.#tagsService.extractAllMetadata(file);
      this.entries.set(metadataEntries(metadata));
    } catch (error) {
      console.error('Could not read file metadata:', error);
      this.error.set(error instanceof Error ? error.message : 'Could not read file metadata.');
    } finally {
      this.loading.set(false);
    }
  }
}
