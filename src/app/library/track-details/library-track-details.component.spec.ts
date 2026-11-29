import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { of } from 'rxjs';
import type { IndexedDbTrackMetadata } from '../../services/metadata-service/metadata.service';
import { FileMetadataDialogComponent } from '../file-metadata/file-metadata-dialog.component';
import { LibraryTrackDetailsComponent } from './library-track-details.component';

describe('LibraryTrackDetailsComponent', () => {
  let fixture: ComponentFixture<LibraryTrackDetailsComponent>;
  const open = vi.fn();

  beforeEach(async () => {
    open.mockReset();
    open.mockReturnValue({ afterClosed: () => of(undefined) });
    await TestBed.configureTestingModule({
      imports: [LibraryTrackDetailsComponent],
      providers: [{ provide: MatDialog, useValue: { open } }]
    }).compileComponents();
    fixture = TestBed.createComponent(LibraryTrackDetailsComponent);
  });

  it('shows the action only for a selected track and reads its current file on every click', async () => {
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('button')).toBeNull();
    const file = new File(['audio'], 'song.mp3');
    const getFile = vi.fn().mockResolvedValue(file);
    const requestPermission = vi.fn().mockResolvedValue('granted');
    const track: IndexedDbTrackMetadata = {
      hash: 'track',
      fileName: file.name,
      coverUrl: { thumbUrl: '', originalUrl: '' },
      format: { trackInfo: [], tagTypes: [] },
      fileHandle: { getFile, requestPermission } as unknown as FileSystemFileHandle
    };
    fixture.componentRef.setInput('trackMetadata', track);
    fixture.detectChanges();
    const button: HTMLButtonElement = fixture.nativeElement.querySelector('button');
    button.click();
    button.click();
    expect(open).toHaveBeenCalledTimes(2);
    expect(open.mock.calls[0][0]).toBe(FileMetadataDialogComponent);
    expect(await open.mock.calls[0][1].data.file).toBe(file);
    expect(await open.mock.calls[1][1].data.file).toBe(file);
    expect(getFile).toHaveBeenCalledTimes(2);
    expect(requestPermission).toHaveBeenCalledWith({ mode: 'read' });
  });

  it('passes unavailable tracks to the dialog and rejects denied permission', async () => {
    const track: IndexedDbTrackMetadata = {
      hash: 'track',
      fileName: 'song.mp3',
      coverUrl: { thumbUrl: '', originalUrl: '' },
      format: { trackInfo: [], tagTypes: [] }
    };
    fixture.componentRef.setInput('trackMetadata', track);
    fixture.detectChanges();
    fixture.nativeElement.querySelector('button').click();
    expect(open.mock.calls[0][1].data.file).toBeUndefined();
    const getFile = vi.fn();
    fixture.componentRef.setInput('trackMetadata', {
      ...track,
      fileHandle: { getFile, requestPermission: vi.fn().mockResolvedValue('denied') }
    });
    fixture.detectChanges();
    fixture.nativeElement.querySelector('button').click();
    await expect(open.mock.calls[1][1].data.file).rejects.toThrow('Permission');
    expect(getFile).not.toHaveBeenCalled();
  });
});
