import type { OnDestroy } from '@angular/core';
import { Directive, effect, ElementRef, inject, input } from '@angular/core';
import type { FrequencyBarsConfig, OsciloscopeConfig } from '../../player/visualizer/visualizer.component';
import type { VisualizerMode } from '../../player/visualizer/visualizer.service';
import type { VisualizerOptions, VisualsWorker } from './visuals.worker';
import { transfer } from 'comlink';
import { AudioService } from '../../services/audio/audio.service';
import { createComlinkWorker } from '../../services/comlink-worker';

const FALLBACK_PRIMARY_COLOR = '#424242';
const FALLBACK_ACCENT_COLOR = '#bcbcbc';

interface VisualsColorConfig {
  mainColor?: string;
  peakColor?: string;
  alpha?: number;
}

@Directive({
  selector: '[mtbVisual]'
})
export class VisualsDirective implements OnDestroy {
  #audioService = inject(AudioService);
  #internalAnalyzer: AnalyserNode | undefined;
  readonly #canvas: HTMLCanvasElement;
  #animationFrameRef?: number;
  readonly #visualizerWorker: ReturnType<typeof createComlinkWorker<VisualsWorker>>;
  #resizeObserver: ResizeObserver;
  readonly #availableBuffers: Uint8Array<ArrayBuffer>[] = [];
  #activeDataMethod: 'getByteFrequencyData' | 'getByteTimeDomainData' | undefined;
  #activeAnalyser: AnalyserNode | undefined;
  #bufferSize = 0;
  #lastUpdateTime = 0;
  readonly #updateInterval = 1000 / 60;
  #bufferGeneration = 0;
  #destroyed = false;
  #workerFailed = false;

  readonly #draw = (): void => {
    const dataMethod = this.#activeDataMethod;
    const analyser = this.#activeAnalyser;

    if (!dataMethod || !analyser) {
      this.#animationFrameRef = undefined;
      return;
    }

    const now = performance.now();
    if (now - this.#lastUpdateTime >= this.#updateInterval) {
      const buffer = this.#availableBuffers.pop();
      if (buffer) {
        analyser[dataMethod](buffer);
        const generation = this.#bufferGeneration;
        void this.#visualizerWorker.remote
          .draw(transfer(buffer, [buffer.buffer]))
          .then((reusableBuffer) => {
            if (
              !this.#destroyed &&
              !this.#workerFailed &&
              generation === this.#bufferGeneration &&
              reusableBuffer.byteLength === this.#bufferSize &&
              this.#activeDataMethod &&
              this.#availableBuffers.length < 3
            ) {
              this.#availableBuffers.push(reusableBuffer);
            }
          })
          .catch(this.#handleWorkerFailure);
        this.#lastUpdateTime = now;
      }
    }

    this.#animationFrameRef = requestAnimationFrame(this.#draw);
  };

  readonly mode = input<VisualizerMode>('bars');

  readonly barsConfig = input<FrequencyBarsConfig>({
    gap: 0,
    capHeight: 1,
    barCount: 24,
    capFalldown: 0.5
  });

  readonly oscConfig = input<OsciloscopeConfig>({ thickness: 2 });

  readonly colorConfig = input<VisualsColorConfig>({});

  readonly analyser = input<AnalyserNode>();

  readonly fftSize = input<number>();

  constructor() {
    const elr = inject<ElementRef<HTMLCanvasElement>>(ElementRef);

    this.#canvas = elr.nativeElement;

    this.#visualizerWorker = createComlinkWorker<VisualsWorker>(
      new Worker(new URL('visuals.worker', import.meta.url), { type: 'module' }),
      this.#handleWorkerFailure
    );

    this.#initializeCanvas();

    this.#resizeObserver = this.#setupResizeObserver();
    effect(() => {
      if (this.#workerFailed) {
        return;
      }
      const currentMode = this.mode();
      if (currentMode === 'off') {
        this.#bufferGeneration++;
        this.#activeDataMethod = undefined;
        this.#activeAnalyser = undefined;
        this.#availableBuffers.length = 0;
        this.#bufferSize = 0;
        this.#stopVisualizer();
        return;
      }

      const barsConfig = this.barsConfig();
      const oscConfig = this.oscConfig();
      const colorConfig = this.colorConfig();
      const analyser = this.#analyserNode;
      const fftSize = this.fftSize() ?? analyser.fftSize;
      const sampleRate = this.#audioService.sampleRate();

      this.#configureVisualizer(currentMode, analyser, fftSize, sampleRate, barsConfig, oscConfig, colorConfig);
    });
  }

  #initializeCanvas(): void {
    const offscreenCanvas = this.#canvas.transferControlToOffscreen();
    void this.#visualizerWorker.remote
      .setCanvas(transfer(offscreenCanvas, [offscreenCanvas]))
      .catch(this.#handleWorkerFailure);
  }

  #setupResizeObserver() {
    const observer = new ResizeObserver((entries) => {
      if (this.#workerFailed || this.#destroyed) {
        return;
      }
      const rect = entries[0].contentRect;
      void this.#visualizerWorker.remote
        .resize({ width: rect.width, height: rect.height })
        .catch(this.#handleWorkerFailure);
    });
    observer.observe(this.#canvas);
    return observer;
  }

  get #analyserNode(): AnalyserNode {
    const analyserValue = this.analyser();
    if (analyserValue) {
      return analyserValue;
    }
    if (!this.#internalAnalyzer) {
      this.#internalAnalyzer = this.#audioService.plugInNewAnalyserNode();
    }
    return this.#internalAnalyzer;
  }

  #configureVisualizer(
    mode: Exclude<VisualizerMode, 'off'>,
    analyser: AnalyserNode,
    fftSize: number,
    sampleRate: number,
    barsConfig: FrequencyBarsConfig,
    oscConfig: OsciloscopeConfig,
    colorConfig: VisualsColorConfig
  ): void {
    const isBars = mode === 'bars' || mode === 'circular-bars';
    const bufferSize = analyser.frequencyBinCount;
    if (bufferSize !== this.#bufferSize) {
      this.#bufferGeneration++;
      this.#bufferSize = bufferSize;
      this.#availableBuffers.length = 0;
      for (let index = 0; index < 3; index++) {
        this.#availableBuffers.push(new Uint8Array(bufferSize));
      }
    }

    this.#activeAnalyser = analyser;
    this.#activeDataMethod = isBars ? 'getByteFrequencyData' : 'getByteTimeDomainData';

    const baseOptions = {
      mode,
      mainColor: colorConfig.mainColor || FALLBACK_PRIMARY_COLOR,
      peakColor: colorConfig.peakColor || FALLBACK_ACCENT_COLOR,
      alpha: colorConfig.alpha ?? 1,
      bufferLength: bufferSize
    };
    let visualizerOptions: VisualizerOptions;
    if (mode === 'bars' || mode === 'circular-bars') {
      visualizerOptions = {
        ...baseOptions,
        mode,
        barCount: barsConfig.barCount,
        gap: barsConfig.gap,
        capHeight: barsConfig.capHeight,
        capFalldown: barsConfig.capFalldown,
        fftSize,
        sampleRate
      };
    } else {
      visualizerOptions = {
        ...baseOptions,
        mode,
        thickness: oscConfig.thickness
      };
    }

    void this.#visualizerWorker.remote.configure(visualizerOptions).catch(this.#handleWorkerFailure);
    if (this.#animationFrameRef !== undefined) {
      return;
    }

    this.#lastUpdateTime = 0;
    this.#draw();
  }

  #stopVisualizer(): void {
    if (!this.#workerFailed && !this.#destroyed) {
      void this.#visualizerWorker.remote.stop().catch(this.#handleWorkerFailure);
    }
    if (this.#animationFrameRef === undefined) {
      return;
    }

    cancelAnimationFrame(this.#animationFrameRef);
    this.#animationFrameRef = undefined;
  }

  readonly #handleWorkerFailure = (error: unknown): void => {
    if (this.#destroyed || this.#workerFailed) {
      return;
    }
    console.error('Visualizer worker error:', error);
    this.#workerFailed = true;
    this.#activeDataMethod = undefined;
    this.#activeAnalyser = undefined;
    this.#availableBuffers.length = 0;
    this.#stopVisualizer();
  };

  ngOnDestroy(): void {
    this.#stopVisualizer();
    this.#destroyed = true;
    this.#resizeObserver.disconnect();

    // Disconnect internal analyzer if it exists
    if (this.#internalAnalyzer) {
      this.#audioService.disconnectAnalyserNode(this.#internalAnalyzer);
    }

    this.#visualizerWorker.terminate();
  }
}
