import type { VercelRequest, VercelResponse } from "@vercel/node";

export class HttpError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function httpError(status: number, message: string): HttpError {
  return new HttpError(status, message);
}

export function sendJson(res: VercelResponse, status: number, body: unknown): void {
  res.status(status).json(body);
}

export function handler(fn: (req: VercelRequest, res: VercelResponse) => Promise<void>) {
  return async (req: VercelRequest, res: VercelResponse) => {
    try {
      await fn(req, res);
    } catch (error) {
      const status = error instanceof HttpError ? error.status : 500;
      const message = error instanceof Error ? error.message : "Ошибка сервера";
      if (status >= 500) console.error(message);
      sendJson(res, status, { error: status >= 500 ? "Ошибка сервера. Попробуйте ещё раз." : message });
    }
  };
}

export function assertMethod(req: VercelRequest, methods: string[]): void {
  if (!req.method || !methods.includes(req.method)) {
    throw httpError(405, "Метод не поддерживается");
  }
}

export function readBody<T extends Record<string, unknown>>(req: VercelRequest): T {
  const body = req.body;
  if (!body) return {} as T;
  if (typeof body === "string") {
    try {
      return JSON.parse(body) as T;
    } catch {
      throw httpError(400, "Некорректный запрос");
    }
  }
  return body as T;
}

export function bearer(req: VercelRequest): string {
  const header = req.headers.authorization;
  const value = Array.isArray(header) ? header[0] : header;
  if (!value?.startsWith("Bearer ")) throw httpError(401, "Нужно войти");
  return value.slice("Bearer ".length).trim();
}

export function queryParam(req: VercelRequest, name: string): string {
  const raw = req.query[name];
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (!value) throw httpError(400, "Не хватает параметра");
  return value;
}
