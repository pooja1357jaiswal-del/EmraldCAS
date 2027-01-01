"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTheme } from "next-themes";
import {
  Bell,
  ChevronDown,
  ChevronRight,
  Menu,
  Moon,
  Search,
  Building2,
  LayoutDashboard,
  Users,
  Megaphone,
  Radar,
  FlaskConical,
  BadgeCheck,
  Send,
  CheckSquare,
  MessagesSquare,
  BriefcaseBusiness,
  CircleDollarSign,
  ListChecks,
  CalendarDays,
  FileText,
  Handshake,
  Bot,
  Library,
  Workflow,
  ChartNoAxesCombined,
  UserRoundCog,
  Settings,
  Inbox,
  PanelLeft,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  CommandDialog,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Separator } from "@/components/ui/separator";
import { LogoutButton } from "@/components/auth/logout-button";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

type NavItem = {
  label: string;
  icon: LucideIcon;
  href?: string;
};

const navGroups: { label: string; items: NavItem[] }[] = [
  {
    label: "Workspace",
    items: [
      { label: "Dashboard", icon: LayoutDashboard, href: "/" },
      { label: "Business Profiles", icon: Building2, href: "/business-units" },
      { label: "Services", icon: BriefcaseBusiness, href: "/services" },
    ],
  },
  {
    label: "Acquisition",
    items: [
      { label: "Campaigns", icon: Megaphone, href: "/outreach?section=campaigns" },
      { label: "Prospects", icon: Users, href: "/crm/prospects" },
      { label: "Discovery", icon: Radar, href: "/discovery" },
      { label: "Research", icon: FlaskConical, href: "/research" },
    ],
  },
  {
    label: "Outreach",
    items: [
      { label: "Outreach", icon: Send, href: "/outreach" },
      { label: "Approvals", icon: CheckSquare, href: "/outreach?section=approvals" },
      { label: "Follow-ups", icon: ListChecks, href: "/follow-ups" },
      { label: "Sequences", icon: Workflow, href: "/follow-ups?section=sequences" },
      { label: "Communications", icon: MessagesSquare, href: "/conversations" },
      { label: "Objections", icon: BadgeCheck, href: "/conversations?view=objections" },
    ],
  },
  {
    label: "Relationship",
    items: [
      { label: "CRM", icon: BriefcaseBusiness, href: "/crm" },
      { label: "Deals", icon: CircleDollarSign, href: "/deals" },
      { label: "Meetings", icon: CalendarDays, href: "/meetings" },
      { label: "Proposals", icon: FileText, href: "/proposals" },
      { label: "Clients", icon: Handshake, href: "/clients" },
      { label: "Onboarding", icon: ListChecks, href: "/onboarding-projects" },
      { label: "Finance", icon: ChartNoAxesCombined, href: "/finance" },
    ],
  },
  {
    label: "Intelligence",
    items: [
      { label: "AI Assistant", icon: Bot, href: "/ai-assistant" },
      { label: "Knowledge", icon: Library, href: "/knowledge" },
      { label: "Automation", icon: Workflow, href: "/automation" },
      { label: "Analytics", icon: ChartNoAxesCombined, href: "/analytics" },
    ],
  },
  {
    label: "Organization",
    items: [
      { label: "Members", icon: UserRoundCog, href: "/team" },
      { label: "Integrations", icon: Workflow, href: "/integrations" },
      { label: "Settings", icon: Settings, href: "/settings/organization" },
    ],
  },
];

const allItems = navGroups.flatMap((group) => group.items);

function sectionHref(label: string) {
  return `#${encodeURIComponent(label.toLowerCase().replaceAll(" ", "-"))}`;
}

function resolveActiveLabel(pathname: string): string {
  if (pathname === "/") return "Dashboard";
  const exact = allItems.find((item) => item.href && item.href === pathname);
  if (exact) return exact.label;
  const prefix = allItems
    .filter((item) => item.href && item.href !== "/" && !item.href.includes("?"))
    .sort((a, b) => (b.href?.length ?? 0) - (a.href?.length ?? 0))
    .find((item) => pathname.startsWith(item.href!));
  return prefix?.label ?? "Dashboard";
}

function NavContent({
  activeSection,
  onSelect,
  onNavigate,
}: {
  activeSection: string;
  onSelect: (label: string) => void;
  onNavigate?: () => void;
}) {
  const [openGroups, setOpenGroups] = useState(
    () => new Set(navGroups.map((group) => group.label)),
  );

  function toggleGroup(label: string) {
    setOpenGroups((current) => {
      const next = new Set(current);
      if (next.has(label)) next.delete(label);
      else next.add(label);
      return next;
    });
  }

  return (
    <div className="liquid-sidebar flex h-full flex-col text-sidebar-foreground">
      <div className="border-b border-sidebar-border px-4 py-3.5 space-y-3">
        <Link
          href="/"
          className="flex items-center gap-2.5"
          onClick={() => {
            onSelect("Dashboard");
            onNavigate?.();
          }}
        >
          <span className="flex size-8 items-center justify-center rounded-md border border-emerald-500/30 bg-emerald-500/15 text-xs font-bold text-emerald-400">
            EC
          </span>
          <div>
            <span className="block text-sm font-semibold tracking-wide">EMRALD CAS</span>
            <span className="block text-[11px] text-muted-foreground">Client Acquisition OS</span>
          </div>
        </Link>

        <Link
          href="/business-units"
          onClick={() => onNavigate?.()}
          className="flex items-center justify-between rounded-lg border border-sidebar-border bg-background/40 px-3 py-1.5 text-xs hover:border-blue-500/40 transition-colors"
        >
          <span className="text-muted-foreground">Workspace: Production</span>
          <span className="size-2 rounded-full bg-emerald-400" aria-label="Workspace active" />
        </Link>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-3" aria-label="Primary navigation">
        {navGroups.map((group) => {
          const isOpen = openGroups.has(group.label);
          return (
            <div className="mb-3" key={group.label}>
              <button
                type="button"
                className="flex h-7 w-full items-center justify-between px-2 text-[10px] font-semibold uppercase tracking-[0.08em] text-muted-foreground hover:text-foreground"
                onClick={() => toggleGroup(group.label)}
                aria-expanded={isOpen}
              >
                {group.label}
                {isOpen ? (
                  <ChevronDown className="size-3" />
                ) : (
                  <ChevronRight className="size-3" />
                )}
              </button>
              {isOpen ? (
                <div className="mt-1 space-y-0.5">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const active = activeSection === item.label;
                    return (
                      <Link
                        key={item.label}
                        href={item.href ?? sectionHref(item.label)}
                        onClick={(event) => {
                          if (!item.href) event.preventDefault();
                          onSelect(item.label);
                          onNavigate?.();
                        }}
                        className={`flex h-9 items-center gap-3 rounded-lg px-3 text-xs font-medium transition-colors ${
                          active
                            ? "border border-blue-500/25 bg-blue-600/15 text-blue-400"
                            : "text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                        }`}
                        aria-current={active ? "page" : undefined}
                      >
                        <Icon className="size-4 shrink-0" />
                        {item.label}
                      </Link>
                    );
                  })}
                </div>
              ) : null}
            </div>
          );
        })}
      </nav>

      <div className="border-t border-sidebar-border p-3 text-xs">
        <div className="flex items-center justify-between rounded-lg px-2 py-1.5 text-muted-foreground">
          <span>EMRALD CAS</span>
          <Badge variant="outline" className="text-[10px] border-emerald-500/30 bg-emerald-500/10 text-emerald-400">
            MongoDB
          </Badge>
        </div>
      </div>
    </div>
  );
}

function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const isDark = resolvedTheme === "dark";

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Toggle theme"
          onClick={() => setTheme(isDark ? "light" : "dark")}
        >
          <Moon className="size-4" />
        </Button>
      </TooltipTrigger>
      <TooltipContent>Toggle theme</TooltipContent>
    </Tooltip>
  );
}

export function AppShell({ children }: { children?: ReactNode }) {
  const pathname = usePathname();
  const [searchOpen, setSearchOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [manualSection, setManualSection] = useState<string | null>(null);
  const [notifications, setNotifications] = useState<
    Array<{
      id: string;
      notification_type: string;
      title: string;
      body: string | null;
      is_read: boolean;
      created_at: string;
    }>
  >([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const pageTitle = useMemo(() => {
    const routeLabel = resolveActiveLabel(pathname || "/");
    return routeLabel || manualSection || "Dashboard";
  }, [pathname, manualSection]);

  useEffect(() => {
    function handleShortcut(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen(true);
      }
    }

    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/follow-ups/notifications")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        setNotifications(data.notifications ?? []);
        setUnreadCount(data.unreadCount ?? 0);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="liquid-shell min-h-screen text-foreground">
      <aside className="liquid-sidebar fixed inset-y-0 left-0 z-40 hidden w-64 border-r border-white/8 md:block">
        <NavContent activeSection={pageTitle} onSelect={setManualSection} />
      </aside>

      <div className="md:pl-64">
        <header className="liquid-topbar sticky top-0 z-30 flex h-14 items-center justify-between border-b border-white/8 px-4 md:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
              <SheetTrigger asChild>
                <Button type="button" variant="ghost" size="icon" className="md:hidden" aria-label="Open navigation">
                  <Menu className="size-5" />
                </Button>
              </SheetTrigger>
              <SheetContent side="left" className="w-[280px] p-0">
                <SheetTitle className="sr-only">EMRALD CAS navigation</SheetTitle>
                <NavContent
                  activeSection={pageTitle}
                  onSelect={setManualSection}
                  onNavigate={() => setMobileOpen(false)}
                />
              </SheetContent>
            </Sheet>

            <nav className="flex items-center gap-1.5 text-xs text-muted-foreground" aria-label="Breadcrumb">
              <PanelLeft className="hidden size-3.5 md:block" />
              <Link href="/" className="hover:text-foreground">EMRALD CAS</Link>
              <span>/</span>
              <span className="font-medium text-foreground" aria-current="page">{pageTitle}</span>
            </nav>
          </div>

          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              className="hidden h-8 w-52 justify-start border-border/80 bg-card/60 text-xs text-muted-foreground sm:flex lg:w-64"
              onClick={() => setSearchOpen(true)}
              aria-label="Open global search"
            >
              <Search className="mr-1.5 size-3.5" />
              <span className="flex-1 text-left">Search workspace...</span>
              <Badge variant="secondary" className="text-[10px] font-normal">Ctrl K</Badge>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="sm:hidden"
              onClick={() => setSearchOpen(true)}
              aria-label="Open global search"
            >
              <Search className="size-4" />
            </Button>

            <ThemeToggle />

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button type="button" variant="ghost" size="icon" className="relative" aria-label="Notifications">
                  <Bell className="size-4" />
                  {unreadCount > 0 ? (
                    <span className="absolute right-1.5 top-1.5 size-2 rounded-full bg-blue-500" />
                  ) : null}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-80 p-0">
                <div className="flex items-center justify-between px-3 py-2">
                  <span className="text-sm font-medium">Notifications</span>
                  <Badge variant="outline">{unreadCount}</Badge>
                </div>
                <Separator />
                {notifications.length === 0 ? (
                  <div className="flex min-h-24 items-center justify-center px-4 text-center text-sm text-muted-foreground">
                    <Inbox className="mr-2 size-4" />
                    No notifications
                  </div>
                ) : (
                  <div className="max-h-72 divide-y overflow-y-auto">
                    {notifications.slice(0, 8).map((n) => (
                      <Link
                        key={n.id}
                        href="/follow-ups?section=scheduler"
                        className={`block px-3 py-2 text-xs hover:bg-muted/50 ${n.is_read ? "opacity-60" : ""}`}
                      >
                        <p className="font-medium">{n.title}</p>
                        {n.body ? (
                          <p className="mt-0.5 line-clamp-2 text-muted-foreground">{n.body}</p>
                        ) : null}
                      </Link>
                    ))}
                  </div>
                )}
              </DropdownMenuContent>
            </DropdownMenu>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button type="button" variant="ghost" className="gap-2 px-2" aria-label="Open profile menu">
                  <Avatar className="size-7">
                    <AvatarFallback className="bg-blue-600/20 text-xs font-semibold text-blue-400">EC</AvatarFallback>
                  </Avatar>
                  <ChevronDown className="hidden size-3.5 sm:block" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel>
                  <span className="block text-sm">EMRALD CAS Account</span>
                  <span className="block text-xs font-normal text-muted-foreground">
                    Authenticated workspace session
                  </span>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <Link href="/settings/organization">Organization Settings</Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link href="/team">Member Management</Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <LogoutButton />
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        <main className="px-4 py-6 md:px-6 lg:px-8">
          <div className="mx-auto max-w-[1440px]">
            {children ?? (
              <>
                <h1 className="text-2xl font-semibold tracking-tight">{pageTitle}</h1>
                <p className="mt-1 text-sm text-muted-foreground">
                  Manage {pageTitle.toLowerCase()} from this workspace.
                </p>
                <div className="mt-6 min-h-[280px] rounded-xl border bg-card/80 shadow-sm">
                  <div className="flex min-h-[280px] flex-col items-center justify-center px-6 text-center">
                    <div className="mb-3 flex size-10 items-center justify-center rounded-md border bg-muted">
                      <Inbox className="size-5 text-muted-foreground" />
                    </div>
                    <h2 className="text-sm font-medium">No {pageTitle.toLowerCase()} data available</h2>
                    <p className="mt-1 max-w-md text-sm text-muted-foreground">
                      This area is ready for data. No sample records or fake activity have been added.
                    </p>
                  </div>
                </div>
              </>
            )}
          </div>
        </main>
      </div>

      <CommandDialog open={searchOpen} onOpenChange={setSearchOpen}>
        <CommandInput placeholder="Search EMRALD CAS..." />
        <CommandList>
          <CommandEmpty>No matching areas.</CommandEmpty>
          {allItems.map((item) => (
            <CommandItem key={item.label} asChild>
              <Link
                href={item.href ?? sectionHref(item.label)}
                onClick={(event) => {
                  if (!item.href) event.preventDefault();
                  setManualSection(item.label);
                  setSearchOpen(false);
                }}
              >
                <item.icon className="size-4" />
                <span>{item.label}</span>
              </Link>
            </CommandItem>
          ))}
        </CommandList>
      </CommandDialog>
    </div>
  );
}
