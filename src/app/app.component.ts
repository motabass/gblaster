import type { OnInit } from '@angular/core';
import { Component, inject, viewChild } from '@angular/core';
import { BreakpointObserver, Breakpoints } from '@angular/cdk/layout';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatIconButton } from '@angular/material/button';
import { MatIcon, MatIconRegistry } from '@angular/material/icon';
import { MatListItem, MatListItemIcon, MatNavList } from '@angular/material/list';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { MatSidenav, MatSidenavContainer, MatSidenavContent } from '@angular/material/sidenav';
import { MatToolbar } from '@angular/material/toolbar';
import { DomSanitizer } from '@angular/platform-browser';
import { Router, RouterOutlet } from '@angular/router';
import { Observable } from 'rxjs';
import { map, shareReplay } from 'rxjs/operators';
import { PlayerToolbarComponent } from './player/player-toolbar/player-toolbar.component';
import { PlayerService } from './player/player.service';
import type { FileData } from './services/file-loader/file-loader.helpers';
import { ALLOWED_MIMETYPES } from './services/file-loader/file-loader.helpers';
import { FileDropOverlayComponent } from './shared-components/file-drop-overlay/file-drop-overlay.component';
import { LoadingIndicatorService } from './services/loading-indicator/loading-indicator.service';
import { MetadataService } from './services/metadata-service/metadata.service';
import { ProgressService } from './services/progress.service';
import { ThemeService } from './services/theme/theme.service';
import { UpdateService } from './services/update.service';
import { TitleService } from './services/title.service';
import { ICON_NAMES } from './icons';

/**
Initializes application-wide theme, icons, and service-worker updates.
*/
@Component({
  selector: 'mtb-root',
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
  templateUrl: './app.component.html',
  styleUrl: './app.component.scss'
})
export class AppComponent implements OnInit {
  readonly #breakpointObserver = inject(BreakpointObserver);
  readonly #router = inject(Router);
  readonly #updateService = inject(UpdateService);
  readonly #iconRegistry = inject(MatIconRegistry);
  readonly #sanitizer = inject(DomSanitizer);
  readonly #themeService = inject(ThemeService);
  protected readonly titleService = inject(TitleService);
  protected readonly loadingIndicatorService = inject(LoadingIndicatorService);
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
  Initializes the theme and registers application-wide SVG icons.
  */
  constructor() {
    this.#themeService.initializeTheme();

    this.registerIcons();
  }

  /**
  Checks for a service-worker update when application initialization completes.
  */
  ngOnInit(): void {
    void this.#updateService.init();
  }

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

  private registerIcons(): void {
    for (const name of ICON_NAMES) {
      // The URL is constructed exclusively from the static list above.
      // eslint-disable-next-line sonarjs/no-angular-bypass-sanitization
      this.#iconRegistry.addSvgIcon(name, this.#sanitizer.bypassSecurityTrustResourceUrl(`assets/icons/${name}.svg`));
    }
  }
}
