import { describe, expect, it } from 'vitest';
import {
  APP_TABS,
  DEFAULT_ROUTE,
  createNavigationUpdate,
  createRouteHistoryState,
  getAppBackAction,
  getParentRoute,
  isNestedRoute,
  isSameRoute,
  normalizeRoute,
  parseRouteFromHash,
  readRouteHistoryState,
  resolveInitialRoute,
  resolvePopStateRoute,
  routeToHash,
} from './navigation';

describe('Navigation', () => {
  it('round-trips every tab route and nested chit routes through the hash', () => {
    for (const tab of APP_TABS) {
      const route = normalizeRoute({ tab, chitId: null });
      expect(parseRouteFromHash(routeToHash(route))).toEqual(route);
    }
    const nested = normalizeRoute({ tab: 'chits', chitId: 'chit/123 x' });
    expect(routeToHash(nested)).toBe('#/chits/chit%2F123%20x');
    expect(parseRouteFromHash(routeToHash(nested))).toEqual(nested);
  });

  it('does not treat auth callback hashes as app routes', () => {
    expect(parseRouteFromHash('#access_token=abc&type=recovery')).toBeNull();
    expect(parseRouteFromHash('#error_code=otp_expired')).toBeNull();
    expect(parseRouteFromHash('')).toBeNull();
  });

  it('normalizes invalid routes and only keeps chit IDs on the chits tab', () => {
    expect(normalizeRoute({ tab: 'unknown', chitId: 'x' })).toEqual(DEFAULT_ROUTE);
    expect(normalizeRoute({ tab: 'ledger', chitId: 'chit-1' })).toEqual({
      tab: 'ledger',
      chitId: null,
    });
    expect(normalizeRoute({ tab: 'chits', chitId: 'chit-1' })).toEqual({
      tab: 'chits',
      chitId: 'chit-1',
    });
  });

  it('identifies nested pages and their parent routes', () => {
    expect(isNestedRoute({ tab: 'dashboard', chitId: null })).toBe(false);
    expect(isNestedRoute({ tab: 'chits', chitId: null })).toBe(false);
    expect(isNestedRoute({ tab: 'chits', chitId: 'chit-1' })).toBe(true);
    expect(isNestedRoute({ tab: 'profile', chitId: null })).toBe(true);
    expect(isNestedRoute({ tab: 'settings', chitId: null })).toBe(true);
    expect(getParentRoute({ tab: 'chits', chitId: 'chit-1' })).toEqual({
      tab: 'chits',
      chitId: null,
    });
    expect(getParentRoute({ tab: 'profile', chitId: null })).toEqual(DEFAULT_ROUTE);
  });

  it('adds one history entry per real navigation and none for active tabs', () => {
    const dashboard = { tab: 'dashboard', chitId: null };
    expect(createNavigationUpdate(dashboard, dashboard, {})).toBeNull();
    expect(createNavigationUpdate(dashboard, { tab: 'chits', chitId: null }, {})).not.toBeNull();

    const first = createNavigationUpdate(dashboard, { tab: 'chits', chitId: null }, {})!;
    expect(first.depth).toBe(1);
    expect(first.hash).toBe('#/chits');

    const second = createNavigationUpdate(
      first.route,
      { tab: 'chits', chitId: 'chit-1' },
      first.state
    )!;
    expect(second.depth).toBe(2);
    expect(second.hash).toBe('#/chits/chit-1');

    // Selecting the already active nested chit must not push another entry.
    expect(
      createNavigationUpdate(second.route, { tab: 'chits', chitId: 'chit-1' }, second.state)
    ).toBeNull();

    const replaced = createNavigationUpdate(
      second.route,
      { tab: 'chits', chitId: null },
      second.state,
      { replace: true }
    )!;
    expect(replaced.depth).toBe(2);
    expect(readRouteHistoryState(replaced.state).route).toEqual({
      tab: 'chits',
      chitId: null,
    });
  });

  it('shares back/forward behavior with browser history traversal', () => {
    const stack = [
      createRouteHistoryState({}, DEFAULT_ROUTE, 0),
      createRouteHistoryState({}, { tab: 'chits', chitId: null }, 1),
      createRouteHistoryState({}, { tab: 'chits', chitId: 'chit-1' }, 2),
    ];
    let index = stack.length - 1;

    // Browser/app back pops to the chits tab, then dashboard.
    index -= 1;
    expect(resolvePopStateRoute(stack[index], '#/chits')).toEqual({
      tab: 'chits',
      chitId: null,
    });
    expect(readRouteHistoryState(stack[index]).depth).toBe(1);

    // Forward preserves the nested chit entry.
    index += 1;
    expect(resolvePopStateRoute(stack[index], '#/chits/chit-1')).toEqual({
      tab: 'chits',
      chitId: 'chit-1',
    });

    index -= 1;
    index -= 1;
    expect(resolvePopStateRoute(stack[index], '#/dashboard')).toEqual(DEFAULT_ROUTE);
  });

  it('uses real history back when depth > 0 and parent replacement for rootless deep links', () => {
    expect(getAppBackAction(0, { tab: 'dashboard', chitId: null })).toBeNull();
    expect(getAppBackAction(3, { tab: 'chits', chitId: 'chit-1' })).toEqual({
      type: 'history-back',
    });
    // A fresh deep link has depth 0 and goes to its logical parent instead of leaving the app.
    expect(getAppBackAction(0, { tab: 'chits', chitId: 'chit-1' })).toEqual({
      type: 'replace',
      route: { tab: 'chits', chitId: null },
    });
    expect(getAppBackAction(0, { tab: 'profile', chitId: null })).toEqual({
      type: 'replace',
      route: DEFAULT_ROUTE,
    });
  });

  it('restores deep links and refresh state without discarding nested selection', () => {
    const deepLink = resolveInitialRoute({
      hash: routeToHash({ tab: 'chits', chitId: 'abc' }),
      historyState: createRouteHistoryState({}, { tab: 'ledger', chitId: null }, 4),
    });
    expect(deepLink).toEqual({ tab: 'chits', chitId: 'abc' });

    const restoredFromHistory = resolveInitialRoute({
      hash: '',
      historyState: createRouteHistoryState(
        {},
        { tab: 'chits', chitId: 'abc' },
        3
      ),
    });
    expect(restoredFromHistory).toEqual({ tab: 'chits', chitId: 'abc' });

    const restoredFromSession = resolveInitialRoute({
      hash: '',
      historyState: null,
      savedTab: 'ledger',
      savedChitId: 'ignored',
    });
    expect(restoredFromSession).toEqual({ tab: 'ledger', chitId: null });

    const authCallbackFallback = resolveInitialRoute({
      hash: '#access_token=token',
      historyState: null,
      savedTab: 'reminders',
    });
    expect(authCallbackFallback).toEqual({ tab: 'reminders', chitId: null });
  });

  it('prefers a directly edited hash over stale entry state', () => {
    const stale = createRouteHistoryState({}, DEFAULT_ROUTE, 1);
    expect(resolvePopStateRoute(stale, '#/master-ledger')).toEqual({
      tab: 'master-ledger',
      chitId: null,
    });
    expect(isSameRoute(DEFAULT_ROUTE, { tab: 'dashboard', chitId: null })).toBe(true);
  });
});
