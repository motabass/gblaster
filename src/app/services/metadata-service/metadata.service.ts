import type { WritableSignal } from '@angular/core';
import { inject, Service, signal } from '@angular/core';
import { NgxIndexedDBService } from 'ngx-indexed-db';
import { LocalStorageService } from 'ngx-webstorage';
import { firstValueFrom } from 'rxjs';
import type { MediaTags, MediaTagsCoverPicture } from '../media-tags/media-tags.service';
import { MediaTagsService } from '../media-tags/media-tags.service';
import { LastfmMetadataService } from './lastfm/lastfm-metadata.service';
import { MusicbrainzMetadataService } from './musicbrainz/musicbrainz-metadata.service';
import type { FileData } from '../file-loader/file-loader.helpers';
import { generateFileHash } from './metadata-helper';
import { ProgressService } from '../progress.service';
import type { IFormat } from 'music-metadata';

export interface CoverColor {
  hex?: string;
  textHex?: string;
}

export interface CoverColorPalette {
  vibrant?: CoverColor;
  muted?: CoverColor;
  darkVibrant?: CoverColor;
  darkMuted?: CoverColor;
  lightVibrant?: CoverColor;
  lightMuted?: CoverColor;
}

export interface RemoteCoverArtUrls {
  thumbUrl: string;
  originalUrl: string;
}

export interface TrackMetadata {
  hash: string;
  fileName: string;
  artist?: string;
  title?: string;
  track?: string;
  album?: string;
  year?: string;
  format: IFormat;
  coverUrl: RemoteCoverArtUrls;
  embeddedPicture?: MediaTagsCoverPicture;
  coverColors?: CoverColorPalette;
  /**
  Session-only object URL; never persist this value to IndexedDB.
  */
  cachedBlobUrl?: string;
}

export interface IndexedDbTrackMetadata extends TrackMetadata {
  fileHandle?: FileSystemFileHandle;
}

export interface TrackMetadataResult {
  fromCache: boolean;
  metadata: IndexedDbTrackMetadata;
}

export interface Track {
  file: File;
  fileHandle?: FileSystemFileHandle;
  metadata: TrackMetadata;
}

/**
Extracts, caches, and manages track metadata and embedded cover images.
*/
@Service()
export class MetadataService {
  readonly #id3TagsService = inject(MediaTagsService);
  readonly #lastfmMetadataService = inject(LastfmMetadataService);
  readonly #musicbrainzService = inject(MusicbrainzMetadataService);
  readonly #indexedDBService = inject(NgxIndexedDBService);
  readonly #localStorageService = inject(LocalStorageService);
  readonly #progressService = inject(ProgressService);

  readonly #PLACEHOLDER_URL = 'assets/icons/record.svg';

  readonly #useWebMetainfos = signal(this.#localStorageService.retrieve('useWebMetainfos') ?? true);
  /**
  Whether remote metadata providers are queried for album artwork.
  */
  readonly useWebMetainfos = this.#useWebMetainfos.asReadonly();
  readonly #useTagEmbeddedPicture = signal(this.#localStorageService.retrieve('useTagEmbeddedPicture') ?? true);
  /**
  Whether embedded artwork is eligible to be used as a track cover.
  */
  readonly useTagEmbeddedPicture = this.#useTagEmbeddedPicture.asReadonly();
  readonly #preferTagEmbeddedPicture = signal(this.#localStorageService.retrieve('preferTagEmbeddedPicture') ?? true);
  /**
  Whether embedded artwork takes precedence over remote artwork.
  */
  readonly preferTagEmbeddedPicture = this.#preferTagEmbeddedPicture.asReadonly();

  /**
  Enables or disables remote metadata lookup and persists the preference.
  @param value Whether remote metadata lookup should be enabled.
  */
  setUseWebMetainfos(value: boolean) {
    this.#setPreference(this.#useWebMetainfos, 'useWebMetainfos', value);
  }

  /**
  Enables or disables embedded-tag cover art and persists the preference.
  @param value Whether embedded cover art should be enabled.
  */
  setUseTagEmbeddedPicture(value: boolean) {
    this.#setPreference(this.#useTagEmbeddedPicture, 'useTagEmbeddedPicture', value);
  }

  /**
  Sets whether embedded cover art takes precedence over remote artwork.
  @param value Whether embedded artwork should take precedence.
  */
  setPreferTagEmbeddedPicture(value: boolean) {
    this.#setPreference(this.#preferTagEmbeddedPicture, 'preferTagEmbeddedPicture', value);
  }

  #setPreference(
    preference: WritableSignal<boolean>,
    storageKey: 'useWebMetainfos' | 'useTagEmbeddedPicture' | 'preferTagEmbeddedPicture',
    value: boolean
  ): void {
    preference.set(value);
    this.#localStorageService.store(storageKey, value);
  }

  /**
  Extracts or loads metadata for files, stores new records, and yields tracks.
  @param fileDatas Audio files and their optional file handles to process.
  */
  async *addFilesToLibrary(fileDatas: FileData[]) {
    if (!fileDatas?.length) {
      return;
    }

    this.#progressService.startProcessing(fileDatas.length);
    try {
      for (const fileData of fileDatas) {
        this.#progressService.updateCurrentFile(fileData.file.name);
        const result = await this.#getTrackMetadataFromCacheOrExtract(fileData);
        if (!result?.metadata) {
          this.#progressService.completeFile();
          continue;
        }
        if (!result.fromCache) {
          await this.#addMetadataToIndexedDb(result.metadata);
        }

        const track: Track = {
          file: fileData.file,
          fileHandle: fileData.fileHandle,
          metadata: result.metadata
        };
        this.#progressService.completeFile();
        yield track;
      }
    } finally {
      this.#progressService.reset();
    }
  }

  /**
  Refreshes a library record after its file tags have been written.
  */
  async updateTrackMetadataAfterWrite(
    fileData: FileData,
    previous: IndexedDbTrackMetadata
  ): Promise<IndexedDbTrackMetadata> {
    const [hash, tags] = await Promise.all([
      generateFileHash(fileData.file),
      this.#id3TagsService.extractTags(fileData.file)
    ]);

    if (!tags) {
      throw new Error(`Could not read updated tags from "${fileData.file.name}".`);
    }

    const remoteCoverUrl =
      (await this.#fetchRemoteCoverUrls(fileData.file.name, tags)) ??
      (previous.cachedBlobUrl
        ? { thumbUrl: this.#PLACEHOLDER_URL, originalUrl: this.#PLACEHOLDER_URL }
        : previous.coverUrl);
    this.revokeBlobUrlForTrack(previous);

    const metadata: IndexedDbTrackMetadata = {
      ...previous,
      hash,
      fileName: fileData.file.name,
      fileHandle: fileData.fileHandle,
      coverUrl: remoteCoverUrl,
      embeddedPicture: tags.picture,
      artist: tags.artist,
      title: tags.title,
      track: tags.track?.no?.toString(),
      album: tags.album,
      year: tags.year,
      format: tags.format
    };
    const metadataWithCover = this.applyEmbeddedCoverObjectUrls(metadata);
    await this.#addMetadataToIndexedDb(metadataWithCover);
    return metadataWithCover;
  }

  /**
  Stores track metadata without its session-specific cached blob URL.
  @param metadata Track metadata to store.
  */
  async #addMetadataToIndexedDb(metadata: TrackMetadata) {
    const metadataToStore = { ...metadata };
    // Never persist cachedBlobUrl - blob URLs are session-specific
    delete metadataToStore.cachedBlobUrl;
    await firstValueFrom(this.#indexedDBService.update('library', metadataToStore));
  }

  /**
  Loads cached metadata by file hash or extracts metadata for a new file.
  @param fileData Audio file and its optional file handle.
  */
  async #getTrackMetadataFromCacheOrExtract(fileData: FileData): Promise<TrackMetadataResult | undefined> {
    this.#progressService.updateCurrentFile(fileData.file.name + ' - Generating hash...');
    const hash = await generateFileHash(fileData.file);

    const metadataCache = await firstValueFrom(
      this.#indexedDBService.getByKey<IndexedDbTrackMetadata>('library', hash)
    );

    if (metadataCache) {
      const cachedMetadata: IndexedDbTrackMetadata = {
        ...metadataCache,
        fileName: fileData.file.name,
        fileHandle: fileData.fileHandle
      };
      const metadataWithCover = this.applyEmbeddedCoverObjectUrls(cachedMetadata);
      const metadata: IndexedDbTrackMetadata = {
        ...metadataWithCover,
        fileName: fileData.file.name,
        fileHandle: fileData.fileHandle
      };
      return { metadata, fromCache: true };
    }

    return this.#extractTrackMetadata(fileData, hash);
  }

  /**
  Extracts tags and cover art for a file and constructs its library metadata.
  @param fileData Audio file and its optional file handle.
  @param hash Hash used to identify the file in the library.
  */
  async #extractTrackMetadata(fileData: FileData, hash: string): Promise<TrackMetadataResult | undefined> {
    this.#progressService.updateCurrentFile(fileData.file.name + ' - Reading tags...');
    const tags = await this.#id3TagsService.extractTags(fileData.file);

    if (!tags) {
      return undefined;
    }

    const coverUrls = await this.#fetchRemoteCoverUrls(fileData.file.name, tags);

    const metadata: IndexedDbTrackMetadata = {
      hash,
      fileName: fileData.file.name,
      fileHandle: fileData.fileHandle,
      coverUrl: coverUrls ?? {
        thumbUrl: this.#PLACEHOLDER_URL,
        originalUrl: this.#PLACEHOLDER_URL
      },
      embeddedPicture: tags.picture,
      artist: tags.artist,
      title: tags.title,
      track: tags.track?.no?.toString(),
      album: tags.album,
      year: tags.year,
      format: tags.format
    };

    return { metadata: this.applyEmbeddedCoverObjectUrls(metadata), fromCache: false };
  }

  /**
  Looks up remote album artwork using the configured metadata providers.
  @param fileName Name of the file being processed, for progress reporting.
  @param tags Extracted tags used to identify the album.
  */
  async #fetchRemoteCoverUrls(fileName: string, tags: MediaTags): Promise<RemoteCoverArtUrls | undefined> {
    if (!this.useWebMetainfos() || !tags.artist || !tags.album) {
      return undefined;
    }

    this.#progressService.updateCurrentFile(fileName + ' - Getting cover pictures...');
    const coverUrls = await this.#lastfmMetadataService.getCoverPictureUrls(tags);
    return coverUrls ?? (await this.#musicbrainzService.getCoverPictureUrls(tags));
  }

  /**
  Determines whether embedded artwork should replace the remote cover.
  @param metadata Track metadata whose artwork settings should be evaluated.
  */
  #shouldUseEmbeddedPicture(metadata: TrackMetadata): boolean {
    return !!(
      metadata.embeddedPicture &&
      this.useTagEmbeddedPicture() &&
      (metadata.coverUrl.thumbUrl === this.#PLACEHOLDER_URL || this.preferTagEmbeddedPicture())
    );
  }

  /**
  Creates a browser object URL for an embedded cover image.
  @param embeddedPicture Embedded picture data and MIME type.
  */
  #createObjectUrlFromEmbeddedPicture(embeddedPicture: MediaTagsCoverPicture): string {
    const blob = new Blob([embeddedPicture.data], { type: embeddedPicture.format });
    return URL.createObjectURL(blob);
  }

  /**
  Applies a cached or newly created object URL for preferred embedded art.
  @param meta Track metadata to update with embedded artwork.
  */
  applyEmbeddedCoverObjectUrls(meta: TrackMetadata): TrackMetadata {
    const embeddedPicture = meta.embeddedPicture;
    if (!embeddedPicture || !this.#shouldUseEmbeddedPicture(meta)) {
      return meta;
    }

    // Reuse cached blob URL if it exists to prevent creating duplicates
    if (meta.cachedBlobUrl) {
      return {
        ...meta,
        coverUrl: { thumbUrl: meta.cachedBlobUrl, originalUrl: meta.cachedBlobUrl }
      };
    }

    // Create new blob URL and cache it
    const objectUrl = this.#createObjectUrlFromEmbeddedPicture(embeddedPicture);
    return {
      ...meta,
      cachedBlobUrl: objectUrl,
      coverUrl: { thumbUrl: objectUrl, originalUrl: objectUrl }
    };
  }

  /**
  Revokes cached blob URLs for tracks with embedded pictures.
  Call when tracks are removed or the entire library is cleared.
  @param tracks Tracks whose cached cover URLs should be released.
  */
  revokeBlobUrlsForTracks(tracks: TrackMetadata[]): void {
    for (const track of tracks) {
      this.revokeBlobUrlForTrack(track);
    }
  }

  /**
  Revokes the cached blob URL for one track.
  @param track Track whose cached cover URL should be released.
  */
  revokeBlobUrlForTrack(track: TrackMetadata): void {
    if (!track.cachedBlobUrl) {
      return;
    }

    const cachedBlobUrl = track.cachedBlobUrl;
    URL.revokeObjectURL(cachedBlobUrl);
    track.cachedBlobUrl = undefined;
    if (track.coverUrl.thumbUrl === cachedBlobUrl) {
      track.coverUrl.thumbUrl = this.#PLACEHOLDER_URL;
    }
    if (track.coverUrl.originalUrl === cachedBlobUrl) {
      track.coverUrl.originalUrl = this.#PLACEHOLDER_URL;
    }
  }
}
