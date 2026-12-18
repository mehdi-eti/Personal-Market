'use client';

export interface AppRouterLike {
  replace: (href: string) => void;
  refresh: () => void;
}

export function isAuthExpiredStatus(status: number): boolean {
  return status === 401 || status === 403;
}

export function redirectIfUnauthorized(
  res: Response,
  router: AppRouterLike
): boolean {
  if (isAuthExpiredStatus(res.status)) {
    router.replace('/login');
    router.refresh();
    return true;
  }
  return false;
}
