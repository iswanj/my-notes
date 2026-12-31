"use client";

import { Factory, LogOut, PanelLeft } from "lucide-react";
import Link from "next/link";

import { signOutAction } from "@/app/auth/actions";

type WorkspaceHeaderProps = {
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
};

const iconButtonClass =
  "inline-flex h-9 w-9 items-center justify-center rounded-md text-zinc-200 hover:bg-zinc-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-300";

export function WorkspaceHeader({
  sidebarOpen,
  onToggleSidebar,
}: WorkspaceHeaderProps) {
  return (
    <header className="flex items-center justify-between gap-3 border-b border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-50 md:px-4">
      <div className="flex items-center">
        <button
          type="button"
          className={`${iconButtonClass} md:hidden`}
          aria-label={sidebarOpen ? "Close sidebar" : "Open sidebar"}
          aria-expanded={sidebarOpen}
          onClick={onToggleSidebar}
        >
          <PanelLeft className="h-5 w-5" aria-hidden />
        </button>
      </div>

      <div className="flex items-center gap-3">
        <Link
          href="/factory"
          className="inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-sm text-zinc-200 hover:bg-zinc-800 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-300"
        >
          <Factory className="h-4 w-4" aria-hidden />
          Factory
        </Link>
        <form action={signOutAction}>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-sm text-zinc-200 hover:bg-zinc-800 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-300"
            aria-label="Sign out"
          >
            <LogOut className="h-4 w-4" aria-hidden />
            <span className="hidden sm:inline">Sign out</span>
          </button>
        </form>
        <h1 className="text-base font-semibold tracking-tight text-zinc-50">
          My Notes
        </h1>
      </div>
    </header>
  );
}
