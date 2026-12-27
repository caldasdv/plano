const TOKEN_KEY = 'plano.google.id_token';

export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');

export function getAuthToken(): string | null {
  try {
    return sessionStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setAuthToken(token: string): void {
  try {
    sessionStorage.setItem(TOKEN_KEY, token);
  } catch {
    // sessionStorage indisponível (modo privado restrito): mantém apenas em memória pelo fluxo atual.
  }
}

export function clearAuthToken(): void {
  try {
    sessionStorage.removeItem(TOKEN_KEY);
  } catch {
    // nada a limpar
  }
}

export const AUTH_TOKEN_STORAGE_KEY = TOKEN_KEY;

let unauthorizedHandler: (() => void) | null = null;

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

export function notifyUnauthorized(): void {
  unauthorizedHandler?.();
}

export class ApiError extends Error {
  readonly status: number;
  readonly detail: unknown;

  constructor(status: number, message: string, detail?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.detail = detail;
  }
}

const PYDANTIC_MESSAGE_TRANSLATIONS: Array<[RegExp, string]> = [
  [/^Field required$/i, 'é obrigatório'],
  [/^Input should be a valid number$/i, 'deve ser um número válido'],
  [/^Input should be a valid integer$/i, 'deve ser um número inteiro'],
  [/^Input should be a valid string$/i, 'deve ser um texto válido'],
  [/^Input should be a valid date$/i, 'deve ser uma data válida'],
  [/^Input should be a valid time$/i, 'deve ser um horário válido'],
  [/^Input should be greater than or equal to (\d+)$/i, 'deve ser maior ou igual a $1'],
  [/^Input should be greater than (\d+)$/i, 'deve ser maior que $1'],
  [/^Input should be less than or equal to (\d+)$/i, 'deve ser menor ou igual a $1'],
  [/^String should have at least 1 character$/i, 'deve ter ao menos 1 caractere'],
];

function translatePydanticMessage(message: string): string {
  for (const [pattern, replacement] of PYDANTIC_MESSAGE_TRANSLATIONS) {
    if (pattern.test(message)) {
      return message.replace(pattern, replacement);
    }
  }
  return message;
}

const STATUS_FALLBACK: Record<number, string> = {
  0: 'Não foi possível conectar ao servidor. Verifique sua conexão e tente novamente.',
  400: 'Não foi possível concluir a ação. Revise os dados informados.',
  401: 'Sua sessão expirou. Entre novamente com sua conta Google.',
  403: 'Você não tem permissão para realizar esta ação.',
  404: 'O item não foi encontrado ou não está mais disponível.',
  409: 'Já existe um registro com esses dados.',
  422: 'Alguns campos estão inválidos. Revise o formulário.',
  500: 'O servidor encontrou um erro inesperado. Tente novamente em instantes.',
  503: 'Serviço temporariamente indisponível. Tente novamente em instantes.',
};

function formatPydanticItem(item: unknown): string {
  if (typeof item === 'string') return item;
  if (!item || typeof item !== 'object') return '';
  const record = item as Record<string, unknown>;
  const rawLoc = Array.isArray(record.loc) ? record.loc : [];
  const loc = rawLoc
    .filter((part) => part !== 'body' && part !== 'query' && part !== 'path')
    .map((part) => String(part))
    .join('.');
  const rawMessage = typeof record.msg === 'string' ? record.msg : '';
  const message = translatePydanticMessage(rawMessage || 'valor inválido');
  if (!loc) return message;
  return `${loc}: ${message}`;
}

/**
 * Converte `detail` da API (string, lista de erros Pydantic ou objeto) em
 * uma mensagem amigável em português.
 */
export function formatApiErrorDetail(detail: unknown, status: number): string {
  if (typeof detail === 'string' && detail.trim()) {
    return detail.trim();
  }
  if (Array.isArray(detail)) {
    const parts = detail.map(formatPydanticItem).filter(Boolean);
    if (parts.length > 0) {
      return `Dados inválidos — ${parts.join('; ')}.`;
    }
  }
  if (detail && typeof detail === 'object') {
    const record = detail as Record<string, unknown>;
    if (typeof record.message === 'string' && record.message.trim()) {
      return record.message.trim();
    }
    if (typeof record.detail === 'string' && record.detail.trim()) {
      return record.detail.trim();
    }
  }
  return STATUS_FALLBACK[status] ?? 'Não foi possível concluir a solicitação. Tente novamente.';
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return 'Não foi possível concluir a solicitação. Tente novamente.';
}

export interface ApiRequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  auth?: boolean;
  signal?: AbortSignal;
}

export async function apiRequest<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const { method = 'GET', body, auth = true, signal } = options;
  const headers: Record<string, string> = { Accept: 'application/json' };

  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (auth) {
    const token = getAuthToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw error;
    }
    throw new ApiError(
      0,
      'Não foi possível conectar ao servidor. Verifique sua conexão e tente novamente.'
    );
  }

  if (response.status === 401 && auth) {
    clearAuthToken();
    notifyUnauthorized();
  }

  if (!response.ok) {
    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      payload = undefined;
    }
    const detail =
      payload && typeof payload === 'object' && 'detail' in payload
        ? (payload as { detail: unknown }).detail
        : undefined;
    throw new ApiError(response.status, formatApiErrorDetail(detail, response.status), detail);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  try {
    return (await response.json()) as T;
  } catch {
    return undefined as T;
  }
}
