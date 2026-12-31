import type { IAudioMetadata } from 'music-metadata';
import { parseBlob } from 'music-metadata';
import type { MediaTagsWorker } from './media-tags.worker';
import { expose } from 'comlink';

vi.mock('comlink', () => ({ expose: vi.fn() }));
vi.mock('music-metadata', () => ({ parseBlob: vi.fn() }));

describe('metadata worker', () => {
  const file = new File(['audio'], 'song.mp3');
  const metadata: IAudioMetadata = {
    common: {
      title: 'Title',
      artist: 'Artist',
      trackNumber: 1,
      getArtist: () => 'Artist',
      getArtists: () => ['Artist']
    },
    native: { ID3: [{ id: 'TXXX', value: 'custom' }] },
    nativeTyped: {},
    format: { tagTypes: [], trackInfo: [] },
    quality: { warnings: [] },
    tracks: []
  };
  let worker: MediaTagsWorker;

  beforeEach(async () => {
    Object.defineProperties(metadata.common, {
      getArtist: { enumerable: false },
      getArtists: { enumerable: false }
    });
    vi.resetModules();
    vi.mocked(parseBlob).mockReset();
    vi.mocked(expose).mockReset();
    await import('./media-tags.worker');
    worker = vi.mocked(expose).mock.calls[0][0] as MediaTagsWorker;
  });

  it('returns all parsed sections for full requests', async () => {
    vi.mocked(parseBlob).mockResolvedValue(metadata);
    const result = await worker.extractAllMetadata(file);
    expect(parseBlob).toHaveBeenCalledWith(file, {
      duration: false,
      includeChapters: false,
      skipPostHeaders: false,
      skipCovers: false
    });
    expect(result).toEqual({ common: metadata.common, native: metadata.native, format: metadata.format });
    expect(() => structuredClone(result)).not.toThrow();
  });

  it('keeps projected tag requests compatible and reports full-read parser failures', async () => {
    vi.mocked(parseBlob).mockResolvedValueOnce(metadata).mockRejectedValueOnce(new Error('Invalid audio'));
    await expect(worker.extractTags(file)).resolves.toEqual({
      picture: undefined,
      title: 'Title',
      artist: 'Artist',
      track: { no: 1, of: undefined },
      album: undefined,
      year: undefined,
      format: metadata.format
    });
    await expect(worker.extractAllMetadata(file)).rejects.toThrow('Invalid audio');
  });
});
