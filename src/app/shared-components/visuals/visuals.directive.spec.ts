import { ElementRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AudioService } from '../../services/audio/audio.service';
import { VisualsDirective } from './visuals.directive';

class MockVisualsWorker {
  static readonly instances: MockVisualsWorker[] = [];
  readonly postMessage = vi.fn();
  readonly terminate = vi.fn();
  readonly listeners = new Map<string, Set<(event: never) => void>>();

  constructor() {
    MockVisualsWorker.instances.push(this);
  }

  addEventListener(type: string, listener: (event: never) => void): void {
    const listeners = this.listeners.get(type) ?? new Set();
    listeners.add(listener);
    this.listeners.set(type, listeners);
  }

  removeEventListener(type: string, listener: (event: never) => void): void {
    this.listeners.get(type)?.delete(listener);
  }

  respond(index: number, value: unknown): void {
    const request = this.postMessage.mock.calls[index][0] as { id: string };
    const listeners = this.listeners.get('message') ?? [];
    for (const listener of listeners) {
      listener({ data: { id: request.id, type: 'RAW', value } } as never);
    }
  }

  fail(): void {
    const listeners = this.listeners.get('error') ?? [];
    for (const listener of listeners) {
      listener({ message: 'worker failed' } as never);
    }
  }
}

describe('VisualsDirective worker communication', () => {
  const offscreen = {};
  const analyser = {
    fftSize: 8,
    frequencyBinCount: 4,
    getByteFrequencyData: vi.fn(),
    getByteTimeDomainData: vi.fn()
  };
  const audio = {
    sampleRate: () => 48_000,
    plugInNewAnalyserNode: () => analyser,
    disconnectAnalyserNode: vi.fn()
  };
  let frame: FrameRequestCallback;
  let directive: VisualsDirective;

  beforeEach(() => {
    MockVisualsWorker.instances.length = 0;
    vi.stubGlobal('Worker', MockVisualsWorker);
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = vi.fn();
        disconnect = vi.fn();
      }
    );
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      frame = callback;
      return 1;
    });
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    vi.spyOn(performance, 'now').mockReturnValue(100);
    TestBed.configureTestingModule({
      providers: [
        { provide: AudioService, useValue: audio },
        { provide: ElementRef, useValue: { nativeElement: { transferControlToOffscreen: () => offscreen } } }
      ]
    });
    directive = TestBed.runInInjectionContext(() => new VisualsDirective());
    TestBed.tick();
  });

  afterEach(() => {
    directive.ngOnDestroy();
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('transfers the canvas and reuses returned frame buffers', async () => {
    const worker = MockVisualsWorker.instances[0];
    expect(worker.postMessage.mock.calls[0][0]).toMatchObject({ path: ['setCanvas'] });
    expect(worker.postMessage.mock.calls[0][1]).toEqual([offscreen]);
    expect(worker.postMessage.mock.calls[1][0]).toMatchObject({ path: ['configure'] });
    const drawCall = worker.postMessage.mock.calls[2];
    expect(drawCall[0]).toMatchObject({ path: ['draw'] });
    const buffer = drawCall[0].argumentList[0].value as Uint8Array<ArrayBuffer>;
    expect(drawCall[1]).toEqual([buffer.buffer]);
    worker.respond(2, buffer);
    await vi.waitFor(() => expect(analyser.getByteFrequencyData).toHaveBeenCalledOnce());
    await Promise.resolve();
    vi.mocked(performance.now).mockReturnValue(120);
    frame(120);
    const nextDraw = worker.postMessage.mock.calls[3];
    expect(nextDraw[0].argumentList[0].value).toBe(buffer);
  });

  it('stops scheduling frames after a worker failure', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const worker = MockVisualsWorker.instances[0];
    worker.fail();
    expect(log).toHaveBeenCalledOnce();
    expect(cancelAnimationFrame).toHaveBeenCalledWith(1);
    const calls = worker.postMessage.mock.calls.length;
    frame(120);
    expect(worker.postMessage).toHaveBeenCalledTimes(calls);
  });
});
