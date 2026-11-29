import { HttpClient } from '@angular/common/http';
import { inject, Service } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { MediaTags } from '../../media-tags/media-tags.service';
import type { RemoteCoverArtUrls } from '../metadata.service';
import { ensureHttps } from '../metadata-helper';
import type { CoverArtSearchResponse, CoverArtSearchResult } from '../cover-art-search';
import { COVER_ART_SEARCH_LIMIT } from '../cover-art-search';

interface LastfmImage {
  '#text': string;
  size: string;
}

interface LastfmAlbum {
  name: string;
  artist: string;
  image: LastfmImage[];
}

interface LastfmSuccessResponse {
  album: LastfmAlbum;
}

interface LastfmErrorResponse {
  error: number;
  message: string;
}

type LastfmResponse = LastfmSuccessResponse | LastfmErrorResponse;

interface LastfmSearchResponse {
  results: {
    albummatches: { album: LastfmAlbum[] | LastfmAlbum };
  };
}

/**
Retrieves remote album artwork through the Last.fm API.
*/
@Service()
export class LastfmMetadataService {
  readonly #http = inject(HttpClient);

  readonly #LASTFM_API_KEY = '3a67934408152a2fc3f7216c022ec1df';
  readonly #API_URL = 'https://ws.audioscrobbler.com/2.0/';

  async searchCoverPictures(artist: string, album: string): Promise<CoverArtSearchResponse> {
    const url = this.#buildApiUrl('album.search', { album, limit: String(COVER_ART_SEARCH_LIMIT) });
    const response = await firstValueFrom(this.#http.get<LastfmSearchResponse | LastfmErrorResponse>(url));
    if ('error' in response) throw new Error(response.message);
    const matches = response.results.albummatches.album;
    const albums = Array.isArray(matches) ? matches : [matches];
    const results: CoverArtSearchResult[] = [];
    for (const [index, item] of albums.slice(0, COVER_ART_SEARCH_LIMIT).entries()) {
      if (!item) continue;
      const urls = this.#extractCoverUrls({ album: item });
      if (!urls) continue;
      results.push({
        ...urls,
        id: JSON.stringify([item.artist, item.name, index]),
        source: 'Last.fm',
        artist: item.artist,
        album: item.name
      });
    }
    return {
      results: results.toSorted(
        (a, b) =>
          Number(b.artist.toLowerCase() === artist.toLowerCase()) -
          Number(a.artist.toLowerCase() === artist.toLowerCase())
      )
    };
  }

  /**
  Finds thumbnail and original cover URLs for an album described by its tags.
  @param tags Track tags containing the artist and album names.
  */
  async getCoverPictureUrls(tags: MediaTags): Promise<RemoteCoverArtUrls | undefined> {
    if (!tags.artist || !tags.album) {
      return undefined;
    }

    try {
      const data = await this.#fetchAlbumInfo(tags.artist, tags.album);
      return this.#extractCoverUrls(data);
    } catch (error) {
      console.warn('Failed to query Last.fm', error);
      return undefined;
    }
  }

  /**
  Requests album information from Last.fm for the given artist and album.
  @param artist Album artist name.
  @param album Album title.
  */
  async #fetchAlbumInfo(artist: string, album: string): Promise<LastfmResponse> {
    const url = this.#buildApiUrl('album.getinfo', {
      artist,
      album
    });

    return firstValueFrom(this.#http.get<LastfmResponse>(url));
  }

  /**
  Builds a Last.fm API URL with authentication, response format, and parameters.
  @param method Last.fm API method name.
  @param params Additional API query parameters.
  */
  #buildApiUrl(method: string, params: Record<string, string>): string {
    const queryParams = new URLSearchParams({
      method,
      api_key: this.#LASTFM_API_KEY,
      format: 'json',
      ...params
    });

    return `${this.#API_URL}?${queryParams.toString()}`;
  }

  /**
  Selects suitable thumbnail and full-size artwork URLs from an API response.
  @param data Last.fm response to inspect.
  */
  #extractCoverUrls(data: LastfmResponse): RemoteCoverArtUrls | undefined {
    if ('error' in data || !('album' in data)) {
      return undefined;
    }

    const images = data.album.image;
    if (!images || images.length === 0) {
      return undefined;
    }

    // Find images by size
    const smallImage =
      images.find((img) => img.size === 'small')?.['#text'] ||
      images.find((img) => img.size === 'medium')?.['#text'] ||
      images[0]?.['#text'];

    const largeImage =
      images.find((img) => img.size === 'mega')?.['#text'] ||
      images.find((img) => img.size === 'extralarge')?.['#text'] ||
      images.find((img) => img.size === 'large')?.['#text'] ||
      images.at(-1)?.['#text'] ||
      smallImage;

    if (!smallImage || !largeImage) {
      return undefined;
    }

    return {
      thumbUrl: ensureHttps(smallImage),
      originalUrl: ensureHttps(largeImage)
    };
  }
}
