import { updateBuffer } from 'music-metadata';

vi.mock('music-metadata', () => ({
  updateBuffer: vi.fn()
}));

class MockWorker {
  static readonly instances: MockWorker[] = [];
  readonly postMessage = vi.fn();
  readonly terminate = vi.fn();
  readonly listeners = new Map<string, Set<(event: never) => void>>();

  constructor() {
    MockWorker.instances.push(this);
  }

  addEventListener(type: string, listener: (event: never) => void) {
    const listeners = this.listeners.get(type) ?? new Set();
    listeners.add(listener);
    this.listeners.set(type, listeners);
  }

  removeEventListener(type: string, listener: (event: never) => void) {
    this.listeners.get(type)?.delete(listener);
  }

  respond(index: number, value: unknown) {
    const request = this.postMessage.mock.calls[index][0] as { id: string };
    const listeners = this.listeners.get('message') ?? [];
    for (const listener of listeners) {
      listener({ data: { id: request.id, type: 'RAW', value } } as never);
    }
  }

  respondError(index: number, message: string) {
    const request = this.postMessage.mock.calls[index][0] as { id: string };
    const listeners = this.listeners.get('message') ?? [];
    for (const listener of listeners) {
      listener({
        data: {
          id: request.id,
          type: 'HANDLER',
          name: 'throw',
          value: { isError: true, value: { name: 'Error', message } }
        }
      } as never);
    }
  }

  fail(message: string) {
    const listeners = this.listeners.get('error') ?? [];
    for (const listener of listeners) {
      listener({ message } as never);
    }
  }

  failMessage() {
    const listeners = this.listeners.get('messageerror') ?? [];
    for (const listener of listeners) {
      listener({} as never);
    }
  }
}

describe('MediaTagsService', () => {
  let mockedUpdateBuffer = vi.mocked(updateBuffer);
  let mediaTagsServiceConstructor: typeof import('./media-tags.service').MediaTagsService;

  beforeEach(async () => {
    vi.resetModules();
    const metadata = await import('music-metadata');
    mockedUpdateBuffer = vi.mocked(metadata.updateBuffer);
    ({ MediaTagsService: mediaTagsServiceConstructor } = await import('./media-tags.service'));
    MockWorker.instances.length = 0;
    mockedUpdateBuffer.mockReset();
    vi.stubGlobal('Worker', MockWorker);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('keeps projected and full requests separate and resolves concurrent requests out of order', async () => {
    const service = new mediaTagsServiceConstructor();
    const file = new File(['audio'], 'song.mp3');
    const tagsPromise = service.extractTags(file);
    const metadataPromise = service.extractAllMetadata(file);
    await Promise.resolve();
    const worker = MockWorker.instances[0];
    expect(worker.postMessage.mock.calls[0][0]).toMatchObject({
      type: 'APPLY',
      path: ['extractTags'],
      argumentList: [{ type: 'RAW', value: file }]
    });
    expect(worker.postMessage.mock.calls[1][0]).toMatchObject({
      type: 'APPLY',
      path: ['extractAllMetadata'],
      argumentList: [{ type: 'RAW', value: file }]
    });
    const metadata = { format: {}, common: { title: 'fresh' }, native: { ID3: [] }, quality: { warnings: [] } };
    worker.respond(1, metadata);
    worker.respond(0, { title: 'cached import', format: {} });
    await expect(metadataPromise).resolves.toEqual(metadata);
    await expect(tagsPromise).resolves.toEqual({ title: 'cached import', format: {} });
    service.ngOnDestroy();
  });

  it('rejects missing worker results', async () => {
    const service = new mediaTagsServiceConstructor();
    const file = new File(['audio'], 'bad.mp3');
    const worker = MockWorker.instances[0];
    const missing = service.extractAllMetadata(file);
    await Promise.resolve();
    worker.respond(0, undefined);
    await expect(missing).rejects.toThrow('returned no metadata');
    service.ngOnDestroy();
  });

  it('propagates errors returned by the worker', async () => {
    const service = new mediaTagsServiceConstructor();
    const request = service.extractAllMetadata(new File(['audio'], 'bad.mp3'));
    MockWorker.instances[0].respondError(0, 'Invalid audio');
    await expect(request).rejects.toThrow('Invalid audio');
    service.ngOnDestroy();
  });

  it('times out requests and rejects pending and future requests after a worker failure', async () => {
    vi.useFakeTimers();
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const service = new mediaTagsServiceConstructor();
      const file = new File(['audio'], 'song.mp3');
      const timeout = service.extractTags(file, 100);
      const timeoutAssertion = expect(timeout).rejects.toThrow('Metadata extraction timed out');
      await vi.advanceTimersByTimeAsync(100);
      await timeoutAssertion;
      const pending = service.extractAllMetadata(file);
      MockWorker.instances[0].fail('worker failed');
      await expect(pending).rejects.toThrow('worker failed');
      await expect(service.extractTags(file)).rejects.toThrow('worker failed');
      service.ngOnDestroy();
    } finally {
      errorLog.mockRestore();
      vi.useRealTimers();
    }
  });

  it('rejects outstanding and subsequent requests when destroyed', async () => {
    const service = new mediaTagsServiceConstructor();
    const file = new File(['audio'], 'song.mp3');
    const pending = service.extractTags(file);
    service.ngOnDestroy();
    await expect(pending).rejects.toThrow('Service was destroyed');
    await expect(service.extractTags(file)).rejects.toThrow('Service was destroyed');
    expect(MockWorker.instances[0].terminate).toHaveBeenCalledOnce();
    expect(MockWorker.instances[0].listeners.get('error')?.size).toBe(0);
    expect(MockWorker.instances[0].listeners.get('messageerror')?.size).toBe(0);
  });

  it('rejects pending and future requests on a message deserialization failure', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const service = new mediaTagsServiceConstructor();
      const file = new File(['audio'], 'song.mp3');
      const pending = service.extractTags(file);
      MockWorker.instances[0].failMessage();
      await expect(pending).rejects.toThrow('Worker message could not be deserialized');
      await expect(service.extractTags(file)).rejects.toThrow('Worker message could not be deserialized');
      service.ngOnDestroy();
    } finally {
      log.mockRestore();
    }
  });

  it('writes the updated audio buffer to the selected file handle', async () => {
    const service = new mediaTagsServiceConstructor();
    const file = new File(['audio'], 'song.mp3');
    const updatedBuffer = new Uint8Array([1, 2, 3]);
    mockedUpdateBuffer.mockResolvedValue(updatedBuffer);
    const writable = {
      write: vi.fn().mockResolvedValue(undefined),
      close: vi.fn().mockResolvedValue(undefined),
      abort: vi.fn().mockResolvedValue(undefined)
    };
    const handle = {
      createWritable: vi.fn().mockResolvedValue(writable)
    } as unknown as FileSystemFileHandle;
    const patch = { title: 'Updated' };

    await service.writeTags(file, handle, patch);

    expect(mockedUpdateBuffer).toHaveBeenCalledWith(file, patch, undefined);
    expect(handle.createWritable).toHaveBeenCalledOnce();
    expect(writable.write).toHaveBeenCalledWith(updatedBuffer);
    expect(writable.close).toHaveBeenCalledOnce();
    expect(writable.abort).not.toHaveBeenCalled();
    service.ngOnDestroy();
  });

  it('aborts the writable file when the write fails', async () => {
    const service = new mediaTagsServiceConstructor();
    mockedUpdateBuffer.mockResolvedValue(new Uint8Array([1]));
    const failure = new Error('disk full');
    const writable = {
      write: vi.fn().mockRejectedValue(failure),
      close: vi.fn(),
      abort: vi.fn().mockResolvedValue(undefined)
    };
    const handle = {
      createWritable: vi.fn().mockResolvedValue(writable)
    } as unknown as FileSystemFileHandle;

    await expect(service.writeTags(new File(['audio'], 'song.mp3'), handle, { title: 'Updated' })).rejects.toBe(
      failure
    );

    expect(writable.abort).toHaveBeenCalledOnce();
    expect(writable.close).not.toHaveBeenCalled();
    service.ngOnDestroy();
  });

  it('passes the replacement option when writing ID3 tags', async () => {
    const service = new mediaTagsServiceConstructor();
    mockedUpdateBuffer.mockResolvedValue(new Uint8Array([1]));
    const writable = { write: vi.fn(), close: vi.fn(), abort: vi.fn() };
    const handle = { createWritable: vi.fn().mockResolvedValue(writable) } as unknown as FileSystemFileHandle;
    const file = new File(['audio'], 'old.mp3');
    const patch = { title: 'New' };
    await service.writeTags(file, handle, patch, true);
    expect(mockedUpdateBuffer).toHaveBeenLastCalledWith(file, patch, { replaceId3: true });
    expect(writable.write).toHaveBeenCalledOnce();
    service.ngOnDestroy();
  });
});
