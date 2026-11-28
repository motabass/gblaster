import { BreakpointObserver, Breakpoints } from '@angular/cdk/layout';
import { Component, inject, viewChild } from '@angular/core';
import { MatSidenav, MatSidenavContainer, MatSidenavContent } from '@angular/material/sidenav';
import { Router, RouterOutlet } from '@angular/router';
import { Observable } from 'rxjs';
import { map, shareReplay } from 'rxjs/operators';
import { LoaderService } from '../services/loader/loader.service';
import { TitleService } from '../services/title.service';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { MatIconButton } from '@angular/material/button';
import { MatListItem, MatListItemIcon, MatNavList } from '@angular/material/list';
import { MatIcon } from '@angular/material/icon';
import { MatToolbar } from '@angular/material/toolbar';
import { toSignal } from '@angular/core/rxjs-interop';
import { PlayerService } from '../player/player.service';
import type { FileData } from '../services/file-loader-service/file-loader.helpers';
import { ALLOWED_MIMETYPES } from '../services/file-loader-service/file-loader.helpers';
import { PlayerToolbarComponent } from '../player/player-toolbar/player-toolbar.component';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MetadataService } from '../services/metadata-service/metadata.service';
import { ProgressService } from '../services/metadata-service/progress.service';
import { FileDropOverlayComponent } from '../shared-components/file-drop-overlay/file-drop-overlay.component';

/**
Provides the application shell, navigation, loading state, and file-drop handling.
*/
@Component({
  selector: 'mtb-shell',
  imports: [
    MatSidenavContainer,
    MatSidenav,
    MatSidenavContent,
    MatToolbar,
    MatIcon,
    MatNavList,
    MatListItem,
    MatIconButton,
    MatProgressSpinner,
    RouterOutlet,
    FileDropOverlayComponent,
    PlayerToolbarComponent,
    MatProgressBar,
    MatListItemIcon
  ],
  templateUrl: './shell.component.html',
  styleUrl: './shell.component.scss'
})
export class ShellComponent {
  readonly #breakpointObserver = inject(BreakpointObserver);
  readonly #router = inject(Router);
  protected readonly titleService = inject(TitleService);
  protected readonly loaderService = inject(LoaderService);
  protected readonly playerService = inject(PlayerService);
  protected readonly metadataService = inject(MetadataService);
  protected readonly progressService = inject(ProgressService);

  protected readonly ALLOWED_TYPES = ALLOWED_MIMETYPES;

  readonly #isHandset$: Observable<boolean> = this.#breakpointObserver
    .observe([Breakpoints.XSmall, Breakpoints.Small, Breakpoints.Medium, Breakpoints.Large, Breakpoints.XLarge])
    .pipe(
      map((result) => result.matches),
      shareReplay()
    );

  protected readonly isHandset = toSignal(this.#isHandset$, {
    initialValue: false
  });

  private readonly sidenav = viewChild.required<MatSidenav>('drawer');

  /**
  Closes the navigation drawer and navigates to the requested route.
  @param route Route path to navigate to.
  @param skipLocationChange Whether to navigate without updating browser history.
  */
  protected navigateTo(route: string, skipLocationChange = false) {
    void this.sidenav().close();
    void this.#router.navigate([route], {
      skipLocationChange: skipLocationChange
    });
  }

  /**
  Processes dropped files and adds their tracks to the playlist.
  @param files Audio files dropped onto the application.
  */
  protected async onFilesDropped(files: File[]) {
    const fileData = files.map((file) => ({ file }));
    // Just process files and add to library, don't add to playlist
    for await (const track of this.metadataService.addFilesToLibrary(fileData)) {
      this.playerService.addTrackToPlaylist(track);
    }
  }

  /**
  Processes dropped file handles and adds their metadata to the library.
  @param files File handles dropped onto the application.
  */
  protected async onFileHandlesDropped(files: FileSystemFileHandle[]) {
    const fileData: FileData[] = [];
    for (const fileHandle of files) {
      const file = await fileHandle.getFile();
      fileData.push({ file, fileHandle });
    }

    // Just process files and add to library, don't add to playlist
    // eslint-disable-next-line @typescript-eslint/no-unused-vars, sonarjs/no-unused-vars, sonarjs/no-dead-store
    for await (const track of this.metadataService.addFilesToLibrary(fileData)) {
      // Track is saved to library in addFilesToLibrary
    }
  }
}
