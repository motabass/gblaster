import { Component, DestroyRef, effect, inject, input, output, signal } from '@angular/core';
import { MatButton } from '@angular/material/button';
import {
  MatExpansionPanel,
  MatExpansionPanelContent,
  MatExpansionPanelHeader,
  MatExpansionPanelTitle
} from '@angular/material/expansion';
import type { IPicture } from 'music-metadata';
import { LastfmMetadataService } from '../../services/metadata-service/lastfm/lastfm-metadata.service';
import { MusicbrainzMetadataService } from '../../services/metadata-service/musicbrainz/musicbrainz-metadata.service';
import type { CoverArtSearchResponse, CoverArtSearchResult } from '../../services/metadata-service/cover-art-search';
import type { MetadataEntry } from './metadata-entries';
import { metadataEntries } from './metadata-entries';

interface EditablePicture {
  url: string;
  alt: string;
  id: number;
  picture: IPicture;
  details: MetadataEntry[];
}

interface ImageDimensions {
  width: number;
  height: number;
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

/**
Displays embedded pictures and provides artwork search and editing.
*/
@Component({
  selector: 'metadata-artwork-editor',
  imports: [MatButton, MatExpansionPanel, MatExpansionPanelContent, MatExpansionPanelHeader, MatExpansionPanelTitle],
  templateUrl: './metadata-artwork-editor.component.html',
  styleUrl: './metadata-artwork-editor.component.scss'
})
export class MetadataArtworkEditorComponent {
  readonly initialPictures = input.required<IPicture[]>();
  readonly artist = input.required<() => string>();
  readonly album = input.required<() => string>();
  readonly picturesChange = output<IPicture[]>();
  readonly pendingDownloadsChange = output<number>();

  readonly #lastfm = inject(LastfmMetadataService);
  readonly #musicbrainz = inject(MusicbrainzMetadataService);
  readonly #destroyRef = inject(DestroyRef);
  readonly #imageUrls: string[] = [];
  readonly #downloads = new Set<AbortController>();
  #searchId = 0;
  #nextPictureId = 0;

  protected readonly pictures = signal<EditablePicture[]>([]);
  protected readonly downloading = signal<Set<string>>(new Set());
  protected readonly providerResults = signal<ProviderResults[]>([]);
  protected readonly failedImages = signal<Set<string>>(new Set());
  protected readonly imageDimensions = signal<Map<string, ImageDimensions>>(new Map());
  protected readonly pictureError = signal<string | undefined>(undefined);
  protected readonly searchError = signal<string | undefined>(undefined);

  constructor() {
    effect(() => {
      this.pictures.set(
        this.initialPictures().map((picture, index) => {
          const description = picture.description || picture.type || picture.name;
          return this.#makePicture(picture, description ? `picture[${index}]: ${description}` : `picture[${index}]`);
        })
      );
    });

    this.#destroyRef.onDestroy(() => {
      for (const controller of this.#downloads) controller.abort();
      for (const url of this.#imageUrls) URL.revokeObjectURL(url);
    });
  }

  protected markImageFailed(url: string): void {
    this.failedImages.update((failed) => new Set(failed).add(url));
  }

  protected markImageLoaded(url: string, event: Event): void {
    const image = event.target;
    if (!(image instanceof HTMLImageElement)) return;
    this.imageDimensions.update((dimensions) =>
      new Map(dimensions).set(url, { width: image.naturalWidth, height: image.naturalHeight })
    );
  }

  protected removePicture(id: number, focusTarget: { focus(): void }): void {
    focusTarget.focus();
    const pictures = this.pictures().filter((picture) => picture.id !== id);
    this.pictures.set(pictures);
    this.picturesChange.emit(pictures.map(({ picture }) => picture));
  }

  protected searchPictures(): void {
    const artist = this.artist()().trim();
    const album = this.album()().trim();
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
    this.pendingDownloadsChange.emit(this.#downloads.size);
    try {
      const response = await fetch(result.originalUrl, { signal: controller.signal });
      if (!response.ok) throw new Error(`Image download failed (${response.status}).`);
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (this.#destroyRef.destroyed) return;
      const format = imageFormat(bytes);
      const picture: IPicture = {
        data: bytes,
        format,
        type: 'Cover (front)',
        description: `${result.artist} - ${result.album}`
      };
      const pictures = [
        ...this.pictures(),
        this.#makePicture(picture, `Cover from ${result.source}: ${result.artist} - ${result.album}`)
      ];
      this.pictures.set(pictures);
      this.picturesChange.emit(pictures.map(({ picture: entry }) => entry));
    } catch (error) {
      if (this.#destroyRef.destroyed) return;
      console.error('Could not download artwork:', error);
      this.pictureError.set(
        `Could not download artwork from ${result.source}. The image server may block browser access. ${error instanceof Error ? error.message : ''}`
      );
    } finally {
      this.#downloads.delete(controller);
      this.pendingDownloadsChange.emit(this.#downloads.size);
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
}
