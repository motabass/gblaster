import type { RemoteCoverArtUrls } from './metadata.service';

export interface CoverArtSearchResult extends RemoteCoverArtUrls {
  id: string;
  source: 'MusicBrainz' | 'Last.fm';
  artist: string;
  album: string;
}

export interface CoverArtSearchResponse {
  results: CoverArtSearchResult[];
  warning?: string;
}

export const COVER_ART_SEARCH_LIMIT = 10;
