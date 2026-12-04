import { buildCoreSeed } from './seed/core';

const STORAGE_KEY = 'mtgrms_demo_db_v2';
const CURRENT_SEED_VERSION = 6;

export type DemoDb = Record<string, any[]> & {
  _meta?: {
    version: number;
    seededAt: string;
  };
};

type SeedContributor = () => Record<string, any[]>;
const seedContributors: SeedContributor[] = [];

export function registerSeed(contributor: SeedContributor) {
  seedContributors.push(contributor);
}

export function buildSeed(): DemoDb {
  const db: DemoDb = {
    _meta: {
      version: CURRENT_SEED_VERSION,
      seededAt: new Date().toISOString(),
    } as any,
    ...buildCoreSeed(),
  };

  for (const contribute of seedContributors) {
    const chunk = contribute();
    for (const [key, value] of Object.entries(chunk)) {
      db[key] = Array.isArray(value) ? value : [];
    }
  }

  return db;
}

let memoryDb: DemoDb | null = null;

export function getDb(): DemoDb {
  if (memoryDb) return memoryDb;

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DemoDb;
      if (parsed && typeof parsed === 'object' && parsed._meta?.version === CURRENT_SEED_VERSION) {
        // Ensure any newly added seed collections exist
        const fresh = buildSeed();
        for (const [key, val] of Object.entries(fresh)) {
          if (!(key in parsed)) {
            (parsed as any)[key] = val;
          }
        }
        memoryDb = parsed;
        return memoryDb;
      }
    }
  } catch {
    // fallback to fresh seed
  }

  memoryDb = buildSeed();
  saveDb();
  return memoryDb;
}

export function saveDb(): void {
  if (!memoryDb) return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(memoryDb));
  } catch (err) {
    console.warn('[DEMO] Could not persist demo DB to localStorage:', err);
  }
}

export function resetDb(): void {
  memoryDb = null;
  try {
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem('mtgrms_demo_session');
    localStorage.removeItem('auth_user');
    localStorage.removeItem('tenant_id');
    localStorage.removeItem('mtgrms_active_branch');
  } catch {
    // ignore storage errors
  }
  window.location.reload();
}

export function list<T = any>(collection: string): T[] {
  const db = getDb();
  if (!Array.isArray(db[collection])) {
    db[collection] = [];
  }
  return db[collection] as T[];
}

export function setCollection<T = any>(collection: string, items: T[]): T[] {
  const db = getDb();
  db[collection] = items;
  saveDb();
  return items;
}

export function find<T extends Record<string, any> = any>(
  collection: string,
  id: string,
  idField = 'id'
): T | undefined {
  return list<T>(collection).find((item) => String(item[idField]) === String(id));
}

export function insert<T extends Record<string, any> = any>(
  collection: string,
  item: T,
  idField = 'id'
): T {
  const items = list<T>(collection);
  const now = new Date().toISOString();
  const created = {
    ...item,
    [idField]: item[idField] || (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `demo-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`),
    createdAt: item.createdAt || now,
    updatedAt: item.updatedAt || now,
  };
  items.unshift(created);
  saveDb();
  return created;
}

export function update<T extends Record<string, any> = any>(
  collection: string,
  id: string,
  patch: Partial<T>,
  idField = 'id'
): T | undefined {
  const items = list<T>(collection);
  const idx = items.findIndex((item) => String(item[idField]) === String(id));
  if (idx === -1) return undefined;
  const updated = {
    ...items[idx],
    ...patch,
    updatedAt: new Date().toISOString(),
  };
  items[idx] = updated;
  saveDb();
  return updated;
}

export function remove(collection: string, id: string, idField = 'id'): boolean {
  const items = list<any>(collection);
  const idx = items.findIndex((item) => String(item[idField]) === String(id));
  if (idx === -1) return false;
  items.splice(idx, 1);
  saveDb();
  return true;
}

export function paginate<T>(arr: T[], page = 1, pageSize = 20) {
  const safePage = Math.max(1, Number(page) || 1);
  const safeSize = Math.max(1, Number(pageSize) || 20);
  const totalItems = arr.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / safeSize));
  const start = (safePage - 1) * safeSize;
  const items = arr.slice(start, start + safeSize);
  return {
    items,
    page: safePage,
    pageSize: safeSize,
    totalItems,
    totalCount: totalItems,
    totalPages,
  };
}

export function ok<T>(data: T, message = 'Thành công') {
  return {
    success: true,
    message,
    data,
  };
}

export function fail(status: number, message: string, errorCode = 'BAD_REQUEST', extra?: Record<string, any>) {
  return {
    status,
    data: {
      success: false,
      statusCode: status,
      status,
      errorCode,
      code: errorCode,
      message,
      detail: message,
      ...extra,
    },
  };
}
