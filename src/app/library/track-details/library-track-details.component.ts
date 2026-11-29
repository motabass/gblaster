import { Component, computed, inject, input, output } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { BitratePipe } from '../../player/cover-display/bitrate.pipe';
import { TimePipe } from '../../shared-components/time/time.pipe';
import type { IndexedDbTrackMetadata } from '../../services/metadata-service/metadata.service';
import {
  FileMetadataDialogComponent,
  type FileMetadataDialogData
} from '../file-metadata/file-metadata-dialog.component';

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
  readonly trackMetadataUpdated = output<IndexedDbTrackMetadata>();

  protected readonly coverUrl = computed(() => this.trackMetadata()?.coverUrl?.originalUrl);

  protected openFileMetadata(): void {
    const track = this.trackMetadata();
    if (!track) return;

    const file = track.fileHandle ? this.#readFile(track.fileHandle) : undefined;
    const dialogRef = this.#dialog.open<FileMetadataDialogComponent, FileMetadataDialogData, IndexedDbTrackMetadata>(
      FileMetadataDialogComponent,
      {
        data: { track, file },
        width: '800px',
        maxWidth: '95vw'
      }
    );
    dialogRef.afterClosed().subscribe((updatedTrack) => {
      if (updatedTrack) this.trackMetadataUpdated.emit(updatedTrack);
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
