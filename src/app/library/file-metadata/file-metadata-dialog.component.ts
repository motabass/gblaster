import type { OnInit } from '@angular/core';
import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { form } from '@angular/forms/signals';
import {
  MAT_DIALOG_DATA,
  MatDialogActions,
  MatDialogClose,
  MatDialogContent,
  MatDialogRef,
  MatDialogTitle
} from '@angular/material/dialog';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { MatSnackBar } from '@angular/material/snack-bar';
import {
  MatExpansionPanel,
  MatExpansionPanelContent,
  MatExpansionPanelHeader,
  MatExpansionPanelTitle
} from '@angular/material/expansion';
import type { ICommonTagsResult, IPicture } from 'music-metadata';
import { MediaTagsService } from '../../services/media-tags/media-tags.service';
import type { IndexedDbTrackMetadata } from '../../services/metadata-service/metadata.service';
import { LibraryService } from '../library.service';
import { COMMON_ARRAY_FIELDS, commonMetadataFormModel, visibleCommonFields } from './common-metadata-fields';
import { commonMetadataReplacementPatch, commonMetadataTagPatch } from './common-metadata-tag-patch';
import type { MetadataEntry } from './metadata-entries';
import { metadataEntries } from './metadata-entries';
import { CommonMetadataEditorComponent } from './common-metadata-editor.component';
import { MetadataArtworkEditorComponent } from './metadata-artwork-editor.component';

export { metadataEntries } from './metadata-entries';

export interface FileMetadataDialogData {
  track: IndexedDbTrackMetadata;
  file?: Promise<File>;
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
    CommonMetadataEditorComponent,
    MetadataArtworkEditorComponent
  ],
  templateUrl: './file-metadata-dialog.component.html',
  styleUrl: './file-metadata-dialog.component.scss'
})
export class FileMetadataDialogComponent implements OnInit {
  protected readonly data = inject<FileMetadataDialogData>(MAT_DIALOG_DATA);
  readonly #tagsService = inject(MediaTagsService);
  readonly #libraryService = inject(LibraryService);
  readonly #dialogRef = inject(MatDialogRef<FileMetadataDialogComponent, IndexedDbTrackMetadata>);
  readonly #snackBar = inject(MatSnackBar);
  readonly #destroyRef = inject(DestroyRef);
  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly saved = signal(false);
  protected readonly error = signal<string | undefined>(undefined);
  protected readonly saveError = signal<string | undefined>(undefined);
  protected readonly replacesId3 = signal(false);
  protected readonly pictures = signal<IPicture[]>([]);
  protected readonly initialPictures = signal<IPicture[]>([]);
  protected readonly pendingDownloads = signal(0);
  protected readonly picturesChanged = computed(() => {
    const pictures = this.pictures();
    const original = this.originalCommon()?.picture ?? [];
    return pictures.length !== original.length || pictures.some((entry, index) => entry !== original[index]);
  });
  #file?: File;
  protected readonly originalCommon = signal<ICommonTagsResult | undefined>(undefined);
  readonly #model = signal(commonMetadataFormModel({}));
  protected readonly commonForm = form(this.#model);
  protected readonly commonFields = this.#model.asReadonly();
  protected readonly visibleFields = signal(visibleCommonFields({}));
  protected readonly hasChanges = computed(() => {
    const original = this.originalCommon();
    return (
      !!original && (this.picturesChanged() || Object.keys(commonMetadataTagPatch(this.#model(), original)).length > 0)
    );
  });
  protected readonly canSave = computed(
    () =>
      !this.loading() &&
      !this.saving() &&
      !this.saved() &&
      this.pendingDownloads() === 0 &&
      !this.error() &&
      this.hasChanges() &&
      !!this.data.track.fileHandle
  );
  protected readonly additionalSections = signal<{ title: string; entries: MetadataEntry[] }[]>([]);

  ngOnInit(): void {
    void this.#load();
  }

  protected addCommonField(key: string): void {
    const field = [...this.#model().text, ...this.#model().number, ...this.#model().boolean, ...this.#model().arrays]
      .map((candidate) => candidate.key)
      .find((candidate) => candidate === key && !this.visibleFields().has(candidate));
    if (field) this.visibleFields.update((visible) => new Set(visible).add(field));
  }

  protected applyMetadata(metadata: Partial<ICommonTagsResult>): void {
    this.#model.update((model) => ({
      text: model.text.map((field) => {
        const value = metadata[field.key];
        return typeof value === 'string' && value !== '' ? { ...field, value } : field;
      }),
      number: model.number.map((field) => {
        const value = metadata[field.key];
        return typeof value === 'number' && Number.isFinite(value) ? { ...field, value } : field;
      }),
      boolean: model.boolean.map((field) => {
        const value = metadata[field.key];
        return typeof value === 'boolean' ? { ...field, value } : field;
      }),
      arrays: model.arrays.map((field) => {
        const value = metadata[field.key];
        return Array.isArray(value) && value.length > 0 ? { ...field, value: [...value] } : field;
      })
    }));
    this.visibleFields.update((visible) => new Set([...visible, ...visibleCommonFields(metadata)]));
  }

  protected readonly artist = (): string => {
    return this.#model().text.find((field) => field.key === 'artist')?.value ?? '';
  };

  protected readonly album = (): string => {
    return this.#model().text.find((field) => field.key === 'album')?.value ?? '';
  };

  protected async save(): Promise<void> {
    const handle = this.data.track.fileHandle;
    const file = this.#file;
    const original = this.originalCommon();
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
        patch.picture = this.pictures();
        await this.#tagsService.writeTags(file, handle, patch, true);
      } else {
        if (this.picturesChanged()) changes.picture = this.pictures();
        await this.#tagsService.writeTags(file, handle, changes);
      }
      this.saved.set(true);
      this.#snackBar.open(`Metadata saved to ${file.name}.`, undefined, { duration: 4000 });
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
      this.originalCommon.set(metadata.common);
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
      const pictures = metadata.common.picture ?? [];
      this.initialPictures.set(pictures);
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
