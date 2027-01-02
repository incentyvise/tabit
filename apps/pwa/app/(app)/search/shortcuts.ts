import {
  Bell,
  Bot,
  Download,
  Gift,
  Github,
  Globe,
  Heart,
  Link2,
  LogOut,
  Mail,
  Mic,
  Pencil,
  Plus,
  QrCode,
  RefreshCw,
  UserPlus,
  Users,
  type LucideIcon,
} from "lucide-react";
import { appConfig } from "@/src/config";

export type Shortcut = {
  title: string;
  subtitle: string;
  icon: LucideIcon;
  /** Other words people may look for it with. */
  keywords: string;
} & ({ to: string } | { href: string } | { action: "export" });

/** Every setting, and the things you can start, with where they are. */
export const SHORTCUTS: Shortcut[] = [
  {
    title: "Add an expense",
    subtitle: "Write it or fill in a form",
    icon: Plus,
    keywords: "new bill split receipt repeat recurring create",
    to: "/expense/new",
  },
  {
    title: "Create a tab",
    subtitle: "For a trip, your flat or any group",
    icon: Users,
    keywords: "new group household couple",
    to: "/tabs/new?mode=group",
  },
  {
    title: "Add a friend",
    subtitle: "By username, link or code",
    icon: UserPlus,
    keywords: "new person people invite request username",
    to: "/friends/addFriend",
  },
  {
    title: "My friend code",
    subtitle: "Your QR code and link to share",
    icon: QrCode,
    keywords: "qr invite link share",
    to: "/friends/addFriend?share=1",
  },
  {
    title: "Open an invite link",
    subtitle: "Paste a link someone sent you",
    icon: Link2,
    keywords: "join tab friend paste",
    to: "/tabs/new?mode=link",
  },
  {
    title: "Name and username",
    subtitle: "Your profile",
    icon: Pencil,
    keywords: "settings account edit profile",
    to: "/me/profile",
  },
  {
    title: "Change email",
    subtitle: "The address you sign in with",
    icon: Mail,
    keywords: "settings account edit profile address sign in login",
    to: "/me/email",
  },
  {
    title: "Currency and time zone",
    subtitle: "For new tabs and repeating expenses",
    icon: Globe,
    keywords: "settings region timezone money default",
    to: "/me/region",
  },
  {
    title: "Voice input",
    subtitle: "Language, and when to start listening",
    icon: Mic,
    keywords: "settings speech microphone dictation speak",
    to: "/me/voice",
  },
  {
    title: "Notifications",
    subtitle: "Turn on, fix or test them",
    icon: Bell,
    keywords: "settings push alerts reminders sound",
    to: "/me/notifications",
  },
  {
    title: "Connected apps",
    subtitle: "AI apps that can use your account",
    icon: Bot,
    keywords: "settings claude chatgpt mcp access integrations",
    to: "/me/apps",
  },
  {
    title: "What’s new",
    subtitle: "New features and fixes",
    icon: Gift,
    keywords: "changelog updates changes release version news",
    to: "/me/whats-new",
  },
  {
    title: "Download my data",
    subtitle: "Every tab, expense and payment",
    icon: Download,
    keywords: "settings export backup spreadsheet csv zip",
    action: "export",
  },
  {
    title: "Clear saved data",
    subtitle: "If something looks out of date",
    icon: RefreshCw,
    keywords: "settings cache reset refresh reload",
    to: "/me?ask=clear",
  },
  {
    title: "Log out",
    subtitle: "Of this device",
    icon: LogOut,
    keywords: "settings sign out signout logout leave",
    to: "/me?ask=logout",
  },
  ...(appConfig.githubUrl
    ? [
        {
          title: "Star Tab on GitHub",
          subtitle: "Tab is open source",
          icon: Github,
          keywords: "source code feedback",
          href: appConfig.githubUrl,
        },
      ]
    : []),
  ...(appConfig.donateUrl
    ? [
        {
          title: "Donate",
          subtitle: "Pays for hosting and keeps Tab free",
          icon: Heart,
          keywords: "support money tip",
          href: appConfig.donateUrl,
        },
      ]
    : []),
];
