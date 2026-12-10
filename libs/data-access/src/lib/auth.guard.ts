import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { StaffRole } from '@stores/domain';
import { AuthService } from './auth.service';
import { CatalogFacade } from './catalog.facade';

export const authGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);

  return auth.waitUntilReady().then(() => {
    if (auth.isAuthenticated()) {
      return true;
    }

    return router.createUrlTree(['/login'], {queryParams:{returnUrl:'/checkout'}});
  });
};

export const storefrontAuthGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);

  return auth.waitUntilReady().then(() => {
    if (auth.isAuthenticated()) {
      return true;
    }

    return router.createUrlTree(['/login'], {queryParams:{returnUrl:'/checkout'}});
  });
};

export const adminGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const facade = inject(CatalogFacade);

  return auth.waitUntilReady().then(async () => {
    if (!auth.isAuthenticated()) {
      return router.createUrlTree(['/login']);
    }

    if (auth.isStaff()) {
      await facade.ensureAdminReady(auth.profile()!.tenantId);
      return true;
    }

    return router.createUrlTree(['/onboarding']);
  });
};

export const roleGuard = (...roles: StaffRole[]): CanActivateFn => {
  return () => {
    const auth = inject(AuthService);
    const router = inject(Router);

    return auth.waitUntilReady().then(() => {
      if (!auth.isAuthenticated()) {
        return router.createUrlTree(['/login']);
      }

      if (auth.hasRole(...roles)) {
        return true;
      }

      return router.createUrlTree(['/dashboard']);
    });
  };
};

export const guestGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);

  return auth.waitUntilReady().then(() => {
    if (!auth.isAuthenticated()) {
      return true;
    }

    return router.createUrlTree(['/dashboard']);
  });
};
