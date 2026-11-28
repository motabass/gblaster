import { Component, inject } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogContent, MatDialogRef, MatDialogTitle } from '@angular/material/dialog';
import type { KeyboardShortcutInfo } from './keyboard-service';
import { MatIcon } from '@angular/material/icon';
import { MatIconButton } from '@angular/material/button';

export interface KeyboardShortcutData {
  registeredKeyboardShortcuts: Map<string, KeyboardShortcutInfo>;
}

/**
Shows the registered keyboard shortcuts in a dialog.
*/
@Component({
  imports: [MatDialogTitle, MatDialogContent, MatIconButton, MatIcon],
  templateUrl: './keyboard-shortcuts-help-dialog.component.html',
  styleUrl: './keyboard-shortcuts-help-dialog.component.scss'
})
export class KeyboardShortcutsHelpDialogComponent {
  protected dialogRef = inject<MatDialogRef<KeyboardShortcutsHelpDialogComponent>>(MatDialogRef);
  protected data = inject<KeyboardShortcutData>(MAT_DIALOG_DATA);

  /**
  Returns the registered keyboard shortcuts as an iterable list for the template.
  */
  protected get keyboardShortcutList() {
    return [...this.data.registeredKeyboardShortcuts];
  }

  /**
  Closes the keyboard help dialog.
  */
  protected close() {
    this.dialogRef.close();
  }
}
