export interface MockRequestContext {
  method: string;
  path: string;
  params: Record<string, string>;
  query: URLSearchParams;
  queryObject: Record<string, any>;
  body: any;
  headers: Record<string, any>;
}

export interface MockHandlerResult {
  status: number;
  data: any;
  headers?: Record<string, string>;
}

export type MockHandler = (
  ctx: MockRequestContext
) => any | MockHandlerResult | Promise<any | MockHandlerResult>;

interface RouteEntry {
  method: string;
  pattern: string;
  regex: RegExp;
  paramNames: string[];
  handler: MockHandler;
}

const routes: RouteEntry[] = [];

function compilePattern(pattern: string): { regex: RegExp; paramNames: string[] } {
  const normalized = normalizePath(pattern);
  const paramNames: string[] = [];
  const segments = normalized.split('/').filter(Boolean);
  if (segments.length === 0) {
    return { regex: /^\/$/, paramNames };
  }
  const regexParts = segments.map((seg) => {
    if (seg === '*') {
      paramNames.push('wildcard');
      return '(.*)';
    }
    if (seg.startsWith(':')) {
      paramNames.push(seg.slice(1));
      return '([^/]+)';
    }
    return seg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  });
  return {
    regex: new RegExp(`^/${regexParts.join('/')}$`, 'i'),
    paramNames,
  };
}

export function normalizePath(rawPath: string): string {
  let clean = (rawPath || '/').split('?')[0].trim();
  // Strip protocol + host if full URL
  if (/^https?:\/\//i.test(clean)) {
    try {
      clean = new URL(clean).pathname;
    } catch {
      // keep as-is
    }
  }
  // Strip leading /api
  if (clean === '/api') clean = '/';
  else if (clean.startsWith('/api/')) clean = clean.slice(4);
  if (!clean.startsWith('/')) clean = '/' + clean;
  if (clean.length > 1 && clean.endsWith('/')) clean = clean.slice(0, -1);
  return clean;
}

export function register(method: string, pattern: string, handler: MockHandler): void {
  const { regex, paramNames } = compilePattern(pattern);
  routes.push({
    method: method.toUpperCase(),
    pattern,
    regex,
    paramNames,
    handler,
  });
}

export function matchRoute(
  method: string,
  path: string
): { handler: MockHandler; params: Record<string, string> } | null {
  const upperMethod = method.toUpperCase();
  const normalized = normalizePath(path);

  let best: { handler: MockHandler; params: Record<string, string>; paramCount: number } | null = null;

  for (const route of routes) {
    if (route.method !== upperMethod && route.method !== 'ALL') continue;
    const match = route.regex.exec(normalized);
    if (match) {
      const paramCount = route.paramNames.length;
      if (!best || paramCount < best.paramCount) {
        const params: Record<string, string> = {};
        route.paramNames.forEach((name, idx) => {
          params[name] = decodeURIComponent(match[idx + 1] || '');
        });
        best = { handler: route.handler, params, paramCount };
      }
    }
  }
  return best ? { handler: best.handler, params: best.params } : null;
}

export function isExplicitHttpResult(val: any): val is MockHandlerResult {
  return (
    val !== null &&
    typeof val === 'object' &&
    typeof val.status === 'number' &&
    'data' in val &&
    Object.keys(val).every((k) => k === 'status' || k === 'data' || k === 'headers')
  );
}
