import { inject, Service, signal } from '@angular/core';
import { LocalStorageService } from 'ngx-webstorage';

export type VisualizerMode = 'off' | 'bars' | 'osc' | 'circular-bars' | 'circular-osc';

/**
Stores and cycles the currently selected audio visualizer mode.
*/
@Service()
export class VisualizerService {
  readonly #localStorageService = inject(LocalStorageService);

  readonly #visualMode = signal<VisualizerMode>(this.#localStorageService.retrieve('visualMode') ?? 'off');
  /**
  Currently selected visualizer mode.
  */
  readonly visualMode = this.#visualMode.asReadonly();

  /**
  Advances to the next visualizer mode and persists the selection.
  */
  toggleVisualMode() {
    const nextMode = getNextVisualizerMode(this.visualMode());
    this.#visualMode.set(nextMode);
    this.#localStorageService.store('visualMode', nextMode);
  }
}

/**
Returns the next visualizer mode in the cycle.
@param currentMode Current visualizer mode.
@returns The next visualizer mode.
*/
export function getNextVisualizerMode(currentMode: VisualizerMode): VisualizerMode {
  switch (currentMode) {
    case 'off': {
      return 'bars';
    }
    case 'bars': {
      return 'circular-bars';
    }
    case 'circular-bars': {
      return 'osc';
    }
    case 'osc': {
      return 'circular-osc';
    }
    case 'circular-osc': {
      return 'off';
    }
  }
}
