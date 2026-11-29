import type { ICommonTagsResult } from 'music-metadata';

export interface TrackMetadataQuery {
  title: string;
  artist: string;
  album: string;
}

export interface TrackMetadataResult {
  id: string;
  source: 'MusicBrainz' | 'Last.fm';
  title: string;
  artist: string;
  album?: string;
  metadata: Partial<ICommonTagsResult>;
}

export interface TrackMetadataSearchResponse {
  results: TrackMetadataResult[];
  warning?: string;
}

export const TRACK_METADATA_SEARCH_LIMIT = 5;

export function trackMetadataQuery(title: string, artist: string, album: string, fileName: string): TrackMetadataQuery {
  title = title.trim();
  artist = artist.trim();
  album = album.trim();
  if (!title) {
    const stem = fileName
      .replace(/\.[^.]+$/, '')
      .trim()
      .replace(/^\d+\s*[-._]\s*/, '');
    const separator = stem.indexOf(' - ');
    if (separator > 0 && stem.slice(separator + 3).trim()) {
      artist ||= stem.slice(0, separator).trim();
      title = stem.slice(separator + 3).trim();
    } else {
      title = stem;
    }
  }
  return { title, artist, album };
}

export function rankTrackMetadata(results: TrackMetadataResult[], query: TrackMetadataQuery): TrackMetadataResult[] {
  const score = (result: TrackMetadataResult): number =>
    2 * Number(!!query.artist && result.artist.toLocaleLowerCase() === query.artist.toLocaleLowerCase()) +
    Number(!!query.album && result.album?.toLocaleLowerCase() === query.album.toLocaleLowerCase());
  return results.toSorted((a, b) => score(b) - score(a));
}
