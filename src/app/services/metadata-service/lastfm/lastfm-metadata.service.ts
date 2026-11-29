import { HttpClient } from '@angular/common/http';
import { inject, Service } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { MediaTags } from '../../media-tags/media-tags.service';
import type { RemoteCoverArtUrls } from '../metadata.service';
import { ensureHttps } from '../metadata-helper';
import type { CoverArtSearchResponse, CoverArtSearchResult } from '../cover-art-search';
import { COVER_ART_SEARCH_LIMIT } from '../cover-art-search';
import type { TrackMetadataQuery, TrackMetadataResult, TrackMetadataSearchResponse } from '../track-metadata-search';
import { rankTrackMetadata, TRACK_METADATA_SEARCH_LIMIT } from '../track-metadata-search';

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

interface LastfmTrack {
  name: string;
  artist: string | { name: string };
  mbid?: string;
  album?: { title: string; '@attr'?: { position?: string } };
  toptags?: { tag: { name: string }[] | { name: string } };
}

interface LastfmTrackSearchResponse {
  results: { trackmatches: { track: LastfmTrack[] | LastfmTrack } };
}

/**
Retrieves remote album artwork through the Last.fm API.
*/
@Service()
export class LastfmMetadataService {
  readonly #http = inject(HttpClient);

  readonly #LASTFM_API_KEY = '3a67934408152a2fc3f7216c022ec1df';
  readonly #API_URL = 'https://ws.audioscrobbler.com/2.0/';

  async searchTrackMetadata(query: TrackMetadataQuery): Promise<TrackMetadataSearchResponse> {
    const general = await this.#searchTracks(query.title);
    let artistMatches: LastfmTrack[] = [];
    let searchWarning: string | undefined;
    if (query.artist) {
      try {
        artistMatches = await this.#searchTracks(query.title, query.artist);
      } catch (error) {
        console.warn('Could not search Last.fm by artist:', error);
        searchWarning = `Could not search Last.fm by artist: ${error instanceof Error ? error.message : 'Search failed.'}`;
      }
    }
    const key = (track: LastfmTrack) =>
      JSON.stringify([
        track.name.toLocaleLowerCase(),
        (typeof track.artist === 'string' ? track.artist : track.artist.name).toLocaleLowerCase()
      ]);
    const seen = new Set<string>();
    const unique = (track: LastfmTrack): boolean => {
      const id = key(track);
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    };
    const prioritized = artistMatches.filter((track) => unique(track)).slice(0, TRACK_METADATA_SEARCH_LIMIT - 1);
    seen.clear();
    for (const track of prioritized) seen.add(key(track));
    const tracks = [...prioritized, ...general.filter((track) => unique(track))].slice(0, TRACK_METADATA_SEARCH_LIMIT);
    return this.#trackDetails(tracks, query, searchWarning);
  }

  async #searchTracks(title: string, artist?: string): Promise<LastfmTrack[]> {
    const url = this.#buildApiUrl('track.search', {
      track: title,
      limit: String(TRACK_METADATA_SEARCH_LIMIT),
      ...(artist && { artist })
    });
    const response = await firstValueFrom(this.#http.get<LastfmTrackSearchResponse | LastfmErrorResponse>(url));
    if ('error' in response) throw new Error(response.message);
    const matches = response.results.trackmatches.track;
    return (Array.isArray(matches) ? matches : [matches].filter(Boolean)).slice(0, TRACK_METADATA_SEARCH_LIMIT);
  }

  async #trackDetails(
    tracks: LastfmTrack[],
    query: TrackMetadataQuery,
    searchWarning?: string
  ): Promise<TrackMetadataSearchResponse> {
    let failed = 0;
    const results = await Promise.all(
      tracks.map(async (track, index): Promise<TrackMetadataResult | undefined> => {
        const artist = typeof track.artist === 'string' ? track.artist : track.artist.name;
        try {
          const detailUrl = this.#buildApiUrl('track.getInfo', { artist, track: track.name });
          const detail = await firstValueFrom(this.#http.get<LastfmErrorResponse | { track: LastfmTrack }>(detailUrl));
          if ('error' in detail) throw new Error(detail.message);
          const info = detail.track;
          const resultArtist = typeof info.artist === 'string' ? info.artist : info.artist.name;
          const album = info.album?.title;
          const position = info.album?.['@attr']?.position;
          const tags = info.toptags?.tag;
          const genres = (Array.isArray(tags) ? tags : [tags].filter((tag) => tag !== undefined))
            .map((tag) => tag.name)
            .filter(Boolean);
          return {
            id: JSON.stringify([artist, track.name, index]),
            source: 'Last.fm',
            title: info.name,
            artist: resultArtist,
            album,
            metadata: {
              title: info.name,
              ...(resultArtist && { artist: resultArtist }),
              ...(album && { album }),
              ...(info.mbid && { mbRecordingId: info.mbid }),
              ...(position && /^\d+$/.test(position) && { trackNumber: Number(position) }),
              ...(genres.length > 0 && { genres })
            }
          };
        } catch (error) {
          console.warn('Could not load Last.fm track details:', error);
          failed++;
          return undefined;
        }
      })
    );
    return {
      results: rankTrackMetadata(
        results.filter((result): result is TrackMetadataResult => !!result),
        query
      ),
      ...((failed || searchWarning) && {
        warning: [searchWarning, failed ? `Could not load details for ${failed} matching track(s).` : undefined]
          .filter(Boolean)
          .join(' ')
      })
    };
  }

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
