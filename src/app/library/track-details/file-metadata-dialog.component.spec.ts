import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { Id3TagsService } from '../../services/metadata-service/id3-tags.service';
import { FileMetadataDialogComponent, metadataEntries } from './file-metadata-dialog.component';

describe('metadataEntries', () => {
  it('preserves nested values and repeated tags while summarizing binary data', () => {
    const entries = metadataEntries({
      common: { count: 0, flag: false, text: '', data: new Uint8Array([1, 2, 3]) },
      native: {
        ID3: [
          { id: 'TXXX', value: 'first' },
          { id: 'TXXX', value: 'second' }
        ]
      },
      format: { bytes: new ArrayBuffer(4) }
    });
    expect(entries).toContainEqual({ path: 'common.count', value: '0' });
    expect(entries).toContainEqual({ path: 'common.flag', value: 'false' });
    expect(entries).toContainEqual({ path: 'common.text', value: '""' });
    expect(entries).toContainEqual({ path: 'common.data', value: 'Uint8Array (3 bytes)' });
    expect(entries).toContainEqual({ path: 'native.ID3[1].value', value: 'second' });
    expect(entries).toContainEqual({ path: 'format.bytes', value: 'ArrayBuffer (4 bytes)' });
    expect(metadataEntries({})).toEqual([]);
  });
});

describe('FileMetadataDialogComponent', () => {
  const file = new File(['audio'], 'song.mp3');
  let extractAllMetadata: ReturnType<typeof vi.fn>;
  let fixture: ComponentFixture<FileMetadataDialogComponent>;

  async function create(filePromise?: Promise<File>) {
    extractAllMetadata = vi.fn().mockResolvedValue({
      common: { title: '<title>' },
      native: { ID3: [{ id: 'TXXX', value: 'custom tag' }] },
      format: { bitrate: 0 },
      quality: { warnings: [{ message: 'Test warning' }] }
    });
    await TestBed.configureTestingModule({
      imports: [FileMetadataDialogComponent],
      providers: [
        { provide: MAT_DIALOG_DATA, useValue: { fileName: 'song.mp3', file: filePromise } },
        { provide: MatDialogRef, useValue: { close: vi.fn() } },
        { provide: Id3TagsService, useValue: { extractAllMetadata } }
      ]
    }).compileComponents();
    fixture = TestBed.createComponent(FileMetadataDialogComponent);
    fixture.detectChanges();
  }

  it('shows loading and then displays fresh metadata as text', async () => {
    const { promise, resolve } = Promise.withResolvers<File>();
    await create(promise);
    expect(fixture.nativeElement.textContent).toContain('Reading file metadata');
    resolve(file);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fixture.nativeElement.textContent).toContain('common.title');
    });
    expect(extractAllMetadata).toHaveBeenCalledWith(file);
    expect(fixture.nativeElement.textContent).not.toContain('format.bitrate');
    expect(fixture.nativeElement.textContent).toContain('<title>');
    expect(fixture.nativeElement.querySelector('title')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Close');

    const header: HTMLElement = fixture.nativeElement.querySelector('mat-expansion-panel-header');
    expect(header.getAttribute('aria-expanded')).toBe('false');
    expect(fixture.nativeElement.textContent).not.toContain('custom tag');
    expect(fixture.nativeElement.textContent).not.toContain('Test warning');
    header.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(header.getAttribute('aria-expanded')).toBe('true');
    expect(fixture.nativeElement.textContent).toContain('format.bitrate');
    expect(fixture.nativeElement.textContent).toContain('native.ID3[0].value');
    expect(fixture.nativeElement.textContent).toContain('custom tag');
    expect(fixture.nativeElement.textContent).toContain('quality.warnings[0].message');
    expect(fixture.nativeElement.textContent).toContain('Test warning');
    header.click();
    fixture.detectChanges();
    expect(header.getAttribute('aria-expanded')).toBe('false');
  });

  it('explains when there is no file handle', async () => {
    await create();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('no saved file handle');
    expect(extractAllMetadata).not.toHaveBeenCalled();
  });

  it('shows file access errors', async () => {
    const { promise, reject } = Promise.withResolvers<File>();
    await create(promise);
    reject(new Error('Permission denied'));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Permission denied');
    expect(extractAllMetadata).not.toHaveBeenCalled();
  });

  it('shows parser errors', async () => {
    const { promise, resolve } = Promise.withResolvers<File>();
    await create(promise);
    extractAllMetadata.mockRejectedValue(new Error('Cannot parse file'));
    resolve(file);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fixture.nativeElement.textContent).toContain('Cannot parse file');
    });
  });
});
