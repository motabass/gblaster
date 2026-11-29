import { HttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { LastfmMetadataService } from './lastfm/lastfm-metadata.service';
import { MusicbrainzMetadataService } from './musicbrainz/musicbrainz-metadata.service';
import type { TrackMetadataResult } from './track-metadata-search';
import { rankTrackMetadata, trackMetadataQuery } from './track-metadata-search';

const mocks = vi.hoisted(() => ({ search: vi.fn() }));
vi.mock('musicbrainz-api', () => ({
  MusicBrainzApi: class {
    search = mocks.search;
  },
  CoverArtArchiveApi: class {},
  CoverArtArchiveApiError: class extends Error {}
}));

describe('track metadata search', () => {
  it('uses the edited title and parses a filename only when title is absent', () => {
    expect(trackMetadataQuery(' Title ', ' Artist ', ' Album ', 'Other - Name.mp3')).toEqual({
      title: 'Title',
      artist: 'Artist',
      album: 'Album'
    });
    expect(trackMetadataQuery('', '', '', '01 - Artist - Song.mp3')).toEqual({
      title: 'Song',
      artist: 'Artist',
      album: ''
    });
    expect(trackMetadataQuery('', 'Existing', 'Album', 'Artist - Song.flac')).toEqual({
      title: 'Song',
      artist: 'Existing',
      album: 'Album'
    });
    expect(trackMetadataQuery('', '', '', 'just a song.mp3')).toEqual({ title: 'just a song', artist: '', album: '' });
  });

  it('returns separately selectable MusicBrainz releases and ranks hints without filtering', async () => {
    mocks.search.mockResolvedValue({
      recordings: [
        {
          id: 'recording',
          title: 'Song',
          'artist-credit': [{ name: 'Artist', joinphrase: '', artist: { id: 'artist-id' } }],
          releases: [
            { id: 'one', title: 'Other', date: '2000-01-01' },
            { id: 'two', title: 'Album', date: '2021-02-03', country: 'GB' }
          ]
        }
      ]
    });
    const result = await new MusicbrainzMetadataService().searchTrackMetadata({
      title: 'Song & more',
      artist: 'Artist',
      album: 'Album'
    });
    expect(mocks.search).toHaveBeenCalledWith(
      'recording',
      expect.objectContaining({
        query: '(recording:"Song \\& more" OR (recording:"Song \\& more" AND artist:"Artist"))'
      })
    );
    expect(result.results.map((entry) => entry.album)).toEqual(['Album', 'Other']);
    expect(result.results[0].metadata).toMatchObject({
      title: 'Song',
      artist: 'Artist',
      year: 2021,
      mbReleaseId: 'two',
      releaseCountry: 'GB',
      artists: ['Artist'],
      mbArtistId: ['artist-id']
    });
  });

  it('ranks an artist match above an album-only match while preserving alternatives', () => {
    const make = (id: string, artist: string, album: string): TrackMetadataResult => ({
      id,
      source: 'MusicBrainz',
      title: 'Song',
      artist,
      album,
      metadata: {}
    });
    const results = [
      make('album', 'Other', 'Album'),
      make('artist', 'ARTIST', 'Other'),
      make('both', 'Artist', 'Album'),
      make('neither', 'Other', 'Other')
    ];
    expect(
      rankTrackMetadata(results, { title: 'Song', artist: 'Artist', album: 'Album' }).map((result) => result.id)
    ).toEqual(['both', 'artist', 'album', 'neither']);
    expect(
      rankTrackMetadata(results, { title: 'Song', artist: '', album: 'Album' }).map((result) => result.id)
    ).toEqual(['album', 'both', 'artist', 'neither']);
  });

  it('escapes the artist in MusicBrainz queries and leaves title-only searches unchanged', async () => {
    mocks.search.mockResolvedValue({ recordings: [] });
    const service = new MusicbrainzMetadataService();
    await service.searchTrackMetadata({ title: 'Song', artist: 'A & B', album: '' });
    expect(mocks.search).toHaveBeenLastCalledWith(
      'recording',
      expect.objectContaining({ query: '(recording:"Song" OR (recording:"Song" AND artist:"A \\& B"))' })
    );
    await service.searchTrackMetadata({ title: 'Song', artist: '', album: '' });
    expect(mocks.search).toHaveBeenLastCalledWith('recording', expect.objectContaining({ query: 'recording:"Song"' }));
  });

  it('combines artist-targeted and broad Last.fm searches without duplicate requests for details', async () => {
    const get = vi.fn().mockImplementation((url: string) => {
      const params = new URL(url).searchParams;
      if (params.get('method') === 'track.search') {
        const track = params.has('artist')
          ? [{ name: 'Song', artist: 'Artist' }]
          : [
              { name: 'Song', artist: 'Other' },
              { name: 'Song', artist: 'Artist' }
            ];
        return of({ results: { trackmatches: { track } } });
      }
      return of({ track: { name: 'Song', artist: { name: params.get('artist') } } });
    });
    TestBed.configureTestingModule({ providers: [{ provide: HttpClient, useValue: { get } }] });
    const result = await TestBed.inject(LastfmMetadataService).searchTrackMetadata({
      title: 'Song',
      artist: 'Artist',
      album: ''
    });
    expect(result.results.map((entry) => entry.artist)).toEqual(['Artist', 'Other']);
    expect(get).toHaveBeenCalledTimes(4);
    expect(new URL(get.mock.calls[1][0]).searchParams.get('artist')).toBe('Artist');
  });

  it('keeps broad Last.fm results if the artist search fails', async () => {
    const get = vi
      .fn()
      .mockReturnValueOnce(of({ results: { trackmatches: { track: [{ name: 'Song', artist: 'Other' }] } } }))
      .mockReturnValueOnce(of({ error: 29, message: 'Rate limited' }))
      .mockReturnValueOnce(of({ track: { name: 'Song', artist: { name: 'Other' } } }));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      TestBed.configureTestingModule({ providers: [{ provide: HttpClient, useValue: { get } }] });
      const result = await TestBed.inject(LastfmMetadataService).searchTrackMetadata({
        title: 'Song',
        artist: 'Artist',
        album: ''
      });
      expect(result.results.map((entry) => entry.artist)).toEqual(['Other']);
      expect(result.warning).toContain('Rate limited');
    } finally {
      warn.mockRestore();
    }
  });

  it('searches and fetches Last.fm details with encoded parameters and maps available tags', async () => {
    const get = vi.fn().mockImplementation((url: string) => {
      const params = new URL(url).searchParams;
      if (params.get('method') === 'track.search') {
        expect(params.get('track')).toBe('A & B');
        return of({ results: { trackmatches: { track: [{ name: 'A & B', artist: 'Artist' }] } } });
      }
      expect(params.get('artist')).toBe('Artist');
      return of({
        track: {
          name: 'A & B',
          artist: { name: 'Artist' },
          mbid: 'id',
          album: { title: 'Album', '@attr': { position: '2' } },
          toptags: { tag: [{ name: 'Rock' }] }
        }
      });
    });
    TestBed.configureTestingModule({ providers: [{ provide: HttpClient, useValue: { get } }] });
    const result = await TestBed.inject(LastfmMetadataService).searchTrackMetadata({
      title: 'A & B',
      artist: '',
      album: 'Album'
    });
    expect(result.results[0].metadata).toEqual({
      title: 'A & B',
      artist: 'Artist',
      album: 'Album',
      mbRecordingId: 'id',
      trackNumber: 2,
      genres: ['Rock']
    });
    expect(get).toHaveBeenCalledTimes(2);
  });

  it('surfaces provider errors and reports failed Last.fm details', async () => {
    const get = vi
      .fn()
      .mockReturnValueOnce(of({ error: 29, message: 'Rate limited' }))
      .mockReturnValueOnce(of({ results: { trackmatches: { track: [{ name: 'Song', artist: 'Artist' }] } } }))
      .mockReturnValueOnce(of({ error: 6, message: 'Not found' }));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      TestBed.configureTestingModule({ providers: [{ provide: HttpClient, useValue: { get } }] });
      const service = TestBed.inject(LastfmMetadataService);
      const query = { title: 'Song', artist: '', album: '' };
      await expect(service.searchTrackMetadata(query)).rejects.toThrow('Rate limited');
      const result = await service.searchTrackMetadata(query);
      expect(result.results).toEqual([]);
      expect(result.warning).toContain('1 matching track');
    } finally {
      warn.mockRestore();
    }
  });
});
