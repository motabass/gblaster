import type { VisualsWorker } from './visuals.worker';
import { expose, transfer } from 'comlink';

vi.mock('comlink', () => ({
  expose: vi.fn(),
  transfer: vi.fn((value: unknown) => value)
}));

describe('visuals worker', () => {
  let worker: VisualsWorker;
  const gradient = { addColorStop: vi.fn() };
  const context = {
    createLinearGradient: vi.fn(() => gradient),
    clearRect: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    stroke: vi.fn()
  };
  const canvas = {
    width: 100,
    height: 50,
    getContext: vi.fn(() => context)
  } as unknown as OffscreenCanvas;

  beforeEach(async () => {
    vi.resetModules();
    vi.mocked(expose).mockReset();
    vi.mocked(transfer).mockClear();
    await import('./visuals.worker');
    worker = vi.mocked(expose).mock.calls[0][0] as VisualsWorker;
    worker.setCanvas(canvas);
  });

  it('renders frames and returns the same transferable buffer for reuse', () => {
    worker.configure({
      mode: 'osc',
      mainColor: '#111',
      peakColor: '#eee',
      alpha: 1,
      bufferLength: 4,
      thickness: 2
    });
    const data = new Uint8Array([128, 130, 120, 128]);
    expect(worker.draw(data)).toBe(data);
    expect(context.stroke).toHaveBeenCalled();
    expect(transfer).toHaveBeenCalledWith(data, [data.buffer]);
  });

  it('resizes and clears the canvas', () => {
    worker.resize({ width: 200, height: 80 });
    expect(canvas.width).toBe(200);
    expect(canvas.height).toBe(80);
    worker.stop();
    expect(context.clearRect).toHaveBeenLastCalledWith(0, 0, 200, 80);
  });
});
