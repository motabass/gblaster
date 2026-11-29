import { Service } from '@angular/core';
import type { Id3Tags } from './id3-tags.service';
import type { RemoteCoverArtUrls } from './metadata.service';
import { CoverArtArchiveApi, CoverArtArchiveApiError, MusicBrainzApi } from 'musicbrainz-api';
import { ensureHttps } from './metadata-helper';
import { escapeLuceneQueryString } from './lucene-escape.helper';
import type { CoverArtSearchResponse, CoverArtSearchResult } from './cover-art-search';
import { COVER_ART_SEARCH_LIMIT } from './cover-art-search';

/**
Looks up release groups and cover art through MusicBrainz and Cover Art Archive.
*/
@Service()
export class MusicbrainzService {
  readonly #musicBrainzApi = new MusicBrainzApi({
    appName: 'gblaster',
    appVersion: '1.0.0',
    appContactInfo: 'markus.mohoritsch@gmx.at'
  });

  readonly #coverArtArchiveApi = new CoverArtArchiveApi();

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
  async getCoverPictureUrls(tags: Id3Tags): Promise<RemoteCoverArtUrls | undefined> {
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
