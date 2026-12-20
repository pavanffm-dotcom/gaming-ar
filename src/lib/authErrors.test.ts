import assert from 'node:assert/strict';
import test from 'node:test';
import { extractAuthErrorCode, formatGoogleAuthError } from './authErrors';

test('extracts Firebase auth error codes from code field or message string', () => {
  assert.equal(extractAuthErrorCode({ code: 'auth/popup-blocked' }), 'auth/popup-blocked');
  assert.equal(
    extractAuthErrorCode(new Error('Firebase: Error (auth/unauthorized-domain).')),
    'auth/unauthorized-domain'
  );
  assert.equal(extractAuthErrorCode(new Error('random failure')), 'auth/unknown');
});

test('formats popup-blocked with actionable popup permission flag', () => {
  const formatted = formatGoogleAuthError({ code: 'auth/popup-blocked' }, 'gaming-ar.vercel.app');
  assert.equal(formatted.code, 'auth/popup-blocked');
  assert.equal(formatted.needsPopupPermission, true);
  assert.match(formatted.message, /popup/i);
});

test('formats unauthorized-domain with exact hostname guidance', () => {
  const formatted = formatGoogleAuthError({ code: 'auth/unauthorized-domain' }, 'localhost');
  assert.equal(formatted.code, 'auth/unauthorized-domain');
  assert.equal(formatted.needsAuthorizedDomain, true);
  assert.match(formatted.message, /localhost/);
});

test('formats popup-closed-by-user clearly without blaming popup blocker', () => {
  const formatted = formatGoogleAuthError({ code: 'auth/popup-closed-by-user' });
  assert.equal(formatted.code, 'auth/popup-closed-by-user');
  assert.equal(formatted.needsPopupPermission, undefined);
  assert.match(formatted.message, /closed/i);
});
