import test from "node:test";
import assert from "node:assert/strict";
import {
  isAnonymousUser,
  normalizedRecoveryRedirect,
  validateGuestLink,
  validatePasswordReset,
} from "@/lib/auth-recovery";

test("normalizedRecoveryRedirect joins origin and path without double slashes", () => {
  assert.equal(
    normalizedRecoveryRedirect("https://app.example.com/"),
    "https://app.example.com/auth/reset-password"
  );
  assert.equal(
    normalizedRecoveryRedirect("http://localhost:3000", "auth/reset-password"),
    "http://localhost:3000/auth/reset-password"
  );
});

test("validatePasswordReset enforces length and matching confirmation", () => {
  assert.equal(
    validatePasswordReset("abc", "abc"),
    "Kata sandi minimal 6 karakter."
  );
  assert.equal(
    validatePasswordReset("rahasia1", "rahasia2"),
    "Konfirmasi kata sandi tidak cocok."
  );
  assert.equal(validatePasswordReset("rahasia1", "rahasia1"), null);
});

test("validateGuestLink requires valid email and minimum password", () => {
  assert.match(validateGuestLink("bukan-email", "rahasia1") ?? "", /email/i);
  assert.match(validateGuestLink("a@b.co", "123") ?? "", /minimal 6/i);
  assert.equal(validateGuestLink("a@b.co", "rahasia1"), null);
});

test("isAnonymousUser detects guest sessions", () => {
  assert.equal(isAnonymousUser({ is_anonymous: true }), true);
  assert.equal(isAnonymousUser({ is_anonymous: false }), false);
  assert.equal(isAnonymousUser(null), false);
});
