import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatIconTestingModule } from '@angular/material/icon/testing';
import { MatSelect } from '@angular/material/select';
import { By } from '@angular/platform-browser';
import { LibraryService } from '../library.service';
import { Id3TagsService } from '../../services/metadata-service/id3-tags.service';
import { FileMetadataDialogComponent, metadataEntries } from './file-metadata-dialog.component';
import {
  COMMON_ARRAY_FIELDS,
  COMMON_SCALAR_FIELDS,
  commonMetadataFormModel,
  visibleCommonFields
} from './common-metadata-fields';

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
    const visible = visibleCommonFields({
      albumArtist: 'Artist',
      bpm: 0,
      compilation: false,
      mood: '',
      genres: ['Rock']
    });
    expect([...visible]).toEqual(expect.arrayContaining(['title', 'artist', 'album', 'trackNumber', 'year']));
    expect([...visible]).toEqual(expect.arrayContaining(['albumArtist', 'bpm', 'compilation']));
    expect(visible.has('mood')).toBe(false);
    expect(visible.has('podcast')).toBe(false);
    expect(visible.has('genres')).toBe(true);
    expect(visible.has('artists')).toBe(false);
  });

  it('creates independent models for every supported primitive array', () => {
    const genres = ['Rock', 'Rock'];
    const model = commonMetadataFormModel({ genres, discogsArtistId: [0, 123] });
    expect(model.arrays).toHaveLength(Object.keys(COMMON_ARRAY_FIELDS).length);
    expect(model.arrays).toContainEqual({ key: 'genres', kind: 'text', value: ['Rock', 'Rock'] });
    expect(model.arrays).toContainEqual({ key: 'discogsArtistId', kind: 'number', value: [0, 123] });
    expect(model.arrays).toContainEqual({ key: 'artists', kind: 'text', value: [] });
    model.arrays.find((field) => field.key === 'genres')?.value.push('Jazz');
    expect(genres).toEqual(['Rock', 'Rock']);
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

  it('displays read-only primitive arrays as comma-separated values', () => {
    const entries = metadataEntries({
      format: { tagTypes: ['ID3v2', 'ID3v1'], values: [0, false, '', null], empty: [] },
      native: { tags: [{ value: ['first', 'second'] }, { value: new Uint8Array([1, 2]) }] }
    });
    expect(entries).toContainEqual({ path: 'format.tagTypes', value: 'ID3v2, ID3v1' });
    expect(entries).toContainEqual({ path: 'format.values', value: '0, false, "", null' });
    expect(entries).toContainEqual({ path: 'format.empty', value: '[]' });
    expect(entries).toContainEqual({ path: 'native.tags[0].value', value: 'first, second' });
    expect(entries).toContainEqual({ path: 'native.tags[1].value', value: 'Uint8Array (2 bytes)' });
  });
});

async function checkAdditionalPanels(
  fixture: ComponentFixture<FileMetadataDialogComponent>,
  headers: NodeListOf<HTMLElement>
) {
  const sections = [
    { title: 'Pictures', path: 'common.picture[0].format', value: 'image/png' },
    { title: 'Format', path: 'format.tagTypes', value: 'ID3v2, ID3v1' },
    { title: 'Native tags', path: 'native.ID3[0].value', value: 'custom tag' }
  ];
  expect(headers).toHaveLength(4);
  expect(headers[0].textContent).toContain('Common tags');
  expect(headers[0].getAttribute('aria-expanded')).toBe('true');
  expect(fixture.nativeElement.textContent).not.toContain('Quality information');
  expect(fixture.nativeElement.textContent).not.toContain('Test warning');
  for (const section of sections) expect(fixture.nativeElement.textContent).not.toContain(section.path);
  for (const [index, section] of sections.entries()) {
    const header = headers[index + 1];
    expect(header.textContent).toContain(section.title);
    expect(header.getAttribute('aria-expanded')).toBe('false');
    header.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(header.getAttribute('aria-expanded')).toBe('true');
    const panel = header.closest('mat-expansion-panel');
    expect(panel?.textContent).toContain(section.path);
    expect(panel?.textContent).toContain(section.value);
    expect(panel?.textContent).not.toContain('common.genres[0]');
    expect(panel?.textContent).not.toContain('format.trackInfo');
    expect(panel?.textContent).not.toContain('Hidden track info');
    expect(panel?.textContent).not.toContain('quality.warnings');
    expect(panel?.textContent).not.toContain('Test warning');
    if (section.title === 'Pictures') {
      const images = panel?.querySelectorAll('img');
      expect(images).toHaveLength(2);
      expect(images?.[0].getAttribute('alt')).toBe('picture[0]: Front cover');
      expect(images?.[1].getAttribute('alt')).toBe('picture[1]');
      images?.[0].dispatchEvent(new Event('error'));
      fixture.detectChanges();
      expect(panel?.textContent).toContain('Could not display picture[0]: Front cover.');
      expect(panel?.querySelectorAll('img')).toHaveLength(1);
    }
    for (const other of sections) {
      if (other !== section) expect(panel?.textContent).not.toContain(other.path);
    }
    for (const [otherIndex, otherHeader] of [...headers].slice(1).entries()) {
      if (otherIndex !== index) expect(otherHeader.getAttribute('aria-expanded')).toBe('false');
    }
    header.click();
    fixture.detectChanges();
    expect(header.getAttribute('aria-expanded')).toBe('false');
  }
}

function mockImageUrls(): void {
  const originalUrl = URL;
  let nextUrl = 0;
  vi.stubGlobal(
    'URL',
    class extends originalUrl {
      static override readonly createObjectURL = vi.fn(() => `blob:test-${nextUrl++}`);
      static override readonly revokeObjectURL = vi.fn();
    }
  );
}

function verifyAndReleaseImages(fixture: ComponentFixture<FileMetadataDialogComponent>): void {
  expect(URL.createObjectURL).toHaveBeenCalledTimes(2);
  expect(URL.createObjectURL).toHaveBeenCalledWith(expect.objectContaining({ type: 'image/png', size: 3 }));
  fixture.destroy();
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:test-0');
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:test-1');
}

// eslint-disable-next-line max-lines-per-function -- Vitest suite groups setup and nested suites
describe('FileMetadataDialogComponent', () => {
  const file = new File(['audio'], 'song.mp3');
  let extractAllMetadata: ReturnType<typeof vi.fn>;
  let writeTags: ReturnType<typeof vi.fn>;
  let updateTrackAfterTagWrite: ReturnType<typeof vi.fn>;
  let closeDialog: ReturnType<typeof vi.fn>;
  let fixture: ComponentFixture<FileMetadataDialogComponent>;

  beforeEach(mockImageUrls);

  afterEach(() => {
    fixture?.destroy();
    vi.unstubAllGlobals();
  });

  function scalarInputs(): HTMLInputElement[] {
    return [
      ...fixture.nativeElement.querySelectorAll(
        ':scope mat-form-field.common-field input, :scope mat-checkbox.common-field input'
      )
    ];
  }

  function inputFor(key: string): HTMLInputElement {
    const input = scalarInputs().find((item) => {
      const field = item.closest('mat-form-field, mat-checkbox');
      return (field?.querySelector('mat-label') ?? field?.querySelector('label'))?.textContent?.trim() === key;
    });
    if (!input) throw new Error(`Missing input ${key}`);
    return input;
  }

  function addField(key: string): void {
    const select: MatSelect = fixture.debugElement.query(By.directive(MatSelect)).componentInstance;
    select.open();
    fixture.detectChanges();
    const option = [...document.querySelectorAll<HTMLElement>('mat-option')].find(
      (item) => item.textContent?.trim() === key
    );
    expect(option).toBeDefined();
    option?.click();
    fixture.detectChanges();
    expect(select.value).toBeNull();
    expect(select.options.some((item) => item.value === key)).toBe(false);
  }

  function editTitleAndSave(value: string): void {
    const title = inputFor('title');
    title.value = value;
    title.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    fixture.nativeElement.querySelector(':scope mat-dialog-actions button:not([mat-dialog-close])').click();
  }

  function expectInitialMetadataView(): void {
    expect(extractAllMetadata).toHaveBeenCalledWith(file);
    expect(fixture.nativeElement.textContent).not.toContain('format.bitrate');
    expect(scalarInputs()).toHaveLength(8);
    expect(inputFor('title').value).toBe('<title>');
    expect(inputFor('album').value).toBe('');
    expect(inputFor('year').value).toBe('0');
    expect(inputFor('bpm').value).toBe('123');
    expect(inputFor('compilation').checked).toBe(true);
    expect(inputFor('gapless').checked).toBe(false);
    expect(() => inputFor('podcast')).toThrow('Missing input podcast');
    expect(fixture.nativeElement.textContent).toContain('write them to the original audio file');
    expect(fixture.nativeElement.querySelector('metadata-chips').textContent).toContain('Rock');
  }

  function editAdditionalFields(): void {
    addField('mood');
    const mood = inputFor('mood');
    mood.value = 'Calm';
    mood.dispatchEvent(new Event('input'));

    addField('originalYear');
    expect(inputFor('originalYear').value).toBe('');
    addField('podcast');

    const podcast = inputFor('podcast');
    expect(podcast.checked).toBe(false);
    podcast.click();
    fixture.detectChanges();
    addField('artists');

    expect(podcast.checked).toBe(true);
    expect(mood.value).toBe('Calm');
    const artists: HTMLInputElement = fixture.nativeElement.querySelector('input[aria-label="Add artists"]');
    artists.value = 'New artist';
    artists.dispatchEvent(new Event('input'));
    artists.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 13, bubbles: true }));
    fixture.detectChanges();
  }

  async function toggleAndCheckAdditionalPanels(): Promise<void> {
    const headers: NodeListOf<HTMLElement> = fixture.nativeElement.querySelectorAll('mat-expansion-panel-header');
    expect(headers[0].getAttribute('aria-expanded')).toBe('true');
    headers[0].click();
    fixture.detectChanges();
    expect(headers[0].getAttribute('aria-expanded')).toBe('false');
    headers[0].click();
    fixture.detectChanges();
    expect(headers[0].getAttribute('aria-expanded')).toBe('true');
    expect(inputFor('mood').value).toBe('Calm');
    expect(inputFor('podcast').checked).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('New artist');
    await checkAdditionalPanels(fixture, headers);
    verifyAndReleaseImages(fixture);
  }

  async function saveWithPermission(permission: 'granted' | 'denied') {
    const requestPermission = vi.fn().mockResolvedValue(permission);
    const handle = { requestPermission } as unknown as FileSystemFileHandle;
    await create(Promise.resolve(file), handle);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(inputFor('title').value).toBe('<title>');
    });
    editTitleAndSave('Updated title');
    return { handle, requestPermission };
  }

  async function create(filePromise?: Promise<File>, fileHandle?: FileSystemFileHandle) {
    extractAllMetadata = vi.fn().mockResolvedValue({
      common: {
        title: '<title>',
        year: 0,
        compilation: true,
        bpm: 123,
        gapless: false,
        genres: ['Rock'],
        picture: [
          { format: 'image/png', description: 'Front cover', data: new Uint8Array([1, 2, 3]) },
          { format: 'image/jpeg', data: new Uint8Array([4, 5]) }
        ]
      },
      native: { ID3: [{ id: 'TXXX', value: 'custom tag' }] },
      format: { bitrate: 0, tagTypes: ['ID3v2', 'ID3v1'], trackInfo: [{ codecName: 'Hidden track info' }] },
      quality: { warnings: [{ message: 'Test warning' }] }
    });
    writeTags = vi.fn().mockResolvedValue(undefined);
    updateTrackAfterTagWrite = vi.fn().mockResolvedValue({
      hash: 'updated-track',
      fileName: 'song.mp3',
      format: {},
      coverUrl: { thumbUrl: '', originalUrl: '' }
    });
    closeDialog = vi.fn();
    const track = {
      hash: 'track',
      fileName: 'song.mp3',
      format: {},
      coverUrl: { thumbUrl: '', originalUrl: '' },
      fileHandle
    };
    await TestBed.configureTestingModule({
      imports: [FileMetadataDialogComponent, MatIconTestingModule],
      providers: [
        { provide: MAT_DIALOG_DATA, useValue: { track, file: filePromise } },
        { provide: MatDialogRef, useValue: { close: closeDialog } },
        { provide: Id3TagsService, useValue: { extractAllMetadata, writeTags } },
        { provide: LibraryService, useValue: { updateTrackAfterTagWrite } }
      ]
    }).compileComponents();
    fixture = TestBed.createComponent(FileMetadataDialogComponent);
    fixture.detectChanges();
  }

  describe('loading and editing', () => {
    it('shows loading and then displays fresh metadata as text', async () => {
      const { promise, resolve } = Promise.withResolvers<File>();
      await create(promise);
      expect(fixture.nativeElement.textContent).toContain('Reading file metadata');
      resolve(file);
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(fixture.nativeElement.textContent).toContain('title');
      });
      expectInitialMetadataView();
      expect(inputFor('title').closest('mat-form-field')?.querySelector('mat-label')?.textContent).toBe('title');
      expect(inputFor('year').closest('mat-form-field')?.querySelector('mat-label')?.textContent).toBe('year');
      expect(fixture.nativeElement.querySelector('title')).toBeNull();
      expect(fixture.nativeElement.textContent).toContain('Close');
      expect(fixture.nativeElement.querySelectorAll('input[aria-label="Add genres"]')).toHaveLength(1);

      const select: MatSelect = fixture.debugElement.query(By.directive(MatSelect)).componentInstance;
      const addIcon = fixture.nativeElement.querySelector(':scope mat-form-field mat-icon[svgIcon="add"]');
      expect(addIcon?.getAttribute('aria-hidden')).toBe('true');
      expect(addIcon?.hasAttribute('matprefix')).toBe(true);
      select.open();
      fixture.detectChanges();
      expect(select.options.some((option) => option.value === 'title')).toBe(false);
      expect(select.options.some((option) => option.value === 'genres')).toBe(false);
      select.close();
      editAdditionalFields();
      expect(fixture.nativeElement.textContent).toContain('New artist');
      expect(fixture.nativeElement.textContent).not.toContain('Other common fields');
      await toggleAndCheckAdditionalPanels();
    });

    it('does not create image URLs after the dialog is destroyed while reading metadata', async () => {
      const { promise, resolve } = Promise.withResolvers<unknown>();
      const filePromise = Promise.withResolvers<File>();
      await create(filePromise.promise);
      extractAllMetadata.mockReturnValue(promise);
      filePromise.resolve(file);
      await vi.waitFor(() => expect(extractAllMetadata).toHaveBeenCalled());
      fixture.destroy();
      resolve({ common: { picture: [{ format: 'image/png', data: new Uint8Array([1]) }] } });
      await promise;
      await Promise.resolve();
      expect(URL.createObjectURL).not.toHaveBeenCalled();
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
      const title = inputFor('title');
      title.value = 'Changed';
      title.dispatchEvent(new Event('input'));
      const year = inputFor('year');
      year.value = '2024';
      year.dispatchEvent(new Event('input'));
      inputFor('compilation').click();
      addField('mood');
      inputFor('mood').value = 'Temporary';
      inputFor('mood').dispatchEvent(new Event('input'));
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
      expect(() => inputFor('mood')).toThrow('Missing input mood');
      expect(fixture.nativeElement.textContent).not.toContain('Pictures');
      expect(fixture.nativeElement.textContent).toContain('Format');
      expect(fixture.nativeElement.textContent).toContain('Native tags');
      expect(fixture.nativeElement.textContent).not.toContain('Quality information');
    });
  });

  describe('field state', () => {
    it('disables the field selector after adding every remaining field', async () => {
      await create(Promise.resolve(file));
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(fixture.nativeElement.querySelector('mat-select')).not.toBeNull();
      });
      const select: MatSelect = fixture.debugElement.query(By.directive(MatSelect)).componentInstance;
      select.open();
      fixture.detectChanges();
      const keys: string[] = select.options.map((option) => option.value);
      select.close();
      for (const key of keys) addField(key);
      expect(select.disabled).toBe(true);
      expect(scalarInputs()).toHaveLength(Object.keys(COMMON_SCALAR_FIELDS).length);
      expect(fixture.nativeElement.querySelectorAll('metadata-chips')).toHaveLength(
        Object.keys(COMMON_ARRAY_FIELDS).length
      );
    }, 15_000);
  });

  describe('error handling', () => {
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

  describe('saving', () => {
    it('requests write permission and saves changed tags to the original file', async () => {
      const { handle, requestPermission } = await saveWithPermission('granted');

      await vi.waitFor(() =>
        expect(closeDialog).toHaveBeenCalledWith(expect.objectContaining({ hash: 'updated-track' }))
      );
      expect(requestPermission).toHaveBeenCalledWith({ mode: 'readwrite' });
      expect(writeTags).toHaveBeenCalledWith(file, handle, { title: 'Updated title' });
      expect(updateTrackAfterTagWrite).toHaveBeenCalledOnce();
    });

    it('reports denied write permission without attempting to write', async () => {
      await saveWithPermission('denied');

      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(fixture.nativeElement.textContent).toContain('Permission to write this file was not granted');
      });
      expect(writeTags).not.toHaveBeenCalled();
      expect(closeDialog).not.toHaveBeenCalled();
    });
  });
});
