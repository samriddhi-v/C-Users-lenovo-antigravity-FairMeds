import type { WorkspaceSection } from '../types/fairmeds';

export type AppRoute =
  | { view: 'entry' }
  | { view: 'about' }
  | { view: 'pharmacy'; section: WorkspaceSection }
  | { view: 'patient' }
  | { view: 'clinic'; clinicId?: string };

const SECTION_TO_SLUG: Record<WorkspaceSection, string> = {
  home: '',
  my_stock: 'stock',
  stock_management: 'manage',
  find_medicines: 'find',
  suppliers_orders: 'suppliers',
  reports: 'reports',
};

const SLUG_TO_SECTION: Record<string, WorkspaceSection> = {
  stock: 'my_stock',
  manage: 'stock_management',
  find: 'find_medicines',
  suppliers: 'suppliers_orders',
  reports: 'reports',
};

export function parseRoute(pathname: string): AppRoute {
  const parts = pathname.split('/').filter(Boolean);
  const head = parts[0];

  if (!head) return { view: 'entry' };
  if (head === 'about') return { view: 'about' };
  if (head === 'patient') return { view: 'patient' };
  if (head === 'clinic') {
    const rawClinicId = parts[1];
    return rawClinicId ? { view: 'clinic', clinicId: decodeURIComponent(rawClinicId) } : { view: 'clinic' };
  }
  if (head === 'pharmacy') {
    const slug = parts[1] || '';
    return { view: 'pharmacy', section: SLUG_TO_SECTION[slug] || 'home' };
  }
  return { view: 'entry' };
}

export function hrefFor(route: AppRoute): string {
  if (route.view === 'entry') return '/';
  if (route.view === 'about') return '/about';
  if (route.view === 'patient') return '/patient';
  if (route.view === 'clinic') {
    return route.clinicId ? `/clinic/${encodeURIComponent(route.clinicId)}` : '/clinic';
  }
  const slug = SECTION_TO_SLUG[route.section];
  return slug ? `/pharmacy/${slug}` : '/pharmacy';
}
