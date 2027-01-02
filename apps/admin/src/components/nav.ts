import {
  Bell, ChartLine, Cpu, DatabaseZap, Handshake, History, Inbox, LayoutDashboard, Mail, Megaphone, Plug, Receipt, Repeat,
  ScrollText, Sparkles, Users, Wallet, Webhook, type LucideIcon,
} from "lucide-react";
import type { LinkProps } from "@tanstack/react-router";

/** `key` follows "g" as a shortcut. `also` helps the command menu find the page. */
export type NavItem = { to: LinkProps["to"]; label: string; icon: LucideIcon; key: string; also?: string };

export const NAV: Array<{ title?: string; items: NavItem[] }> = [
  {
    items: [
      { to: "/", label: "Overview", icon: LayoutDashboard, key: "o", also: "home dashboard" },
      { to: "/growth", label: "Growth", icon: ChartLine, key: "g", also: "funnel retention activation" },
    ],
  },
  {
    title: "People and money",
    items: [
      { to: "/users", label: "Users", icon: Users, key: "u", also: "people accounts" },
      { to: "/tabs", label: "Tabs", icon: Wallet, key: "t", also: "groups friends balances" },
      { to: "/expenses", label: "Expenses", icon: Receipt, key: "e" },
      { to: "/payments", label: "Payments", icon: Handshake, key: "p", also: "settlements settle up" },
      { to: "/recurring", label: "Repeating", icon: Repeat, key: "r", also: "recurring rules exchange rates" },
      { to: "/invites", label: "Invites", icon: Mail, key: "i", also: "friend requests links" },
    ],
  },
  {
    title: "Delivery",
    items: [
      { to: "/queue", label: "Jobs", icon: Inbox, key: "j", also: "queue failed retry" },
      { to: "/notifications", label: "Notifications", icon: Bell, key: "n", also: "push devices" },
      { to: "/announcements", label: "Announcements", icon: Megaphone, key: "m", also: "changelog what's new publish" },
      { to: "/apps", label: "Connected apps", icon: Plug, key: "a", also: "mcp oauth clients" },
      { to: "/webhooks", label: "Webhooks", icon: Webhook, key: "w", also: "deliveries" },
      { to: "/ai", label: "AI usage", icon: Sparkles, key: "b", also: "models tokens" },
    ],
  },
  {
    title: "Health and records",
    items: [
      { to: "/checks", label: "Data checks", icon: DatabaseZap, key: "c", also: "integrity problems" },
      { to: "/audit", label: "Ledger history", icon: History, key: "h", also: "audit changes" },
      { to: "/log", label: "Admin log", icon: ScrollText, key: "l", also: "admin actions" },
      { to: "/system", label: "System", icon: Cpu, key: "s", also: "health database scheduled jobs" },
    ],
  },
];
