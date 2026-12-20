export interface AppRoute {
  tab: string;
  chitId: string | null;
}

export const APP_TABS = [
  'dashboard',
  'chits',
  'ledger',
  'master-ledger',
  'cashbook',
  'reminders',
  'settings',
  'profile',
] as const;

export const DEFAULT_ROUTE: AppRoute = { tab: 'dashboard', chitId: null };
export const APP_NAV_STATE_KEY = 'chitflowRoute';
export const APP_NAV_DEPTH_KEY = 'chitflowNavDepth';

const VALID_TABS = new Set<string>(APP_TABS);

export function normalizeRoute(route: Partial<AppRoute> | null | undefined): AppRoute {
  const tab = route?.tab && VALID_TABS.has(route.tab) ? route.tab : DEFAULT_ROUTE.tab;
  const chitId = tab === 'chits' && route?.chitId ? String(route.chitId) : null;
  return { tab, chitId };
}

export function isSameRoute(a: AppRoute, b: AppRoute): boolean {
  return a.tab === b.tab && a.chitId === b.chitId;
}

export function routeToHash(route: AppRoute): string {
  const normalized = normalizeRoute(route);
  if (normalized.chitId) {
    return `#/chits/${encodeURIComponent(normalized.chitId)}`;
  }
  return `#/${normalized.tab}`;
}

export function parseRouteFromHash(hash: string): AppRoute | null {
  const raw = (hash || '').replace(/^#/, '');
  if (!raw.startsWith('/')) return null;

  const segments = raw.slice(1).split('/').filter(Boolean);
  if (segments.length === 0) return DEFAULT_ROUTE;

  let tab: string;
  try {
    tab = decodeURIComponent(segments[0]);
  } catch {
    return null;
  }
  if (!VALID_TABS.has(tab)) return null;

  if (tab === 'chits' && segments[1]) {
    try {
      return { tab, chitId: decodeURIComponent(segments[1]) };
    } catch {
      return { tab, chitId: null };
    }
  }
  return { tab, chitId: null };
}

export function isNestedRoute(route: AppRoute): boolean {
  return Boolean(route.chitId) || route.tab === 'profile' || route.tab === 'settings';
}

export function getParentRoute(route: AppRoute): AppRoute {
  const normalized = normalizeRoute(route);
  if (normalized.chitId) return { tab: 'chits', chitId: null };
  if (normalized.tab === 'profile' || normalized.tab === 'settings') return DEFAULT_ROUTE;
  return DEFAULT_ROUTE;
}

export interface RouteHistoryState extends Record<string, unknown> {
  [APP_NAV_STATE_KEY]?: AppRoute;
  [APP_NAV_DEPTH_KEY]?: number;
}

export function readRouteHistoryState(historyState: unknown): {
  route: AppRoute | null;
  depth: number;
} {
  if (!historyState || typeof historyState !== 'object') {
    return { route: null, depth: 0 };
  }
  const state = historyState as RouteHistoryState;
  const route = state[APP_NAV_STATE_KEY]
    ? normalizeRoute(state[APP_NAV_STATE_KEY] as Partial<AppRoute>)
    : null;
  const rawDepth = state[APP_NAV_DEPTH_KEY];
  const depth = typeof rawDepth === 'number' && Number.isFinite(rawDepth) && rawDepth >= 0
    ? Math.floor(rawDepth)
    : 0;
  return { route, depth };
}

export function createRouteHistoryState(
  previousState: unknown,
  route: AppRoute,
  depth: number
): RouteHistoryState {
  const base = previousState && typeof previousState === 'object'
    ? (previousState as Record<string, unknown>)
    : {};
  const safeDepth = Number.isFinite(depth) && depth >= 0 ? Math.floor(depth) : 0;
  return {
    ...base,
    [APP_NAV_STATE_KEY]: normalizeRoute(route),
    [APP_NAV_DEPTH_KEY]: safeDepth,
  };
}

export function resolveInitialRoute(params: {
  hash: string;
  historyState: unknown;
  savedTab?: string | null;
  savedChitId?: string | null;
}): AppRoute {
  const fromHash = parseRouteFromHash(params.hash);
  if (fromHash) return fromHash;

  const fromState = readRouteHistoryState(params.historyState).route;
  if (fromState) return fromState;

  return normalizeRoute({
    tab: params.savedTab || DEFAULT_ROUTE.tab,
    chitId: params.savedChitId || null,
  });
}

export function resolvePopStateRoute(historyState: unknown, hash: string): AppRoute {
  const fromState = readRouteHistoryState(historyState).route;
  const fromHash = parseRouteFromHash(hash);
  // Entries created by the app keep state.route and the hash in sync. A hash
  // edited directly by the user wins over any stale entry state.
  if (fromHash && (!fromState || !isSameRoute(fromState, fromHash))) return fromHash;
  if (fromState) return fromState;
  return fromHash || DEFAULT_ROUTE;
}

export type AppBackAction =
  | { type: 'history-back' }
  | { type: 'replace'; route: AppRoute }
  | null;

export function getAppBackAction(depth: number, route: AppRoute): AppBackAction {
  if (Number.isFinite(depth) && depth > 0) return { type: 'history-back' };
  if (!isNestedRoute(route)) return null;
  return { type: 'replace', route: getParentRoute(route) };
}

export interface NavigationUpdate {
  route: AppRoute;
  state: RouteHistoryState;
  depth: number;
  hash: string;
}

/**
 * Computes the history entry for an in-app navigation. Returns null for a
 * no-op (clicking the already active tab/route) so no duplicate history entry
 * is ever pushed. `replace` preserves the current depth; push increments it.
 */
export function createNavigationUpdate(
  currentRoute: AppRoute,
  nextRoute: Partial<AppRoute>,
  currentState: unknown,
  options?: { replace?: boolean }
): NavigationUpdate | null {
  const next = normalizeRoute(nextRoute);
  if (isSameRoute(currentRoute, next)) return null;

  const currentDepth = readRouteHistoryState(currentState).depth;
  const depth = options?.replace ? currentDepth : currentDepth + 1;
  return {
    route: next,
    state: createRouteHistoryState(currentState, next, depth),
    depth,
    hash: routeToHash(next),
  };
}
