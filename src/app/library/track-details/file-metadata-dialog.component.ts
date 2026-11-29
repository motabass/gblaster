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
  MatDialogRef,
  MatDialogTitle
} from '@angular/material/dialog';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import {
  MatExpansionPanel,
  MatExpansionPanelContent,
  MatExpansionPanelHeader,
  MatExpansionPanelTitle
} from '@angular/material/expansion';
import type { ICommonTagsResult, IPicture } from 'music-metadata';
import { Id3TagsService } from '../../services/metadata-service/id3-tags.service';
import { LastfmMetadataService } from '../../services/metadata-service/lastfm-metadata.service';
import { MusicbrainzService } from '../../services/metadata-service/musicbrainz.service';
import type { CoverArtSearchResponse, CoverArtSearchResult } from '../../services/metadata-service/cover-art-search';
import type { IndexedDbTrackMetadata } from '../../services/metadata-service/metadata.service';
import { LibraryService } from '../library.service';
import { COMMON_ARRAY_FIELDS, commonMetadataFormModel, visibleCommonFields } from './common-metadata-fields';
import { commonMetadataReplacementPatch, commonMetadataTagPatch } from './common-metadata-tag-patch';
import { MetadataChipsComponent } from './metadata-chips.component';

export interface FileMetadataDialogData {
  track: IndexedDbTrackMetadata;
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

interface EditablePicture extends CoverImage {
  id: number;
  picture: IPicture;
  details: MetadataEntry[];
}

interface ProviderResults {
  source: CoverArtSearchResult['source'];
  loading: boolean;
  results: CoverArtSearchResult[];
  error?: string;
  warning?: string;
}

function imageFormat(bytes: Uint8Array): string {
  if (bytes.length >= 8 && [137, 80, 78, 71, 13, 10, 26, 10].every((value, i) => bytes[i] === value))
    return 'image/png';
  if (bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'image/jpeg';
  throw new Error('The image is not a supported PNG or JPEG.');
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
  readonly #libraryService = inject(LibraryService);
  readonly #lastfm = inject(LastfmMetadataService);
  readonly #musicbrainz = inject(MusicbrainzService);
  readonly #dialogRef = inject(MatDialogRef<FileMetadataDialogComponent, IndexedDbTrackMetadata>);
  readonly #destroyRef = inject(DestroyRef);
  readonly #imageUrls: string[] = [];
  readonly #downloads = new Set<AbortController>();
  #searchId = 0;
  #nextPictureId = 0;
  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly saved = signal(false);
  protected readonly error = signal<string | undefined>(undefined);
  protected readonly saveError = signal<string | undefined>(undefined);
  protected readonly replacesId3 = signal(false);
  protected readonly pictureError = signal<string | undefined>(undefined);
  protected readonly searchError = signal<string | undefined>(undefined);
  protected readonly pictures = signal<EditablePicture[]>([]);
  protected readonly picturesChanged = computed(() => {
    const pictures = this.pictures();
    const original = this.#originalCommon?.picture ?? [];
    return pictures.length !== original.length || pictures.some((entry, index) => entry.picture !== original[index]);
  });
  protected readonly downloading = signal<Set<string>>(new Set());
  protected readonly providerResults = signal<ProviderResults[]>([]);
  protected readonly failedImages = signal<Set<string>>(new Set());
  #file?: File;
  #originalCommon?: ICommonTagsResult;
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
  protected readonly hasChanges = computed(() => {
    const original = this.#originalCommon;
    return (
      !!original && (this.picturesChanged() || Object.keys(commonMetadataTagPatch(this.#model(), original)).length > 0)
    );
  });
  protected readonly canSave = computed(
    () =>
      !this.loading() &&
      !this.saving() &&
      !this.saved() &&
      this.downloading().size === 0 &&
      !this.error() &&
      this.hasChanges() &&
      !!this.data.track.fileHandle
  );
  protected readonly additionalSections = signal<{ title: string; entries: MetadataEntry[] }[]>([]);

  constructor() {
    this.#destroyRef.onDestroy(() => {
      for (const controller of this.#downloads) controller.abort();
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

  protected removePicture(id: number, focusTarget: { focus(): void }): void {
    focusTarget.focus();
    this.pictures.update((pictures) => pictures.filter((picture) => picture.id !== id));
  }

  protected searchPictures(): void {
    const artist =
      this.#model()
        .text.find((field) => field.key === 'artist')
        ?.value.trim() ?? '';
    const album =
      this.#model()
        .text.find((field) => field.key === 'album')
        ?.value.trim() ?? '';
    const searchId = ++this.#searchId;
    this.searchError.set(undefined);
    this.providerResults.set([]);
    if (!artist || !album) {
      this.searchError.set('Enter an artist and album before searching.');
      return;
    }
    this.providerResults.set([
      { source: 'MusicBrainz', loading: true, results: [] },
      { source: 'Last.fm', loading: true, results: [] }
    ]);
    void this.#searchProvider('MusicBrainz', this.#musicbrainz.searchCoverPictures(artist, album), searchId);
    void this.#searchProvider('Last.fm', this.#lastfm.searchCoverPictures(artist, album), searchId);
  }

  async #searchProvider(
    source: ProviderResults['source'],
    request: Promise<CoverArtSearchResponse>,
    searchId: number
  ): Promise<void> {
    try {
      const { results, warning } = await request;
      if (this.#destroyRef.destroyed || searchId !== this.#searchId) return;
      this.providerResults.update((providers) =>
        providers.map((provider) =>
          provider.source === source ? { source, loading: false, results, warning } : provider
        )
      );
    } catch (error) {
      if (this.#destroyRef.destroyed || searchId !== this.#searchId) return;
      console.error(`Could not search ${source} artwork:`, error);
      this.providerResults.update((providers) =>
        providers.map((provider) =>
          provider.source === source
            ? { source, loading: false, results: [], error: error instanceof Error ? error.message : 'Search failed.' }
            : provider
        )
      );
    }
  }

  protected async addPicture(result: CoverArtSearchResult): Promise<void> {
    const key = `${result.source}:${result.id}`;
    if (this.downloading().has(key)) return;
    this.pictureError.set(undefined);
    this.downloading.update((pending) => new Set(pending).add(key));
    const controller = new AbortController();
    this.#downloads.add(controller);
    try {
      const response = await fetch(result.originalUrl, { signal: controller.signal });
      if (!response.ok) throw new Error(`Image download failed (${response.status}).`);
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (this.#destroyRef.destroyed) return;
      const format = imageFormat(bytes);
      this.pictures.update((pictures) => [
        ...pictures,
        this.#makePicture(
          {
            data: bytes,
            format,
            type: 'Cover (front)',
            description: `${result.artist} - ${result.album}`
          },
          `Cover from ${result.source}: ${result.artist} - ${result.album}`
        )
      ]);
    } catch (error) {
      if (this.#destroyRef.destroyed) return;
      console.error('Could not download artwork:', error);
      this.pictureError.set(
        `Could not download artwork from ${result.source}. The image server may block browser access. ${error instanceof Error ? error.message : ''}`
      );
    } finally {
      this.#downloads.delete(controller);
      if (!this.#destroyRef.destroyed)
        this.downloading.update((pending) => {
          const next = new Set(pending);
          next.delete(key);
          return next;
        });
    }
  }

  #makePicture(picture: IPicture, alt: string): EditablePicture {
    const url = URL.createObjectURL(new Blob([new Uint8Array(picture.data)], { type: picture.format }));
    this.#imageUrls.push(url);
    const { format, description, type, name } = picture;
    return {
      id: this.#nextPictureId++,
      picture,
      url,
      alt,
      details: metadataEntries({ format, description, type, name })
    };
  }

  protected async save(): Promise<void> {
    const handle = this.data.track.fileHandle;
    const file = this.#file;
    const original = this.#originalCommon;
    if (!handle || !file || !original || !this.canSave()) return;

    this.saving.set(true);
    this.saveError.set(undefined);
    try {
      if (typeof handle.requestPermission !== 'function') {
        this.saveError.set('This browser cannot grant write permission for the original file.');
        return;
      }
      const permission = await handle.requestPermission({ mode: 'readwrite' });
      if (permission !== 'granted') {
        this.saveError.set('Permission to write this file was not granted.');
        return;
      }

      const changes = commonMetadataTagPatch(this.#model(), original);
      if (this.replacesId3()) {
        const patch = commonMetadataReplacementPatch(this.#model(), original);
        patch.picture = this.pictures().map((entry) => entry.picture);
        await this.#tagsService.writeTags(file, handle, patch, true);
      } else {
        if (this.picturesChanged()) changes.picture = this.pictures().map((entry) => entry.picture);
        await this.#tagsService.writeTags(file, handle, changes);
      }
      this.saved.set(true);
      try {
        const updated = await this.#libraryService.updateTrackAfterTagWrite(this.data.track);
        this.#dialogRef.close(updated);
      } catch (error) {
        console.error('Tags were written, but library metadata could not be refreshed:', error);
        const message = error instanceof Error ? error.message : 'Unknown error';
        this.saveError.set(`Tags were written, but library metadata could not be refreshed: ${message}`);
      }
    } catch (error) {
      console.error('Could not write file metadata:', error);
      this.saveError.set(error instanceof Error ? error.message : 'Could not write file metadata.');
    } finally {
      this.saving.set(false);
    }
  }

  async #load(): Promise<void> {
    try {
      if (!this.data.file) {
        this.error.set('The original file is unavailable because this library entry has no saved file handle.');
        return;
      }
      const file = await this.data.file;
      if (this.#destroyRef.destroyed) return;
      const metadata = await this.#tagsService.extractAllMetadata(file);
      if (this.#destroyRef.destroyed) return;
      this.#file = file;
      this.#originalCommon = metadata.common;
      const container = metadata.format.container ?? '';
      this.replacesId3.set(container === 'MPEG' || container === 'WAVE' || container.startsWith('ADTS/'));
      this.#model.set(commonMetadataFormModel(metadata.common));
      this.visibleFields.set(visibleCommonFields(metadata.common));
      const commonObjectTags = Object.fromEntries(
        Object.entries(metadata.common).filter(
          ([key, value]) =>
            key !== 'picture' &&
            typeof value === 'object' &&
            Object.keys(value ?? {}).length > 0 &&
            !Object.hasOwn(COMMON_ARRAY_FIELDS, key)
        )
      );
      const formatMetadata = Object.fromEntries(Object.entries(metadata.format).filter(([key]) => key !== 'trackInfo'));
      const pictures = (metadata.common.picture ?? []).map((picture, index) => {
        const description = picture.description || picture.type || picture.name;
        return this.#makePicture(picture, description ? `picture[${index}]: ${description}` : `picture[${index}]`);
      });
      this.pictures.set(pictures);
      this.additionalSections.set([
        ...(Object.keys(commonObjectTags).length > 0
          ? [{ title: 'Common object tags', entries: metadataEntries(commonObjectTags) }]
          : []),
        { title: 'Format', entries: metadataEntries({ format: formatMetadata }) },
        { title: 'Native tags', entries: metadataEntries({ native: metadata.native }) }
      ]);
    } catch (error) {
      console.error('Could not read file metadata:', error);
      this.error.set(error instanceof Error ? error.message : 'Could not read file metadata.');
    } finally {
      this.loading.set(false);
    }
  }
}
