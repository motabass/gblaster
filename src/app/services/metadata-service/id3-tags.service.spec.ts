import { Id3TagsService } from './id3-tags.service';

class MockWorker {
  static readonly instances: MockWorker[] = [];
  readonly postMessage = vi.fn();
  readonly terminate = vi.fn();
  readonly listeners = new Map<string, (event: MessageEvent) => void>();

  constructor() {
    MockWorker.instances.push(this);
  }

  addEventListener(type: string, listener: (event: MessageEvent) => void) {
    this.listeners.set(type, listener);
  }

  removeEventListener(type: string) {
    this.listeners.delete(type);
  }

  respond(data: object) {
    this.listeners.get('message')?.({ data } as MessageEvent);
  }
}

describe('Id3TagsService', () => {
  beforeEach(() => {
    MockWorker.instances.length = 0;
    vi.stubGlobal('Worker', MockWorker);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('keeps projected and full requests separate and resolves concurrent requests by id', async () => {
    const service = new Id3TagsService();
    const file = new File(['audio'], 'song.mp3');
    const tagsPromise = service.extractTags(file);
    const metadataPromise = service.extractAllMetadata(file);
    const worker = MockWorker.instances[0];
    expect(worker.postMessage).toHaveBeenNthCalledWith(1, { id: 'id-0', file, mode: 'tags' });
    expect(worker.postMessage).toHaveBeenNthCalledWith(2, { id: 'id-1', file, mode: 'full' });
    const metadata = { format: {}, common: { title: 'fresh' }, native: { ID3: [] }, quality: { warnings: [] } };
    worker.respond({ id: 'id-1', metadata });
    worker.respond({ id: 'id-0', tags: { title: 'cached import', format: {} } });
    await expect(metadataPromise).resolves.toEqual(metadata);
    await expect(tagsPromise).resolves.toEqual({ title: 'cached import', format: {} });
    service.ngOnDestroy();
  });

  it('rejects full-read errors and missing worker results', async () => {
    const service = new Id3TagsService();
    const file = new File(['audio'], 'bad.mp3');
    const worker = MockWorker.instances[0];
    const failure = service.extractAllMetadata(file);
    worker.respond({ id: 'id-0', error: 'Invalid audio' });
    await expect(failure).rejects.toThrow('Invalid audio');
    const missing = service.extractAllMetadata(file);
    worker.respond({ id: 'id-1' });
    await expect(missing).rejects.toThrow('returned no metadata');
    service.ngOnDestroy();
  });
});
