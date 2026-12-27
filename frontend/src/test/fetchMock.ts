import { vi } from 'vitest';

export interface MockRequest {
  method: string;
  url: URL;
  path: string;
  search: URLSearchParams;
  body: any;
  headers: Record<string, string>;
}

export interface MockResult {
  status?: number;
  body?: unknown;
}

export type MockHandler = (
  request: MockRequest
) => MockResult | undefined | Promise<MockResult | undefined>;

export function installFetchMock(handler: MockHandler) {
  const calls: MockRequest[] = [];
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const rawUrl =
      typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const url = new URL(rawUrl, 'http://localhost');
    const method = (init?.method ?? 'GET').toUpperCase();
    const headers: Record<string, string> = {};
    const rawHeaders = init?.headers;
    if (rawHeaders instanceof Headers) {
      rawHeaders.forEach((value, key) => {
        headers[key.toLowerCase()] = value;
      });
    } else if (Array.isArray(rawHeaders)) {
      rawHeaders.forEach(([key, value]) => {
        headers[key.toLowerCase()] = value;
      });
    } else if (rawHeaders) {
      Object.entries(rawHeaders).forEach(([key, value]) => {
        headers[key.toLowerCase()] = String(value);
      });
    }
    let body: any;
    if (typeof init?.body === 'string') {
      try {
        body = JSON.parse(init.body);
      } catch {
        body = init.body;
      }
    }
    const request: MockRequest = {
      method,
      url,
      path: url.pathname,
      search: url.searchParams,
      body,
      headers,
    };
    calls.push(request);
    const result = await handler(request);
    if (!result) {
      throw new Error(`Requisição não mockada: ${method} ${url.pathname}${url.search}`);
    }
    const status = result.status ?? 200;
    if (status === 204) {
      return new Response(null, { status: 204 });
    }
    return new Response(JSON.stringify(result.body ?? null), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
  });
  vi.stubGlobal('fetch', fetchMock);
  return { calls, fetchMock };
}
