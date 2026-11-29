import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { Id3TagsService } from '../../services/metadata-service/id3-tags.service';
import { FileMetadataDialogComponent, metadataEntries } from './file-metadata-dialog.component';
import { COMMON_SCALAR_FIELDS, commonMetadataFormModel, visibleCommonFields } from './common-metadata-fields';

describe('commonMetadataFormModel', () => {
  it('creates every supported scalar field and preserves empty and falsy values', () => {
    const model = commonMetadataFormModel({ title: '', artist: 'Artist', year: 0, compilation: false, gapless: true });
    expect([...model.text, ...model.number, ...model.boolean]).toHaveLength(Object.keys(COMMON_SCALAR_FIELDS).length);
    expect(model.text).toContainEqual({ key: 'title', value: '' });
    expect(model.text).toContainEqual({ key: 'artist', value: 'Artist' });
    expect(model.text).toContainEqual({ key: 'album', value: '' });
    expect(model.number).toContainEqual({ key: 'year', value: 0 });
    expect(model.number).toContainEqual({ key: 'bpm', value: null });
    expect(model.boolean).toContainEqual({ key: 'compilation', value: false });
    expect(model.boolean).toContainEqual({ key: 'gapless', value: true });
    expect(model.boolean).toContainEqual({ key: 'podcast', value: false });
  });

  it('shows the five essential fields and present values, including zero and false', () => {
    const visible = visibleCommonFields({ albumArtist: 'Artist', bpm: 0, compilation: false, mood: '' });
    expect([...visible]).toEqual(expect.arrayContaining(['title', 'artist', 'album', 'trackNumber', 'year']));
    expect([...visible]).toEqual(expect.arrayContaining(['albumArtist', 'bpm', 'compilation']));
    expect(visible.has('mood')).toBe(false);
    expect(visible.has('podcast')).toBe(false);
  });
});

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
      common: {
        title: '<title>',
        year: 0,
        compilation: true,
        bpm: 123,
        gapless: false,
        genres: ['Rock'],
        picture: [{ format: 'image/png', data: new Uint8Array([1, 2, 3]) }]
      },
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
      expect(fixture.nativeElement.textContent).toContain('title');
    });
    expect(extractAllMetadata).toHaveBeenCalledWith(file);
    expect(fixture.nativeElement.textContent).not.toContain('format.bitrate');
    const inputs: NodeListOf<HTMLInputElement> = fixture.nativeElement.querySelectorAll(':scope .common-field input');
    const inputFor = (key: string): HTMLInputElement => {
      const input = [...inputs].find((item) => item.closest('label')?.textContent?.trim() === key);
      if (!input) throw new Error(`Missing input ${key}`);
      return input;
    };
    expect(inputs).toHaveLength(8);
    expect(inputFor('title').value).toBe('<title>');
    expect(inputFor('album').value).toBe('');
    expect(inputFor('year').value).toBe('0');
    expect(inputFor('bpm').value).toBe('123');
    expect(inputFor('compilation').checked).toBe(true);
    expect(inputFor('gapless').checked).toBe(false);
    expect([...inputs].some((item) => item.closest('label')?.textContent?.trim() === 'podcast')).toBe(false);
    expect(fixture.nativeElement.textContent).toContain('Changes are temporary');
    expect(fixture.nativeElement.querySelector('title')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Close');

    const headers: NodeListOf<HTMLElement> = fixture.nativeElement.querySelectorAll('mat-expansion-panel-header');
    const otherFieldsHeader = headers[0];
    expect(otherFieldsHeader.textContent).toContain('Other common fields');
    expect(otherFieldsHeader.getAttribute('aria-expanded')).toBe('false');
    otherFieldsHeader.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(otherFieldsHeader.getAttribute('aria-expanded')).toBe('true');
    const allInputs: NodeListOf<HTMLInputElement> =
      fixture.nativeElement.querySelectorAll(':scope .common-field input');
    expect(allInputs).toHaveLength(Object.keys(COMMON_SCALAR_FIELDS).length);
    const podcast = [...allInputs].find((item) => item.closest('label')?.textContent?.trim() === 'podcast');
    expect(podcast?.checked).toBe(false);
    podcast?.click();
    fixture.detectChanges();
    otherFieldsHeader.click();
    fixture.detectChanges();
    otherFieldsHeader.click();
    fixture.detectChanges();
    expect(podcast?.checked).toBe(true);

    const header = headers[1];
    expect(header.getAttribute('aria-expanded')).toBe('false');
    expect(fixture.nativeElement.textContent).not.toContain('custom tag');
    expect(fixture.nativeElement.textContent).not.toContain('Test warning');
    expect(fixture.nativeElement.textContent).not.toContain('common.genres[0]');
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
    expect(fixture.nativeElement.textContent).toContain('common.genres[0]');
    expect(fixture.nativeElement.textContent).toContain('Rock');
    expect(fixture.nativeElement.textContent).toContain('Uint8Array (3 bytes)');
    header.click();
    fixture.detectChanges();
    expect(header.getAttribute('aria-expanded')).toBe('false');
  });

  it('edits the signal form without changing the parsed metadata or retaining edits on reopen', async () => {
    const { promise, resolve } = Promise.withResolvers<File>();
    await create(promise);
    const original = {
      common: { title: 'Original', year: 2020, compilation: false },
      native: {},
      format: {},
      quality: {}
    };
    extractAllMetadata.mockResolvedValue(original);
    resolve(file);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelectorAll(':scope .common-field input').length).toBeGreaterThan(0);
    });
    const inputFor = (key: string): HTMLInputElement => {
      const labels: NodeListOf<HTMLLabelElement> = fixture.nativeElement.querySelectorAll('.common-field');
      const input = [...labels]
        .find((label) => label.querySelector('span')?.textContent?.trim() === key)
        ?.querySelector('input');
      if (!input) throw new Error(`Missing input ${key}`);
      return input;
    };
    const title = inputFor('title');
    title.value = 'Changed';
    title.dispatchEvent(new Event('input'));
    const year = inputFor('year');
    year.value = '2024';
    year.dispatchEvent(new Event('input'));
    inputFor('compilation').click();
    fixture.detectChanges();
    expect(original.common).toEqual({ title: 'Original', year: 2020, compilation: false });
    expect(title.value).toBe('Changed');
    expect(year.value).toBe('2024');
    expect(inputFor('compilation').checked).toBe(true);
    fixture.destroy();
    fixture = TestBed.createComponent(FileMetadataDialogComponent);
    fixture.detectChanges();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(inputFor('title').value).toBe('Original');
    });
    expect(inputFor('year').value).toBe('2020');
    expect(inputFor('compilation').checked).toBe(false);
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
