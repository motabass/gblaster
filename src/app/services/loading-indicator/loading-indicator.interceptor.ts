import type { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { finalize } from 'rxjs/operators';
import { LoadingIndicatorService } from './loading-indicator.service';

export const loadingIndicatorInterceptor: HttpInterceptorFn = (req, next) => {
  const loadingIndicatorService = inject(LoadingIndicatorService);

  loadingIndicatorService.show();
  return next(req).pipe(finalize(() => loadingIndicatorService.hide()));
};
