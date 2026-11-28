import { KeyboardService } from './keyboard-service';

/**
Creates the keyboard service only when keyboard support is available.
*/
export function keyboardServiceFactory(): KeyboardService | null {
  if (isKeyboardSupported()) {
    console.log('Keyboard support detected');
    return new KeyboardService();
  }
  console.log('Keyboard support not detected');
  return null;
}

/**
Returns whether the browser exposes its Keyboard API.
*/
function isKeyboardSupported(): boolean {
  return 'keyboard' in navigator;
}
