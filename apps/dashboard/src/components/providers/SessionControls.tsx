"use client";

import React from "react";
import { signIn, signOut, useSession } from "next-auth/react";
import { LogIn, LogOut } from "lucide-react";

export function SessionControls() {
  const { status } = useSession();
  if (status === "loading") return null;

  const isAuthenticated = status === "authenticated";

  return (
    <button
      type="button"
      aria-label={isAuthenticated ? "Se déconnecter" : "Se connecter avec Discord"}
      onClick={() => {
        if (isAuthenticated) {
          void signOut({ callbackUrl: "/" });
        } else {
          void signIn("discord", { callbackUrl: "/dashboard" });
        }
      }}
      className="inline-flex items-center gap-2 rounded-lg border border-zinc-800 px-3 py-1.5 text-sm font-medium text-zinc-300 transition hover:border-zinc-700 hover:bg-zinc-800 hover:text-white"
    >
      {isAuthenticated ? (
        <>
          <LogOut className="h-4 w-4" aria-hidden="true" />
          <span>Se déconnecter</span>
        </>
      ) : (
        <>
          <LogIn className="h-4 w-4" aria-hidden="true" />
          <span>Se connecter</span>
        </>
      )}
    </button>
  );
}
