import type { ReactNode } from "react";

import { SessionBeacon } from "@/components/auth/session-beacon";
import { SettingsLink } from "@/components/settings-link";
import { SideNav } from "@/components/side-nav";
import { TabBar } from "@/components/tab-bar";
import { TtsProvider } from "@/components/tts/tts-provider";
import { Wordmark } from "@/components/wordmark";

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <TtsProvider>
      <SessionBeacon />
      <div className="min-h-dvh bg-background text-foreground">
        <div className="mx-auto grid min-h-dvh w-full max-w-6xl md:grid-cols-[220px_minmax(0,1fr)]">
          <aside className="hidden border-r border-border md:flex md:flex-col md:px-4 md:py-6">
            <Wordmark />
            <SideNav className="mt-8" />
          </aside>
          <div className="flex min-w-0 flex-col">
            <header className="sticky top-0 z-10 flex items-center justify-between border-b border-border bg-background/95 px-4 py-3 backdrop-blur md:px-8">
              <Wordmark className="md:hidden" />
              <div className="ml-auto">
                <SettingsLink />
              </div>
            </header>
            <main className="flex-1 px-4 pt-6 pb-24 md:px-8 md:pt-8 md:pb-10">
              {children}
            </main>
          </div>
        </div>
        <TabBar />
      </div>
    </TtsProvider>
  );
}
