import { Component, DestroyRef, inject, input, output, signal } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatActionList, MatListItem, MatListItemLine, MatListItemTitle } from '@angular/material/list';
import type { ICommonTagsResult } from 'music-metadata';
import { LastfmMetadataService } from '../../services/metadata-service/lastfm/lastfm-metadata.service';
import { MusicbrainzMetadataService } from '../../services/metadata-service/musicbrainz/musicbrainz-metadata.service';
import type {
  TrackMetadataQuery,
  TrackMetadataResult,
  TrackMetadataSearchResponse
} from '../../services/metadata-service/track-metadata-search';
import { trackMetadataQuery } from '../../services/metadata-service/track-metadata-search';
import type { CommonMetadataFormModel } from './common-metadata-fields';

interface ProviderState {
  source: TrackMetadataResult['source'];
  loading: boolean;
  results: TrackMetadataResult[];
  warning?: string;
  error?: string;
}

@Component({
  selector: 'metadata-search',
  imports: [MatButton, MatActionList, MatListItem, MatListItemLine, MatListItemTitle],
  template: `
    <button
      mat-flat-button
      type="button"
      (click)="search()"
    >
      Search for metadata
    </button>
    @if (error(); as message) {
      <p role="alert">{{ message }}</p>
    }
    @for (provider of providers(); track provider.source) {
      <section [attr.aria-label]="provider.source + ' metadata results'">
        <h3>{{ provider.source }}</h3>
        @if (provider.loading) {
          <p role="status">Searching {{ provider.source }}...</p>
        } @else if (provider.error) {
          <p role="alert">Could not search {{ provider.source }}: {{ provider.error }}</p>
        } @else {
          @if (provider.warning) {
            <p role="alert">{{ provider.warning }}</p>
          }
          @if (provider.results.length > 0) {
            <mat-action-list [attr.aria-label]="provider.source + ' metadata matches'">
              @for (result of provider.results; track result.id) {
                <button
                  mat-list-item
                  type="button"
                  [attr.aria-label]="resultLabel(result)"
                  (click)="selected.emit(result.metadata)"
                >
                  <span matListItemTitle>{{ result.title }} — {{ result.artist }}</span>
                  <span matListItemLine>
                    @if (result.album) {
                      {{ result.album }}
                    }
                    @if (result.metadata.year) {
                      ({{ result.metadata.year }})
                    }
                    @if (result.metadata.releaseCountry) {
                      — {{ result.metadata.releaseCountry }}
                    }
                    @if (result.metadata.mbReleaseId) {
                      — Release {{ result.metadata.mbReleaseId }}
                    }
                  </span>
                </button>
              }
            </mat-action-list>
          } @else {
            <p>No metadata found.</p>
          }
        }
      </section>
    }
  `
})
export class MetadataSearchComponent {
  readonly model = input.required<CommonMetadataFormModel>();
  readonly fileName = input.required<string>();
  readonly selected = output<Partial<ICommonTagsResult>>();
  readonly #lastfm = inject(LastfmMetadataService);
  readonly #musicbrainz = inject(MusicbrainzMetadataService);
  readonly #destroyRef = inject(DestroyRef);
  #searchId = 0;
  protected readonly providers = signal<ProviderState[]>([]);
  protected readonly error = signal<string | undefined>(undefined);

  protected resultLabel(result: TrackMetadataResult): string {
    const details = [
      result.album && `from ${result.album}`,
      result.metadata.year,
      result.metadata.releaseCountry,
      result.metadata.mbReleaseId && `release ${result.metadata.mbReleaseId}`
    ].filter(Boolean);
    const description = details.length > 0 ? ', ' + details.join(', ') : '';
    return `Apply metadata for ${result.title} by ${result.artist}${description} from ${result.source}`;
  }

  protected search(): void {
    const fields = this.model().text;
    const value = (key: string) => fields.find((field) => field.key === key)?.value ?? '';
    const query: TrackMetadataQuery = trackMetadataQuery(
      value('title'),
      value('artist'),
      value('album'),
      this.fileName()
    );
    const id = ++this.#searchId;
    this.error.set(undefined);
    this.providers.set([]);
    if (!query.title) {
      this.error.set('Enter a title or provide a filename before searching.');
      return;
    }
    this.providers.set([
      { source: 'MusicBrainz', loading: true, results: [] },
      { source: 'Last.fm', loading: true, results: [] }
    ]);
    void this.#searchProvider('MusicBrainz', () => this.#musicbrainz.searchTrackMetadata(query), id);
    void this.#searchProvider('Last.fm', () => this.#lastfm.searchTrackMetadata(query), id);
  }

  async #searchProvider(
    source: ProviderState['source'],
    request: () => Promise<TrackMetadataSearchResponse>,
    id: number
  ): Promise<void> {
    try {
      const { results, warning } = await request();
      if (this.#destroyRef.destroyed || id !== this.#searchId) return;
      this.providers.update((providers) =>
        providers.map((provider) =>
          provider.source === source ? { source, loading: false, results, warning } : provider
        )
      );
    } catch (error) {
      if (this.#destroyRef.destroyed || id !== this.#searchId) return;
      console.error(`Could not search ${source} metadata:`, error);
      this.providers.update((providers) =>
        providers.map((provider) =>
          provider.source === source
            ? { source, loading: false, results: [], error: error instanceof Error ? error.message : 'Search failed.' }
            : provider
        )
      );
    }
  }
}
