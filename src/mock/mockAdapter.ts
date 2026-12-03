import {
  AxiosError,
  AxiosHeaders,
  type AxiosAdapter,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from 'axios';
import { isExplicitHttpResult, matchRoute, normalizePath } from './router';

function parseQuery(url: string, params?: any): { query: URLSearchParams; queryObject: Record<string, any> } {
  const query = new URLSearchParams();
  const queryObject: Record<string, any> = {};

  const qIndex = url.indexOf('?');
  if (qIndex >= 0) {
    const search = new URLSearchParams(url.slice(qIndex + 1));
    search.forEach((value, key) => {
      query.append(key, value);
      if (key in queryObject) {
        const prev = queryObject[key];
        queryObject[key] = Array.isArray(prev) ? [...prev, value] : [prev, value];
      } else {
        queryObject[key] = value;
      }
    });
  }

  if (params && typeof params === 'object') {
    for (const [key, val] of Object.entries(params)) {
      if (val === undefined || val === null) continue;
      if (Array.isArray(val)) {
        queryObject[key] = val;
        val.forEach((item) => query.append(key, String(item)));
      } else {
        queryObject[key] = val;
        query.set(key, String(val));
      }
    }
  }

  return { query, queryObject };
}

function parseBody(data: any): any {
  if (data === undefined || data === null || data === '') return undefined;
  if (typeof FormData !== 'undefined' && data instanceof FormData) return data;
  if (typeof Blob !== 'undefined' && data instanceof Blob) return data;
  if (typeof data === 'string') {
    try {
      return JSON.parse(data);
    } catch {
      return data;
    }
  }
  return data;
}

function buildFullPath(config: InternalAxiosRequestConfig): string {
  const base = config.baseURL || '';
  const url = config.url || '';
  if (/^https?:\/\//i.test(url)) return url;
  if (!base || url.startsWith(base)) return url;
  const cleanBase = base.endsWith('/') ? base.slice(0, -1) : base;
  const cleanUrl = url.startsWith('/') ? url : `/${url}`;
  return `${cleanBase}${cleanUrl}`;
}

export const mockAdapter: AxiosAdapter = async (config) => {
  const delayMs = 80 + Math.floor(Math.random() * 120);
  await new Promise((resolve) => setTimeout(resolve, delayMs));

  const method = (config.method || 'GET').toUpperCase();
  const fullUrl = buildFullPath(config);
  const path = normalizePath(fullUrl);
  const { query, queryObject } = parseQuery(fullUrl, config.params);
  const body = parseBody(config.data);
  const headers = (config.headers || {}) as Record<string, any>;

  const matched = matchRoute(method, path);

  let status = 200;
  let data: any;
  let respHeaders: Record<string, string> = { 'content-type': 'application/json' };

  if (matched) {
    try {
      const result = await matched.handler({
        method,
        path,
        params: matched.params,
        query,
        queryObject,
        body,
        headers,
      });

      if (isExplicitHttpResult(result)) {
        status = result.status;
        data = result.data;
        if (result.headers) {
          respHeaders = { ...respHeaders, ...result.headers };
        }
      } else {
        data = result;
      }
    } catch (err: any) {
      status = 500;
      data = {
        success: false,
        statusCode: 500,
        message: err?.message || 'Lỗi giả lập nội bộ (demo)',
      };
    }
  } else {
    console.warn(`[DEMO] unmocked ${method} ${path}`, { queryObject, body });
    if (method === 'GET') {
      data = { success: true, data: [] };
    } else {
      data = {
        success: true,
        message: 'Thao tác thành công (demo)',
        data: body ?? {},
      };
    }
  }

  const response: AxiosResponse = {
    data,
    status,
    statusText: status >= 400 ? 'Error' : 'OK',
    headers: new AxiosHeaders(respHeaders),
    config,
    request: {},
  };

  const validateStatus = config.validateStatus ?? ((s: number) => s >= 200 && s < 300);
  if (!validateStatus(status)) {
    const errMsg =
      (typeof data === 'object' && data && (data.message || data.detail || data.title)) ||
      `Request failed with status code ${status}`;
    throw new AxiosError(errMsg, String(status), config, {}, response);
  }

  return response;
};
