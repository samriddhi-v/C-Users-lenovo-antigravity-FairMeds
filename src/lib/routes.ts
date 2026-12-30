import type { WorkspaceSection } from '../types/fairmeds';
import type { ClinicSection } from '../types/clinic';

export type AppRoute =
  | { view: 'entry' }
  | { view: 'about' }
  | { view: 'pharmacy'; section: WorkspaceSection }
  | { view: 'patient' }
  | { view: 'clinic'; clinicId?: string; section?: ClinicSection };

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

const CLINIC_SECTION_SLUGS: ReadonlySet<string> = new Set<ClinicSection>([
  'dashboard',
  'inventory',
  'expiry',
  'requirements',
  'orders',
  'reports',
  'mitra',
  'profile',
  'staff',
  'settings',
  'help',
]);

export function parseRoute(pathname: string): AppRoute {
  const parts = pathname.split('/').filter(Boolean);
  const head = parts[0];

  if (!head) return { view: 'entry' };
  if (head === 'about') return { view: 'about' };
  if (head === 'patient') return { view: 'patient' };
  if (head === 'clinic') {
    const second = parts[1];
    const third = parts[2];
    if (!second) return { view: 'clinic', section: 'dashboard' };
    if (CLINIC_SECTION_SLUGS.has(second)) {
      return { view: 'clinic', section: second as ClinicSection };
    }
    const decodedClinicId = decodeURIComponent(second);
    const sec: ClinicSection =
      third && CLINIC_SECTION_SLUGS.has(third) ? (third as ClinicSection) : 'dashboard';
    return { view: 'clinic', clinicId: decodedClinicId, section: sec };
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
    const sec = route.section && route.section !== 'dashboard' ? route.section : '';
    if (route.clinicId) {
      const base = `/clinic/${encodeURIComponent(route.clinicId)}`;
      return sec ? `${base}/${sec}` : base;
    }
    return sec ? `/clinic/${sec}` : '/clinic';
  }
  const slug = SECTION_TO_SLUG[route.section];
  return slug ? `/pharmacy/${slug}` : '/pharmacy';
}

