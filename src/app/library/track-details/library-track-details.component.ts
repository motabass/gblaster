import { Component, computed, inject, input } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { BitratePipe } from '../../player/cover-display/bitrate.pipe';
import { TimePipe } from '../../shared-components/time/time.pipe';
import type { IndexedDbTrackMetadata } from '../../services/metadata-service/metadata.service';
import { FileMetadataDialogComponent } from './file-metadata-dialog.component';

/**
Displays metadata details for a selected library track.
*/
@Component({
  selector: 'library-track-details',
  imports: [TimePipe, BitratePipe, MatButton],
  templateUrl: './library-track-details.component.html',
  styleUrl: './library-track-details.component.scss'
})
export class LibraryTrackDetailsComponent {
  readonly #dialog = inject(MatDialog);
  readonly trackMetadata = input<IndexedDbTrackMetadata | null>(null);

  protected readonly coverUrl = computed(() => this.trackMetadata()?.coverUrl?.originalUrl);

  protected openFileMetadata(): void {
    const track = this.trackMetadata();
    if (!track) return;

    const file = track.fileHandle ? this.#readFile(track.fileHandle) : undefined;
    this.#dialog.open(FileMetadataDialogComponent, {
      data: { fileName: track.fileName, file },
      width: '800px',
      maxWidth: '95vw'
    });
  }

  async #readFile(handle: FileSystemFileHandle): Promise<File> {
    if (typeof handle.requestPermission === 'function') {
      const permission = await handle.requestPermission({ mode: 'read' });
      if (permission !== 'granted') throw new Error('Permission to read this file was not granted.');
    }
    return handle.getFile();
  }
}
