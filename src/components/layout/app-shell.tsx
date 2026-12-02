import { useState, type ReactNode } from "react";
import { Link, useRouter, useRouterState } from "@tanstack/react-router";
import {
  Banknote,
  BarChart3,
  CalendarClock,
  BrainCircuit,
  Building2,
  FileStack,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  ShieldCheck,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { ThemeToggle } from "@/components/theme-toggle";
import { JasmiqIntelligence } from "@/components/intelligence/jasmiq-intelligence";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { featureFlags } from "@/lib/feature-flags";

type NavItem = {
  label: string;
  to?:
    | "/dashboard"
    | "/vault"
    | "/tenders"
    | "/deadlines"
    | "/performance"
    | "/companies"
    | "/bank-references"
    | "/settings";
  icon: typeof LayoutDashboard;
};

const NAV_ITEMS: NavItem[] = [
  { label: "Dashboard", to: "/dashboard", icon: LayoutDashboard },
  { label: "Vault", to: "/vault", icon: ShieldCheck },
  { label: "Tenders", to: "/tenders", icon: FileStack },
  { label: "Deadlines", to: "/deadlines", icon: CalendarClock },
  ...(featureFlags.performanceInsights
    ? [{ label: "Performance", to: "/performance", icon: BarChart3 }]
    : []),
  { label: "Companies", to: "/companies", icon: Building2 },
  { label: "Bank References", to: "/bank-references", icon: Banknote },
  { label: "Settings", to: "/settings", icon: Settings },
];

function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = useRouterState({ select: (state) => state.location.pathname });

  return (
    <nav className="flex flex-col gap-1">
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const active = pathname === item.to;
        return (
          <Link
            key={item.label}
            to={item.to!}
            onClick={onNavigate}
            className={cn(
              "flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium transition-colors",
              active
                ? "bg-primary/10 text-primary"
                : "text-muted-foreground hover:bg-muted/50 hover:text-foreground",
            )}
          >
            <Icon className="size-4" />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

function isChristmasSeason(date = new Date()) {
  const month = date.getMonth();
  const day = date.getDate();
  return (month === 11 && day >= 1) || (month === 0 && day <= 6);
}

function ChristmasHat() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 32 32"
      className="pointer-events-none absolute -right-1.5 -top-2.5 z-10 size-6 -rotate-[18deg] drop-shadow-sm"
      fill="none"
    >
      <path d="M5.5 20.5C7.2 12.8 12.8 6.5 21.4 4.2L25.1 19.5 5.5 20.5Z" fill="#DC2626" />
      <path d="M5.5 20.5C10.8 17.8 18.4 17.2 25.1 19.5L25.8 23.2C19.2 21.3 11.4 22 4.7 24.8L5.5 20.5Z" fill="#F8FAFC" />
      <path d="M20.8 4.4C21.3 2.7 23.2 1.8 24.8 2.5 26.5 3.2 27.1 5.2 26.1 6.7 25.1 8.2 23 8.5 21.6 7.3 20.8 6.6 20.5 5.5 20.8 4.4Z" fill="#F8FAFC" />
      <path d="M5.5 20.5C7.2 12.8 12.8 6.5 21.4 4.2" stroke="#B91C1C" strokeWidth=".7" strokeLinecap="round" />
    </svg>
  );
}

function Brand() {
  const showChristmasHat = isChristmasSeason();

  return (
    <div className="flex items-center gap-2.5">
      <div className="relative flex size-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
        <ShieldCheck className="size-4.5" />
        {showChristmasHat && <ChristmasHat />}
      </div>
      <div className="leading-tight">
        <p className="text-sm font-semibold tracking-tight">JASMIQ</p>
        <p className="text-xs text-muted-foreground">Procurement AI</p>
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [intelligenceOpen, setIntelligenceOpen] = useState(false);

  const signOut = async () => {
    await supabase.auth.signOut();
    router.navigate({ to: "/auth", replace: true });
  };

  return (
    <div className="min-h-screen bg-app-gradient">
      <JasmiqIntelligence open={intelligenceOpen} onOpenChange={setIntelligenceOpen} />

      <div className="flex min-h-screen w-full">
        <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-border/50 bg-background/50 px-4 py-5 backdrop-blur-xl lg:flex">
          <Brand />
          <div className="mt-6 flex-1">
            <NavLinks />
          </div>
          <Button
            variant="outline"
            size="sm"
            className="mb-2 justify-start gap-2 rounded-xl border-primary/20 bg-primary/[0.04] text-primary hover:bg-primary/10 hover:text-primary"
            onClick={() => setIntelligenceOpen(true)}
          >
            <BrainCircuit className="size-4" />
            JASMIQ Intelligence
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="justify-start gap-2 rounded-xl"
            onClick={signOut}
          >
            <LogOut className="size-4" />
            Sign out
          </Button>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-20 border-b border-border/50 bg-background/60 backdrop-blur-xl">
            <div className="flex items-center justify-between gap-3 px-4 py-3 sm:px-6">
              <div className="flex items-center gap-2">
                <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
                  <SheetTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="rounded-xl lg:hidden"
                      aria-label="Open navigation"
                    >
                      <Menu className="size-4" />
                    </Button>
                  </SheetTrigger>
                  <SheetContent side="left" className="w-64 p-5">
                    <Brand />
                    <div className="mt-6">
                      <NavLinks onNavigate={() => setMobileOpen(false)} />
                    </div>
                    <Button
                      variant="outline"
                      className="mt-5 w-full justify-start gap-2 rounded-xl border-primary/20 text-primary hover:bg-primary/10 hover:text-primary"
                      onClick={() => {
                        setMobileOpen(false);
                        setIntelligenceOpen(true);
                      }}
                    >
                      <BrainCircuit className="size-4" />
                      JASMIQ Intelligence
                    </Button>
                  </SheetContent>
                </Sheet>
                <div className="lg:hidden">
                  <Brand />
                </div>
              </div>
              <div className="flex items-center gap-1">
                <Button
                  variant="ghost"
                  size="sm"
                  className="hidden gap-2 rounded-xl text-primary hover:bg-primary/10 hover:text-primary sm:inline-flex"
                  onClick={() => setIntelligenceOpen(true)}
                >
                  <BrainCircuit className="size-4" />
                  Intelligence
                </Button>
                <ThemeToggle />
                <Button
                  variant="ghost"
                  size="icon"
                  className="rounded-xl lg:hidden"
                  onClick={signOut}
                  aria-label="Sign out"
                >
                  <LogOut className="size-4" />
                </Button>
              </div>
            </div>
          </header>

          <main className="flex-1">{children}</main>
          <footer className="border-t border-border/50 bg-background/35 px-4 py-4 text-xs text-muted-foreground sm:px-6">
            <div className="mx-auto flex max-w-7xl flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <p className="max-w-4xl leading-5">
                JASMIQ provides procurement decision support, not legal or professional advice.
                Verify source documents, confirm every claim, obtain required approvals and submit
                through the procuring entity’s official channel. AI-assisted outputs require human
                review.
              </p>
              <Link
                to="/legal"
                className="shrink-0 font-medium text-primary underline-offset-4 hover:underline"
              >
                Legal information (draft)
              </Link>
            </div>
          </footer>
        </div>
      </div>
    </div>
  );
}
