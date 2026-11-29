import { Service } from '@angular/core';
import type { MediaTags } from '../../media-tags/media-tags.service';
import type { RemoteCoverArtUrls } from '../metadata.service';
import type { IRecording, IRelease } from 'musicbrainz-api';
import { CoverArtArchiveApi, CoverArtArchiveApiError, MusicBrainzApi } from 'musicbrainz-api';
import { ensureHttps, escapeLuceneQueryString } from '../metadata-helper';
import type { CoverArtSearchResponse, CoverArtSearchResult } from '../cover-art-search';
import { COVER_ART_SEARCH_LIMIT } from '../cover-art-search';
import type { TrackMetadataQuery, TrackMetadataResult, TrackMetadataSearchResponse } from '../track-metadata-search';
import { rankTrackMetadata, TRACK_METADATA_SEARCH_LIMIT } from '../track-metadata-search';

function recordingResult(recording: IRecording, release?: IRelease): TrackMetadataResult {
  const credits = recording['artist-credit'] ?? [];
  const artist = credits.map((credit) => credit.name + (credit.joinphrase ?? '')).join('');
  const artists = credits.map((credit) => credit.name).filter(Boolean);
  const artistIds = credits.map((credit) => credit.artist?.id).filter((id): id is string => !!id);
  const genres = recording.genres?.map((genre) => genre.name).filter(Boolean) ?? [];
  const albumCredits = release?.['artist-credit'] ?? [];
  const albumArtist = albumCredits.map((credit) => credit.name + (credit.joinphrase ?? '')).join('');
  const albumArtists = albumCredits.map((credit) => credit.name).filter(Boolean);
  const albumArtistIds = albumCredits.map((credit) => credit.artist?.id).filter((id): id is string => !!id);
  const labels =
    release?.['label-info']?.map((info) => info.label?.name).filter((name): name is string => !!name) ?? [];
  const catalogNumber =
    release?.['label-info']?.map((info) => info['catalog-number']).filter((number): number is string => !!number) ?? [];
  const medium = release?.media?.find((item) => item.tracks?.some((entry) => entry.recording?.id === recording.id));
  const track = medium?.tracks?.find((item) => item.recording?.id === recording.id);
  const date = release?.date;
  const year = date && /^\d{4}/.test(date) ? Number(date.slice(0, 4)) : undefined;
  return {
    id: `${recording.id}:${release?.id ?? ''}`,
    source: 'MusicBrainz',
    title: recording.title,
    artist,
    album: release?.title,
    metadata: {
      title: recording.title,
      ...(artist && { artist }),
      ...(artists.length > 0 && { artists }),
      ...(artistIds.length > 0 && { mbArtistId: artistIds }),
      ...(albumArtist && { albumArtist }),
      ...(albumArtists.length > 0 && { albumArtists }),
      ...(albumArtistIds.length > 0 && { mbAlbumArtistId: albumArtistIds }),
      ...(genres.length > 0 && { genres }),
      ...(labels.length > 0 && { labels }),
      ...(catalogNumber.length > 0 && { catalogNumber }),
      mbRecordingId: recording.id,
      ...(recording.isrcs?.length && { isrcs: recording.isrcs }),
      ...(release && { album: release.title, mbReleaseId: release.id }),
      ...(release?.['release-group']?.id && { mbReleaseGroupId: release['release-group'].id }),
      ...(date && { date }),
      ...(year !== undefined && { year }),
      ...(track?.position !== undefined && { trackNumber: track.position }),
      ...(medium?.position !== undefined && { discNumber: medium.position }),
      ...(release?.country && { releaseCountry: release.country }),
      ...(release?.status && { releaseStatus: release.status }),
      ...(release?.barcode && { barcode: release.barcode }),
      ...(track?.id && { mbReleaseTrackId: track.id }),
      ...(release?.['text-representation']?.language && { language: release['text-representation'].language }),
      ...(release?.['text-representation']?.script && { script: release['text-representation'].script })
    }
  };
}

/**
Looks up release groups and cover art through MusicBrainz and Cover Art Archive.
*/
@Service()
export class MusicbrainzMetadataService {
  readonly #musicBrainzApi = new MusicBrainzApi({
    appName: 'gblaster',
    appVersion: '1.0.0',
    appContactInfo: 'markus.mohoritsch@gmx.at'
  });

  readonly #coverArtArchiveApi = new CoverArtArchiveApi();

  async searchTrackMetadata(query: TrackMetadataQuery): Promise<TrackMetadataSearchResponse> {
    const title = `recording:"${escapeLuceneQueryString(query.title)}"`;
    const artist = query.artist ? ` OR (${title} AND artist:"${escapeLuceneQueryString(query.artist)}")` : '';
    const data = await this.#musicBrainzApi.search('recording', {
      query: artist ? `(${title}${artist})` : title,
      limit: TRACK_METADATA_SEARCH_LIMIT
    });
    const results: TrackMetadataSearchResponse['results'] = [];
    const recordings = data.recordings ?? [];
    for (const recording of recordings) {
      const releases = recording.releases?.length ? recording.releases : [undefined];
      for (const release of releases) {
        results.push(recordingResult(recording, release));
      }
    }
    return { results: rankTrackMetadata(results, query).slice(0, TRACK_METADATA_SEARCH_LIMIT) };
  }

  async searchCoverPictures(artist: string, album: string): Promise<CoverArtSearchResponse> {
    const query = `release:${escapeLuceneQueryString(album)} AND artist:${escapeLuceneQueryString(artist)}`;
    const data = await this.#musicBrainzApi.search('release-group', { query, limit: COVER_ART_SEARCH_LIMIT });
    const results: CoverArtSearchResult[] = [];
    let failed = 0;
    const releases = (data['release-groups'] ?? []).slice(0, COVER_ART_SEARCH_LIMIT);
    for (const release of releases) {
      try {
        const covers = await this.#coverArtArchiveApi.getReleaseGroupCovers(release.id);
        const image = covers.images?.find((item) => item.front) ?? covers.images?.[0];
        if (!image) continue;
        results.push({
          id: release.id,
          source: 'MusicBrainz',
          artist: release['artist-credit']?.map((credit) => credit.name + (credit.joinphrase ?? '')).join('') || artist,
          album: release.title,
          thumbUrl: ensureHttps(
            image.thumbnails['500'] || image.thumbnails.large || image.thumbnails.small || image.image
          ),
          originalUrl: ensureHttps(image.image)
        });
      } catch (error) {
        if (error instanceof CoverArtArchiveApiError && error.status === 404) continue;
        console.warn(`Could not load artwork for MusicBrainz release group ${release.id}:`, error);
        failed++;
      }
    }
    return {
      results,
      ...(failed && { warning: `Could not load artwork for ${failed} matching album(s).` })
    };
  }

  /**
  Finds album cover URLs for the artist and album in the supplied tags.
  @param tags Track tags containing the artist and album names.
  */
  async getCoverPictureUrls(tags: MediaTags): Promise<RemoteCoverArtUrls | undefined> {
    if (!tags.artist || !tags.album) {
      return undefined;
    }

    try {
      const releaseGroupId = await this.#findReleaseGroupId(tags.artist, tags.album);
      return releaseGroupId ? await this.#fetchCoverArt(releaseGroupId) : undefined;
    } catch (error) {
      console.warn('Failed to query MusicBrainz', error);
      return undefined;
    }
  }

  /**
  Searches MusicBrainz for an album release group matching artist and title.
  @param artist Album artist name.
  @param album Album title.
  */
  async #findReleaseGroupId(artist: string, album: string): Promise<string | undefined> {
    const query = `release:${escapeLuceneQueryString(album)} AND artist:${escapeLuceneQueryString(artist)} AND primarytype:Album`;

    try {
      const data = await this.#musicBrainzApi.search('release-group', { query });
      return data['release-groups']?.length ? data['release-groups'][0].id : undefined;
    } catch (error) {
      console.warn('Failed to search release groups:', error);
      return undefined;
    }
  }

  /**
  Retrieves release-group artwork and selects front art or a fallback image.
  @param releaseGroupId MusicBrainz release-group identifier.
  */
  async #fetchCoverArt(releaseGroupId: string): Promise<RemoteCoverArtUrls | undefined> {
    try {
      const coverData = await this.#coverArtArchiveApi.getReleaseGroupCovers(releaseGroupId);

      if (!coverData.images?.length) {
        return undefined;
      }

      // First try to find a front cover
      let coverImage = coverData.images.find((image) => image.front);

      // If no front cover is available, use any image
      if (!coverImage && coverData.images.length > 0) {
        coverImage = coverData.images[0];
      }

      if (!coverImage) {
        return undefined;
      }

      // Create a fallback chain for thumbnails
      const thumb =
        coverImage.thumbnails['500'] || coverImage.thumbnails.large || coverImage.thumbnails.small || coverImage.image;

      // Use large thumbnail or fall back to the full image
      const original = coverImage.thumbnails.large || coverImage.image;

      return {
        thumbUrl: ensureHttps(thumb),
        originalUrl: ensureHttps(original)
      };
    } catch (error) {
      console.warn('No cover found with this ID', error);
      return undefined;
    }
  }
}
