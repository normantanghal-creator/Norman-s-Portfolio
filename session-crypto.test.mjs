import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPair, SignJWT } from "jose";

process.env.SESSION_SECRET = "s".repeat(32);
process.env.ADMIN_EMAILS = "norman@demo.com";
process.env.GOOGLE_CLIENT_ID = "test-client.apps.googleusercontent.com";

const { signedInUser, sessionCookie } = await import("./api/_session.js");

const user = { email: "norman@demo.com", name: "Norman", picture: "" };

function requestWithCookie(cookie) {
  return new Request("https://www.normalphotos.com/api/session", {
    headers: cookie ? { cookie } : {},
  });
}

test("admin session cookie is HMAC-SHA256 and only that algorithm verifies", async () => {
  const cookie = await sessionCookie(user);
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /Secure/);
  assert.match(cookie, /SameSite=Lax/);
  const token = cookie.slice("norman_session=".length, cookie.indexOf(";"));
  const header = JSON.parse(Buffer.from(token.split(".")[0], "base64url").toString());
  assert.equal(header.alg, "HS256");
  assert.equal((await signedInUser(requestWithCookie(`norman_session=${token}`))).email, user.email);
});

test("an RSA-signed session cookie is rejected", async () => {
  const { privateKey } = await generateKeyPair("RS256");
  const token = await new SignJWT(user)
    .setProtectedHeader({ alg: "RS256" })
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign(privateKey);
  assert.equal(await signedInUser(requestWithCookie(`norman_session=${token}`)), null);
});

test("an elliptic-curve session cookie is rejected", async () => {
  const { privateKey } = await generateKeyPair("ES256");
  const token = await new SignJWT(user)
    .setProtectedHeader({ alg: "ES256" })
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign(privateKey);
  assert.equal(await signedInUser(requestWithCookie(`norman_session=${token}`)), null);
});
