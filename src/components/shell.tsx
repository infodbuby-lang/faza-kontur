"use client";

import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import Link from "next/link";

import { Button } from "@/components/ui";

export function Shell({
  children,
  links,
  action,
}: {
  children: React.ReactNode;
  links: { href: string; label: string }[];
  action?: React.ReactNode;
}) {
  const { resolvedTheme, setTheme } = useTheme();
  return (
    <div className="min-h-screen">
      <a href="#content" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:rounded focus:bg-card focus:px-3 focus:py-2">
        К содержанию
      </a>
      <header className="sticky top-0 z-30 border-b border-border bg-background/90 backdrop-blur">
        <div className="mx-auto flex max-w-[1600px] items-center gap-4 px-4 py-3">
          <Link href="/" className="text-sm font-semibold tracking-tight">
            ФАЗАБЕЛ
          </Link>
          <nav className="flex flex-1 gap-3 text-sm">
            {links.map((link) => (
              <Link key={link.href} href={link.href} className="text-muted-foreground hover:text-foreground">
                {link.label}
              </Link>
            ))}
          </nav>
          {action}
          <Button
            type="button"
            variant="quiet"
            aria-label="Переключить тему"
            onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
          >
            <Sun className="size-4 dark:hidden" />
            <Moon className="hidden size-4 dark:block" />
          </Button>
        </div>
      </header>
      <main id="content" className="mx-auto max-w-[1600px] px-4 py-6">
        {children}
      </main>
    </div>
  );
}
