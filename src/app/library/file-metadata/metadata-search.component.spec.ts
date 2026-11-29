import { TestBed } from '@angular/core/testing';
import { LastfmMetadataService } from '../../services/metadata-service/lastfm/lastfm-metadata.service';
import { MusicbrainzMetadataService } from '../../services/metadata-service/musicbrainz/musicbrainz-metadata.service';
import type { TrackMetadataSearchResponse } from '../../services/metadata-service/track-metadata-search';
import { commonMetadataFormModel } from './common-metadata-fields';
import { MetadataSearchComponent } from './metadata-search.component';

describe('MetadataSearchComponent', () => {
  it('presents results as keyboard-accessible list actions and emits the selected metadata', async () => {
    const metadata = { title: 'Song', artist: 'Artist', album: 'Album', year: 2020, mbReleaseId: 'release-id' };
    const musicbrainz = vi.fn().mockResolvedValue({
      results: [{ id: 'one', source: 'MusicBrainz', title: 'Song', artist: 'Artist', album: 'Album', metadata }]
    });
    await TestBed.configureTestingModule({
      imports: [MetadataSearchComponent],
      providers: [
        { provide: MusicbrainzMetadataService, useValue: { searchTrackMetadata: musicbrainz } },
        {
          provide: LastfmMetadataService,
          useValue: { searchTrackMetadata: vi.fn().mockResolvedValue({ results: [] }) }
        }
      ]
    }).compileComponents();
    const fixture = TestBed.createComponent(MetadataSearchComponent);
    fixture.componentRef.setInput('model', commonMetadataFormModel({ title: 'Song' }));
    fixture.componentRef.setInput('fileName', 'song.mp3');
    const selected = vi.fn();
    fixture.componentInstance.selected.subscribe(selected);
    fixture.detectChanges();
    (fixture.nativeElement.querySelector('button') as HTMLButtonElement).click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector(':scope mat-action-list button[mat-list-item]')).not.toBeNull();
    });
    const result = fixture.nativeElement.querySelector(
      ':scope mat-action-list button[mat-list-item]'
    ) as HTMLButtonElement;
    expect(result.getAttribute('aria-label')).toContain('release release-id');
    expect(result.textContent).toContain('Song');
    expect(result.textContent).toContain('Album');
    result.focus();
    expect(document.activeElement).toBe(result);
    result.click();
    expect(selected).toHaveBeenCalledWith(metadata);
    fixture.destroy();
  });

  it('uses the filename, reports provider errors, and ignores stale searches', async () => {
    const first = Promise.withResolvers<TrackMetadataSearchResponse>();
    const musicbrainz = vi.fn().mockReturnValueOnce(first.promise).mockResolvedValueOnce({ results: [] });
    const lastfm = vi.fn().mockRejectedValue(new Error('Unavailable'));
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      await TestBed.configureTestingModule({
        imports: [MetadataSearchComponent],
        providers: [
          { provide: MusicbrainzMetadataService, useValue: { searchTrackMetadata: musicbrainz } },
          { provide: LastfmMetadataService, useValue: { searchTrackMetadata: lastfm } }
        ]
      }).compileComponents();
      const fixture = TestBed.createComponent(MetadataSearchComponent);
      fixture.componentRef.setInput('model', commonMetadataFormModel({}));
      fixture.componentRef.setInput('fileName', '01 - Artist - Song.mp3');
      fixture.detectChanges();
      const button = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
      button.click();
      expect(musicbrainz).toHaveBeenCalledWith({ title: 'Song', artist: 'Artist', album: '' });
      button.click();
      first.resolve({
        results: [{ id: 'old', source: 'MusicBrainz', title: 'Old result', artist: 'Artist', metadata: {} }]
      });
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(fixture.nativeElement.textContent).toContain('Could not search Last.fm: Unavailable');
        expect(fixture.nativeElement.textContent).toContain('No metadata found.');
      });
      expect(fixture.nativeElement.textContent).not.toContain('Old result');
      fixture.destroy();
    } finally {
      log.mockRestore();
    }
  });
});
