import { inject, Service, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { IndexedDbTrackMetadata } from '../services/metadata-service/metadata.service';
import { MetadataService } from '../services/metadata-service/metadata.service';
import { NgxIndexedDBService } from 'ngx-indexed-db';

/**
Loads and removes track metadata stored in the IndexedDB music library.
*/
@Service()
export class LibraryService {
  readonly #indexedDbService = inject(NgxIndexedDBService);
  readonly #metadataService = inject(MetadataService);

  readonly #isLoading = signal<boolean>(false);
  /**
  Whether a library read is currently in progress.
  */
  readonly isLoading = this.#isLoading.asReadonly();
  readonly #indexedDbTracks = signal<IndexedDbTrackMetadata[]>([]);
  /**
  Track metadata currently loaded from the IndexedDB library.
  */
  readonly indexedDbTracks = this.#indexedDbTracks.asReadonly();

  /**
  Loads all library records and reuses or creates embedded-cover blob URLs.
  */
  async loadLibraryFromDb(): Promise<IndexedDbTrackMetadata[]> {
    try {
      this.#isLoading.set(true);

      const result = await firstValueFrom(this.#indexedDbService.getAll<IndexedDbTrackMetadata>('library'));
      const currentTracks = this.indexedDbTracks();

      // Create a Map of existing tracks by hash for quick lookup
      const existingTracksMap = new Map(currentTracks.map((t) => [t.hash, t]));

      // Only reuse the blob URL itself; preferences and cover selection are re-applied below.
      const tracksWithBlobUrls = result.map((track) => {
        const existingTrack = existingTracksMap.get(track.hash);

        // If track already exists with a cached blob URL, preserve it for reuse.
        if (existingTrack?.cachedBlobUrl) {
          return this.#metadataService.applyEmbeddedCoverObjectUrls({
            ...track,
            cachedBlobUrl: existingTrack.cachedBlobUrl
          });
        }

        return this.#metadataService.applyEmbeddedCoverObjectUrls(track);
      });

      this.#indexedDbTracks.set(tracksWithBlobUrls);
      return tracksWithBlobUrls;
    } catch (error) {
      console.error('Error loading library data:', error);
      this.#indexedDbTracks.set([]);
      throw error; // Re-throw für Caller
    } finally {
      this.#isLoading.set(false);
    }
  }

  /**
  Clears every library record and removes them from the in-memory track list.
  */
  async clearLibrary(): Promise<void> {
    await firstValueFrom(this.#indexedDbService.clear('library'));
    this.#metadataService.revokeBlobUrlsForTracks(this.indexedDbTracks());
    this.#indexedDbTracks.set([]);
  }

  /**
  Deletes the given tracks from IndexedDB and releases their cover blob URLs.
  @param tracks Tracks to delete from the library.
  */
  async removeTracks(tracks: IndexedDbTrackMetadata[]): Promise<void> {
    await Promise.all(tracks.map((track) => firstValueFrom(this.#indexedDbService.delete('library', track.hash))));

    for (const track of tracks) {
      this.#metadataService.revokeBlobUrlForTrack(track);
    }

    const removedHashes = new Set(tracks.map((track) => track.hash));
    this.#indexedDbTracks.set(this.indexedDbTracks().filter((track) => !removedHashes.has(track.hash)));
  }

  /**
  Replaces a track's cached metadata after its source file has been edited.
  */
  async updateTrackAfterTagWrite(track: IndexedDbTrackMetadata): Promise<IndexedDbTrackMetadata> {
    const handle = track.fileHandle;
    if (!handle) {
      throw new Error('The original file is unavailable because this library entry has no saved file handle.');
    }

    const file = await handle.getFile();
    const updated = await this.#metadataService.updateTrackMetadataAfterWrite({ file, fileHandle: handle }, track);
    if (updated.hash !== track.hash) {
      await firstValueFrom(this.#indexedDbService.delete('library', track.hash));
    }

    this.#indexedDbTracks.update((current) =>
      current.map((candidate) => (candidate.hash === track.hash ? updated : candidate))
    );
    return updated;
  }
}
