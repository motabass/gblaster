import type { OnDestroy } from '@angular/core';
import { Service } from '@angular/core';
import type { IAudioMetadata, IFormat, TagPatch } from 'music-metadata';
import { updateBuffer } from 'music-metadata';

export type FullFileMetadata = Pick<IAudioMetadata, 'native' | 'format'> & {
  common: Omit<IAudioMetadata['common'], 'getArtist' | 'getArtists'>;
};

export interface Id3Tags {
  picture?: Id3CoverPicture;
  artist?: string;
  title?: string;
  album?: string;
  track?: { no?: number | null; of?: number | null };
  year?: string;
  format: IFormat;
}

export interface Id3CoverPicture {
  data: Uint8Array<ArrayBuffer>;
  format: string;
}

export interface TagsWorkerRequest {
  id: string;
  file: File;
  mode?: 'tags';
}

export interface FullMetadataWorkerRequest {
  id: string;
  file: File;
  mode: 'full';
}

export interface TagsWorkerResponse {
  id: string;
  tags?: Id3Tags;
  error?: string;
}

export interface FullMetadataWorkerResponse {
  id: string;
  metadata?: FullFileMetadata;
  error?: string;
}

/**
Extracts ID3 tags in a worker and resolves requests by their generated IDs.
*/
@Service()
export class Id3TagsService implements OnDestroy {
  readonly #worker: Worker;
  #nextId = 0;
  readonly #pendingRequests = new Map<
    string,
    {
      resolve: (response: unknown) => void;
      reject: (error: Error) => void;
    }
  >();

  /**
  Creates the metadata worker and registers its message and error handlers.
  */
  constructor() {
    this.#worker = new Worker(new URL('metadata.worker', import.meta.url), {
      type: 'module'
    });
    this.#worker.addEventListener('message', this.#handleMessage);
    this.#worker.addEventListener('error', this.#handleError);
  }

  /**
  Extracts tags from a file, rejecting if extraction fails or times out.
  @param file Audio file whose tags should be extracted.
  @param timeoutMs Maximum time to wait for extraction, in milliseconds.
  */
  async extractTags(file: File, timeoutMs = 30_000): Promise<Id3Tags | undefined> {
    const response = await this.#request<TagsWorkerResponse>(file, 'tags', timeoutMs);
    return response.tags;
  }

  /**
  Reads all file metadata without consulting or updating the library cache.
  */
  async extractAllMetadata(file: File, timeoutMs = 30_000): Promise<FullFileMetadata> {
    const response = await this.#request<FullMetadataWorkerResponse>(file, 'full', timeoutMs);
    if (!response.metadata) {
      throw new Error('Metadata worker returned no metadata');
    }
    return response.metadata;
  }

  /**
  Writes an edited common-tag patch back to the original file handle.
  */
  async writeTags(file: File, handle: FileSystemFileHandle, patch: TagPatch): Promise<void> {
    const updatedBuffer = await updateBuffer(file, patch);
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

  #request<TResponse extends TagsWorkerResponse | FullMetadataWorkerResponse>(
    file: File,
    mode: 'tags' | 'full',
    timeoutMs: number
  ): Promise<TResponse> {
    if (!this.#worker) {
      return Promise.reject(new Error('Metadata worker is not available'));
    }

    const id = `id-${this.#nextId++}`;

    return new Promise<TResponse>((resolve, reject) => {
      // Set timeout to avoid hanging promises
      const timeoutId = setTimeout(() => {
        this.#pendingRequests.delete(id);
        reject(new Error('Metadata extraction timed out'));
      }, timeoutMs);

      this.#pendingRequests.set(id, {
        resolve: (response) => {
          clearTimeout(timeoutId);
          resolve(response as TResponse);
        },
        reject: (error) => {
          clearTimeout(timeoutId);
          reject(error);
        }
      });

      try {
        this.#worker.postMessage({ id, file, mode });
      } catch (error) {
        this.#pendingRequests.delete(id);
        clearTimeout(timeoutId);
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    });
  }

  /**
  Resolves or rejects the pending request identified by a worker response.
  */
  #handleMessage = (event: MessageEvent<TagsWorkerResponse | FullMetadataWorkerResponse>): void => {
    const { id, error } = event.data;
    const request = this.#pendingRequests.get(id);

    if (!request) {
      return;
    }

    this.#pendingRequests.delete(id);

    if (error) {
      request.reject(new Error(error));
    } else {
      request.resolve(event.data);
    }
  };

  /**
  Rejects all pending extraction requests after a worker-level error.
  */
  #handleError = (event: ErrorEvent): void => {
    console.error('Worker error:', event);
    // Reject all pending requests on catastrophic worker error
    for (const [id, request] of this.#pendingRequests) {
      request.reject(new Error(event.message || 'Unknown worker error'));
      this.#pendingRequests.delete(id);
    }
  };

  /**
  Removes worker listeners, terminates the worker, and rejects pending work.
  */
  ngOnDestroy(): void {
    if (this.#worker) {
      this.#worker.removeEventListener('message', this.#handleMessage);
      this.#worker.removeEventListener('error', this.#handleError);
      this.#worker.terminate();
    }

    // Reject any pending requests
    for (const request of this.#pendingRequests.values()) {
      request.reject(new Error('Service was destroyed'));
    }
    this.#pendingRequests.clear();
  }
}
