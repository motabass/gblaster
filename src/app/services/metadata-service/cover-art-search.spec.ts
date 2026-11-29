import { HttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { LastfmMetadataService } from './lastfm/lastfm-metadata.service';
import { MusicbrainzMetadataService } from './musicbrainz/musicbrainz-metadata.service';

const mocks = vi.hoisted(() => ({ search: vi.fn(), covers: vi.fn() }));
vi.mock('musicbrainz-api', () => ({
  MusicBrainzApi: class {
    search = mocks.search;
  },
  CoverArtArchiveApi: class {
    getReleaseGroupCovers = mocks.covers;
  },
  CoverArtArchiveApiError: class extends Error {
    constructor(readonly status: number) {
      super();
    }
  }
}));

describe('cover art provider search', () => {
  beforeEach(() => {
    mocks.search.mockReset();
    mocks.covers.mockReset();
  });

  it('finds multiple MusicBrainz releases and reports individual artwork failures', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      mocks.search.mockResolvedValue({
        'release-groups': [
          { id: 'one', title: 'First', 'artist-credit': [{ name: 'Artist', joinphrase: '' }] },
          { id: 'two', title: 'Second' },
          { id: 'three', title: 'Third' }
        ]
      });
      mocks.covers
        .mockResolvedValueOnce({
          images: [
            {
              front: true,
              image: 'http://example.test/full.jpg',
              thumbnails: { '500': 'http://example.test/thumb.jpg' }
            }
          ]
        })
        .mockRejectedValueOnce(new Error('unavailable'))
        .mockResolvedValueOnce({ images: [] });
      const service = new MusicbrainzMetadataService();
      const response = await service.searchCoverPictures('Artist', 'Album');
      expect(mocks.search).toHaveBeenCalledWith('release-group', expect.objectContaining({ limit: 10 }));
      expect(response.results).toEqual([
        {
          id: 'one',
          source: 'MusicBrainz',
          artist: 'Artist',
          album: 'First',
          thumbUrl: 'https://example.test/thumb.jpg',
          originalUrl: 'https://example.test/full.jpg'
        }
      ]);
      expect(response.warning).toContain('1 matching album');
    } finally {
      warn.mockRestore();
    }
  });

  it('encodes Last.fm search parameters once and returns multiple covers', async () => {
    const get = vi.fn().mockReturnValue(
      of({
        results: {
          albummatches: {
            album: [
              { artist: 'Other', name: 'A & B', image: [{ size: 'large', '#text': 'http://example.test/other.jpg' }] },
              { artist: 'Artist', name: 'A & B', image: [{ size: 'large', '#text': 'http://example.test/one.jpg' }] }
            ]
          }
        }
      })
    );
    TestBed.configureTestingModule({ providers: [{ provide: HttpClient, useValue: { get } }] });
    const service = TestBed.inject(LastfmMetadataService);
    const response = await service.searchCoverPictures('Artist', 'A & B');
    const url = new URL(get.mock.calls[0][0]);
    expect(url.searchParams.get('album')).toBe('A & B');
    expect(url.searchParams.get('limit')).toBe('10');
    expect(response.results.map((result) => result.artist)).toEqual(['Artist', 'Other']);
    expect(response.results[0].originalUrl).toBe('https://example.test/one.jpg');
  });

  it('surfaces Last.fm API errors', async () => {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: HttpClient,
          useValue: {
            get: vi.fn().mockReturnValue(of({ error: 29, message: 'Rate limited' }))
          }
        }
      ]
    });
    await expect(TestBed.inject(LastfmMetadataService).searchCoverPictures('Artist', 'Album')).rejects.toThrow(
      'Rate limited'
    );
  });
});
