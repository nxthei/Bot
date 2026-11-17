import assert from "node:assert/strict";
import { mock, test } from "node:test";

let sessionStatus: "authenticated" | "unauthenticated" | "loading" = "authenticated";
const signOutCalls: Array<{ callbackUrl: string }> = [];
const signInCalls: Array<{ provider: string; callbackUrl: string }> = [];

mock.module("next-auth/react", {
  exports: {
    signIn: async (provider: string, options: { callbackUrl: string }) => {
      signInCalls.push({ provider, callbackUrl: options.callbackUrl });
    },
    signOut: async (options: { callbackUrl: string }) => {
      signOutCalls.push(options);
    },
    useSession: () => ({ status: sessionStatus }),
  },
});

test("authenticated dashboard users can sign out and return to the home page", async () => {
  sessionStatus = "authenticated";
  signOutCalls.length = 0;
  const { SessionControls } = await import("../src/components/providers/SessionControls");

  const button = SessionControls();
  assert.ok(button);
  assert.equal(button.type, "button");
  assert.equal(button.props["aria-label"], "Se déconnecter");

  await Reflect.apply(button.props.onClick, undefined, []);
  assert.deepEqual(signOutCalls, [{ callbackUrl: "/" }]);
});

test("unauthenticated dashboard visitors can start Discord sign-in", async () => {
  sessionStatus = "unauthenticated";
  signInCalls.length = 0;
  const { SessionControls } = await import("../src/components/providers/SessionControls");

  const button = SessionControls();
  assert.ok(button);
  assert.equal(button.props["aria-label"], "Se connecter avec Discord");

  await Reflect.apply(button.props.onClick, undefined, []);
  assert.deepEqual(signInCalls, [{ provider: "discord", callbackUrl: "/dashboard" }]);
});

test("session controls stay hidden while authentication status is loading", async () => {
  sessionStatus = "loading";
  const { SessionControls } = await import("../src/components/providers/SessionControls");

  assert.equal(SessionControls(), null);
});
