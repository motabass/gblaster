import { DOCUMENT, inject, Service } from '@angular/core';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { EventManager } from '@angular/platform-browser';
import { Observable, Subscription } from 'rxjs';
import {
  type KeyboardShortcutData,
  KeyboardShortcutsHelpDialogComponent
} from './keyboard-shortcuts-help-dialog.component';

export interface KeyboardShortcut {
  element: HTMLElement;
  keys: KeyboardShortcutKeys;
  description: string;
  callback: () => unknown;
}

export type KeyboardShortcutKeys = `${string}+${string}`;

export interface KeyboardShortcutInfo {
  description: string;
  subscription: Subscription;
}

/**
Registers keyboard shortcuts and manages their help dialog.
*/
@Service()
export class KeyboardService {
  readonly #eventManager = inject(EventManager);
  readonly #document = inject(DOCUMENT);
  readonly #dialog = inject(MatDialog);

  readonly #defaults: Partial<KeyboardShortcut> = {
    element: this.#document.documentElement
  };

  readonly #keyboardShortcuts: Map<string, KeyboardShortcutInfo> = new Map<string, KeyboardShortcutInfo>();

  #helpOpen = false;

  #dialogRef?: MatDialogRef<KeyboardShortcutsHelpDialogComponent>;

  #pause = false;

  /**
  Registers the shortcut that opens the keyboard help dialog.
  */
  initialize() {
    this.register({
      keys: 'shift+h',
      description: 'Öffnet diesen Hilfe-Dialog',
      callback: () => {
        this.toggleHelpDialog();
      }
    });
  }

  /**
  Registers a keyboard shortcut and returns its normalized key string when successful.
  @param keyboardShortcutOptions Keyboard shortcut configuration, including its key combination and callback.
  */
  register(keyboardShortcutOptions: Partial<KeyboardShortcut>): string | undefined {
    if (!keyboardShortcutOptions.keys) {
      return;
    }

    if (this.#keyboardShortcuts.get(keyboardShortcutOptions.keys)) {
      console.warn(`Keyboard shortcut ${keyboardShortcutOptions.keys} already registered!`);
      return;
    }

    const merged = {
      ...this.#defaults,
      ...keyboardShortcutOptions,
      keys: keyboardShortcutOptions.keys.replaceAll('+', '.')
    };
    const event = `keydown.${merged.keys}`;

    const observable = new Observable((observer) => {
      const handler = (e: KeyboardEvent) => {
        e.preventDefault();
        e.stopPropagation();
        if (!this.#pause) {
          observer.next(e);
        }
        return false;
      };

      if (merged.element) {
        const dispose = this.#eventManager.addEventListener(merged.element, event, handler);
        return () => {
          dispose();
          this.#keyboardShortcuts.delete(merged.keys);
        };
      }
      return () => {
        /*
        empty
        */
      };
    });

    const sub = observable.subscribe(keyboardShortcutOptions.callback);
    this.#keyboardShortcuts.set(merged.keys, {
      description: merged.description ?? '',
      subscription: sub
    });

    return merged.keys;
  }

  /**
  Removes a previously registered keyboard shortcut by its key combination.
  @param keys Key combination used when the keyboard shortcut was registered.
  */
  unregister(keys: KeyboardShortcutKeys) {
    const realKeys = keys.replaceAll('+', '.');
    const hk = this.#keyboardShortcuts.get(realKeys);

    if (hk) {
      hk.subscription.unsubscribe();
    } else {
      console.warn(`Keyboard shortcut ${keys} is not registered`);
    }
  }

  /**
  Temporarily disables registered keyboard shortcut callbacks.
  */
  pause() {
    this.#pause = true;
  }

  /**
  Re-enables registered keyboard shortcut callbacks.
  */
  resume() {
    this.#pause = false;
  }

  /**
  Opens or closes the dialog listing all registered keyboard shortcuts.
  */
  toggleHelpDialog() {
    if (this.#helpOpen) {
      this.#helpOpen = false;
      this.#dialogRef?.close();
    } else {
      this.#helpOpen = true;
      const dialogReference = this.#dialog.open<KeyboardShortcutsHelpDialogComponent, KeyboardShortcutData>(
        KeyboardShortcutsHelpDialogComponent,
        {
          width: '360px',
          hasBackdrop: false,
          data: { registeredKeyboardShortcuts: this.#keyboardShortcuts }
        }
      );
      dialogReference.afterClosed().subscribe(() => {
        this.#helpOpen = false;
      });
      this.#dialogRef = dialogReference;
    }
  }
}
