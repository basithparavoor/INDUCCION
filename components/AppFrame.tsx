"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "./Providers";
import Shell from "./Shell";

export default function AppFrame({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const { session, loading } = useAuth();

  const isPublicPortalRoute =
    path === "/login" || path === "/parent" || path === "/verify";

  useEffect(() => {
    if (!loading && !isPublicPortalRoute && !session) {
      router.replace("/login");
    }
  }, [loading, isPublicPortalRoute, session, router]);

  if (isPublicPortalRoute) {
    return <>{children}</>;
  }

  if (loading || !session) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#f6f8f6] px-6">
        <div className="flex flex-col items-center text-center">
          <div className="relative flex h-16 w-16 items-center justify-center overflow-hidden rounded-2xl bg-white p-2 shadow-elevated ring-1 ring-forest/15">
            <img
              src="/logo.jpg"
              alt="INDUCCION 5.0 Logo"
              className="h-full w-full object-contain"
            />
            <span className="absolute -inset-1 rounded-2xl border border-forest/20 animate-pulse" />
          </div>
          <div className="mt-5 text-base font-bold tracking-tight text-forest">
            INDUCCION <span className="text-gold">5.0</span>
          </div>
          <p className="mt-1.5 text-xs font-medium text-slate-500">
            Verifying secure session…
          </p>
        </div>
      </div>
    );
  }

  return <Shell>{children}</Shell>;
}
