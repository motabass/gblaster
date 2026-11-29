import type { IAudioMetadata } from 'music-metadata';
import { parseBlob } from 'music-metadata';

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
    quality: { warnings: [] }
  };
  const postMessage = vi.fn();
  const addEventListener = vi.fn();

  beforeEach(async () => {
    Object.defineProperties(metadata.common, {
      getArtist: { enumerable: false },
      getArtists: { enumerable: false }
    });
    vi.resetModules();
    vi.mocked(parseBlob).mockReset();
    postMessage.mockReset();
    addEventListener.mockReset();
    vi.stubGlobal('postMessage', postMessage);
    vi.stubGlobal('addEventListener', addEventListener);
    await import('./metadata.worker');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns all parsed sections for full requests', async () => {
    vi.mocked(parseBlob).mockResolvedValue(metadata);
    const handler = addEventListener.mock.calls[0][1] as (event: MessageEvent) => void;
    handler({ data: { id: 'id-1', file, mode: 'full' } } as MessageEvent);
    await vi.waitFor(() => expect(postMessage).toHaveBeenCalled());
    expect(parseBlob).toHaveBeenCalledWith(file, {
      duration: true,
      includeChapters: true,
      skipPostHeaders: false,
      skipCovers: false
    });
    expect(postMessage).toHaveBeenCalledWith({
      id: 'id-1',
      metadata: { common: metadata.common, native: metadata.native, format: metadata.format, quality: metadata.quality }
    });
    expect(() => structuredClone(postMessage.mock.calls[0][0])).not.toThrow();
  });

  it('keeps projected tag requests compatible and reports full-read parser failures', async () => {
    vi.mocked(parseBlob).mockResolvedValueOnce(metadata).mockRejectedValueOnce(new Error('Invalid audio'));
    const handler = addEventListener.mock.calls[0][1] as (event: MessageEvent) => void;
    handler({ data: { id: 'id-0', file, mode: 'tags' } } as MessageEvent);
    await vi.waitFor(() => expect(postMessage).toHaveBeenCalledTimes(1));
    expect(postMessage).toHaveBeenCalledWith({
      id: 'id-0',
      tags: {
        picture: undefined,
        title: 'Title',
        artist: 'Artist',
        track: { no: 1, of: undefined },
        album: undefined,
        year: undefined,
        format: metadata.format
      }
    });
    handler({ data: { id: 'id-1', file, mode: 'full' } } as MessageEvent);
    await vi.waitFor(() => expect(postMessage).toHaveBeenCalledTimes(2));
    expect(postMessage).toHaveBeenCalledWith({ id: 'id-1', error: 'Invalid audio' });
  });
});
