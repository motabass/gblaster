import type { OnDestroy } from '@angular/core';
import { Service } from '@angular/core';
import type { IAudioMetadata, IFormat, TagPatch } from 'music-metadata';
import { updateBuffer } from 'music-metadata';
import type { MediaTagsWorker } from './media-tags.worker';
import { createComlinkWorker } from '../comlink-worker';

export type FullFileMetadata = Pick<IAudioMetadata, 'native' | 'format'> & {
  common: Omit<IAudioMetadata['common'], 'getArtist' | 'getArtists'>;
};

export interface MediaTags {
  picture?: MediaTagsCoverPicture;
  artist?: string;
  title?: string;
  album?: string;
  track?: { no?: number | null; of?: number | null };
  year?: string;
  format: IFormat;
}

export interface MediaTagsCoverPicture {
  data: Uint8Array<ArrayBuffer>;
  format: string;
}

/**
Extracts media tags in a worker.
*/
@Service()
export class MediaTagsService implements OnDestroy {
  readonly #worker: ReturnType<typeof createComlinkWorker<MediaTagsWorker>>;
  readonly #pendingRequests = new Set<(error: Error) => void>();
  #unavailable: Error | undefined;

  /**
  Creates the media tags worker.
  */
  constructor() {
    this.#worker = createComlinkWorker<MediaTagsWorker>(
      new Worker(new URL('media-tags.worker', import.meta.url), { type: 'module' }),
      this.#handleError
    );
  }

  /**
  Extracts tags from a file, rejecting if extraction fails or times out.
  @param file Audio file whose tags should be extracted.
  @param timeoutMs Maximum time to wait for extraction, in milliseconds.
  */
  async extractTags(file: File, timeoutMs = 30_000): Promise<MediaTags | undefined> {
    return this.#request<MediaTags | undefined>(() => this.#worker.remote.extractTags(file), timeoutMs);
  }

  /**
  Reads all file metadata without consulting or updating the library cache.
  */
  async extractAllMetadata(file: File, timeoutMs = 30_000): Promise<FullFileMetadata> {
    const metadata = await this.#request<FullFileMetadata>(
      () => this.#worker.remote.extractAllMetadata(file),
      timeoutMs
    );
    if (!metadata) {
      throw new Error('Metadata worker returned no metadata');
    }
    return metadata;
  }

  /**
  Writes an edited common-tag patch back to the original file handle.
  */
  async writeTags(file: File, handle: FileSystemFileHandle, patch: TagPatch, replaceId3 = false): Promise<void> {
    const updatedBuffer = await updateBuffer(file, patch, replaceId3 ? { replaceId3: true } : undefined);
    const fileBuffer = new Uint8Array(new ArrayBuffer(updatedBuffer.byteLength));
    fileBuffer.set(updatedBuffer);
    const writable = await handle.createWritable();

    try {
      await writable.write(fileBuffer);
      await writable.close();
    } catch (error) {
      try {
        await writable.abort();
      } catch (abortError) {
        console.error('Could not abort the failed metadata write:', abortError);
      }
      throw error;
    }
  }

  #request<T>(operation: () => Promise<T>, timeoutMs: number): Promise<T> {
    if (this.#unavailable) {
      return Promise.reject(this.#unavailable);
    }

    return new Promise<T>((resolve, reject) => {
      const cleanup = () => {
        clearTimeout(timeoutId);
        this.#pendingRequests.delete(rejectRequest);
      };
      const rejectRequest = (error: Error) => {
        cleanup();
        reject(error);
      };
      const timeoutId = setTimeout(() => rejectRequest(new Error('Metadata extraction timed out')), timeoutMs);
      this.#pendingRequests.add(rejectRequest);
      void (async () => {
        try {
          const result = await operation();
          cleanup();
          resolve(result);
        } catch (error) {
          cleanup();
          reject(error instanceof Error ? error : new Error(String(error)));
        }
      })();
    });
  }

  #handleError = (error: Error): void => {
    console.error('Metadata worker error:', error);
    this.#rejectPending(error);
  };

  #rejectPending(error: Error): void {
    this.#unavailable = error;
    for (const reject of this.#pendingRequests) {
      reject(error);
    }
  }

  /**
  Terminates the worker and rejects pending work.
  */
  ngOnDestroy(): void {
    this.#rejectPending(new Error('Service was destroyed'));
    this.#worker.terminate();
  }
}
