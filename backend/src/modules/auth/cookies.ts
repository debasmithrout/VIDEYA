import type { CookieSerializeOptions } from '@fastify/cookie';
import type { FastifyReply } from 'fastify';
import type { AppEnv } from '../../config/env.js';

export const CUSTOMER_SESSION_COOKIE = 'videya_cust_session';
export const ADMIN_SESSION_COOKIE = 'videya_admin_session';

function buildCustomerCookieOptions(env: AppEnv, maxAgeSeconds: number): CookieSerializeOptions {
  return {
    path: env.apiPrefix,
    httpOnly: true,
    sameSite: env.auth.cookieSameSite,
    secure: env.auth.cookieSecure,
    ...(env.auth.cookieDomain ? { domain: env.auth.cookieDomain } : {}),
    maxAge: maxAgeSeconds,
  };
}

function buildAdminCookieOptions(env: AppEnv, maxAgeSeconds: number): CookieSerializeOptions {
  return {
    path: `${env.apiPrefix}/admin`,
    httpOnly: true,
    sameSite: env.auth.cookieSameSite,
    secure: env.auth.cookieSecure,
    ...(env.auth.cookieDomain ? { domain: env.auth.cookieDomain } : {}),
    maxAge: maxAgeSeconds,
  };
}

/**
 * Sets the isolated Customer HttpOnly session cookie scoped exclusively to `<apiPrefix>`.
 */
export function setCustomerSessionCookie(
  reply: FastifyReply,
  env: AppEnv,
  rawSessionToken: string
): void {
  reply.setCookie(
    CUSTOMER_SESSION_COOKIE,
    rawSessionToken,
    buildCustomerCookieOptions(env, env.auth.customerSessionTtlSeconds)
  );
}

/**
 * Clears the Customer HttpOnly session cookie cleanly on logout or password reset.
 */
export function clearCustomerSessionCookie(reply: FastifyReply, env: AppEnv): void {
  reply.clearCookie(CUSTOMER_SESSION_COOKIE, {
    path: env.apiPrefix,
    httpOnly: true,
    sameSite: env.auth.cookieSameSite,
    secure: env.auth.cookieSecure,
    ...(env.auth.cookieDomain ? { domain: env.auth.cookieDomain } : {}),
  });
}

/**
 * Sets the isolated Admin HttpOnly session cookie scoped strictly to `<apiPrefix>/admin`.
 */
export function setAdminSessionCookie(
  reply: FastifyReply,
  env: AppEnv,
  rawSessionToken: string
): void {
  reply.setCookie(
    ADMIN_SESSION_COOKIE,
    rawSessionToken,
    buildAdminCookieOptions(env, env.auth.adminSessionTtlSeconds)
  );
}

/**
 * Clears the Admin HttpOnly session cookie cleanly on logout or password reset.
 */
export function clearAdminSessionCookie(reply: FastifyReply, env: AppEnv): void {
  reply.clearCookie(ADMIN_SESSION_COOKIE, {
    path: `${env.apiPrefix}/admin`,
    httpOnly: true,
    sameSite: env.auth.cookieSameSite,
    secure: env.auth.cookieSecure,
    ...(env.auth.cookieDomain ? { domain: env.auth.cookieDomain } : {}),
  });
}
