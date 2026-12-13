import { CoverArtArchiveApi, MusicBrainzApi } from 'musicbrainz-api';
import { MusicbrainzMetadataService } from './musicbrainz-metadata.service';

const mocks = { search: vi.fn(), getReleaseGroupCovers: vi.fn() };

describe('MusicbrainzMetadataService cover art', () => {
  const back = {
    front: false,
    types: ['Back'],
    image: 'https://example.com/back',
    thumbnails: { '500': 'https://example.com/back-500', large: 'https://example.com/back-large' }
  };
  const front = {
    front: false,
    types: ['Front'],
    image: 'https://example.com/front',
    thumbnails: { '500': 'https://example.com/front-500', large: 'https://example.com/front-large' }
  };
  const tags = { artist: 'Artist', album: 'Album', format: { trackInfo: [], tagTypes: [] } };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(MusicBrainzApi.prototype, 'search').mockImplementation(mocks.search);
    vi.spyOn(CoverArtArchiveApi.prototype, 'getReleaseGroupCovers').mockImplementation(mocks.getReleaseGroupCovers);
    mocks.search.mockResolvedValue({ 'release-groups': [{ id: 'release-group', title: 'Album' }] });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('uses the helper to select a front-typed image and its 500px thumbnail for both lookups', async () => {
    mocks.getReleaseGroupCovers.mockResolvedValue({ images: [back, front] });
    const service = new MusicbrainzMetadataService();

    await expect(service.searchCoverPictures('Artist', 'Album')).resolves.toEqual({
      results: [
        {
          id: 'release-group',
          source: 'MusicBrainz',
          artist: 'Artist',
          album: 'Album',
          thumbUrl: 'https://example.com/front-500',
          originalUrl: 'https://example.com/front'
        }
      ]
    });
    await expect(service.getCoverPictureUrls(tags)).resolves.toEqual({
      thumbUrl: 'https://example.com/front-500',
      originalUrl: 'https://example.com/front-large'
    });
    expect(mocks.getReleaseGroupCovers).toHaveBeenCalledTimes(2);
    expect(mocks.getReleaseGroupCovers).toHaveBeenCalledWith('release-group');
  });

  it('falls back to the first image when there is no front image', async () => {
    mocks.getReleaseGroupCovers.mockResolvedValue({ images: [back] });
    const service = new MusicbrainzMetadataService();

    await expect(service.searchCoverPictures('Artist', 'Album')).resolves.toMatchObject({
      results: [{ thumbUrl: 'https://example.com/back-500' }]
    });
    await expect(service.getCoverPictureUrls(tags)).resolves.toMatchObject({
      thumbUrl: 'https://example.com/back-500'
    });
  });

  it('treats a missing release-group cover as no result', async () => {
    mocks.getReleaseGroupCovers.mockResolvedValue(null);
    const service = new MusicbrainzMetadataService();

    await expect(service.searchCoverPictures('Artist', 'Album')).resolves.toEqual({ results: [] });
    await expect(service.getCoverPictureUrls(tags)).resolves.toBeUndefined();
  });
});
