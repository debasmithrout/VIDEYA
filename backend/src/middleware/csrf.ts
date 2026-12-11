import type { FastifyRequest, preHandlerHookHandler } from 'fastify';
import type { AppEnv } from '../config/env.js';
import { ADMIN_SESSION_COOKIE, CUSTOMER_SESSION_COOKIE } from '../modules/auth/cookies.js';
import { ForbiddenError } from '../utils/errors.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function extractOriginHeader(request: FastifyRequest): string | null {
  const originHeader = request.headers.origin;
  if (typeof originHeader === 'string' && originHeader.trim().length > 0) {
    try {
      return new URL(originHeader.trim()).origin;
    } catch {
      return '__INVALID_ORIGIN__';
    }
  }

  const refererHeader = request.headers.referer;
  if (typeof refererHeader === 'string' && refererHeader.trim().length > 0) {
    try {
      return new URL(refererHeader.trim()).origin;
    } catch {
      return '__INVALID_ORIGIN__';
    }
  }

  return null;
}

function hasSessionCookie(request: FastifyRequest): boolean {
  const cookies = request.cookies ?? {};
  return Boolean(cookies[CUSTOMER_SESSION_COOKIE] || cookies[ADMIN_SESSION_COOKIE]);
}

function hasFormContentType(contentType: string | undefined): boolean {
  if (!contentType) return false;
  const lowered = contentType.toLowerCase();
  return (
    lowered.startsWith('application/x-www-form-urlencoded') ||
    lowered.startsWith('multipart/form-data') ||
    lowered.startsWith('text/plain')
  );
}

/**
 * Enforces CSRF protection for cookie-based HttpOnly auth and state-changing endpoints:
 * - Rejects any explicit non-allowlisted Origin or Referer.
 * - Requires allowlisted Origin/Referer whenever a session cookie accompanies a state-changing request.
 * - Rejects simple HTML form Content-Types (`x-www-form-urlencoded`, `multipart/form-data`, `text/plain`).
 */
export function createCsrfGuard(env: AppEnv): preHandlerHookHandler {
  const allowedOrigins = new Set(env.corsOrigins);

  return async (request: FastifyRequest) => {
    if (SAFE_METHODS.has(request.method)) {
      return;
    }

    const contentType = request.headers['content-type'];
    if (hasFormContentType(contentType)) {
      throw new ForbiddenError(
        'Form-encoded payloads are rejected by CSRF protection; send application/json.',
        'CSRF_CONTENT_TYPE_REJECTED'
      );
    }

    const requestOrigin = extractOriginHeader(request);
    if (requestOrigin !== null && !allowedOrigins.has(requestOrigin)) {
      throw new ForbiddenError(
        'Request origin is not permitted by CSRF policy.',
        'CSRF_ORIGIN_REJECTED'
      );
    }

    if (hasSessionCookie(request)) {
      if (requestOrigin === null) {
        throw new ForbiddenError(
          'Allowlisted Origin or Referer header is required for cookie-authenticated mutations.',
          'CSRF_ORIGIN_REQUIRED'
        );
      }

      if (contentType && !contentType.toLowerCase().startsWith('application/json')) {
        throw new ForbiddenError(
          'Content-Type application/json is required for cookie-authenticated mutations.',
          'CSRF_CONTENT_TYPE_REJECTED'
        );
      }
    }
  };
}
