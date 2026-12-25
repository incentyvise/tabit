import { type Guide, getGuideGroups } from "./guides";
import type { GuideGroup } from "./guide-groups";
import { allTools } from "./tools";

export type NavIcon = "features" | "import" | "ai" | "free" | "export" | "api" | "bill" | "rent" | "trip" | "document";

export interface NavItem {
  label: string;
  help: string;
  href: string;
  icon?: NavIcon;
}

export interface NavMenu {
  label: string;
  /** Shown as a coloured card beside the links, with the app's screen in it if `screen` is set. */
  featured?: NavItem & { screen?: boolean };
  sections: { title?: string; items: NavItem[] }[];
  all?: { label: string; href: string };
}

const agreement = "guides/roommate-agreement";
const toolIcons: NavIcon[] = ["bill", "rent", "trip"];

const guideItem = ({ id, data }: Guide): NavItem => ({ label: data.name, help: data.short, href: `/${id}` });

/** The menus in the header. New guides and tools show up here on their own. */
export async function getNavMenus(): Promise<NavMenu[]> {
  const groups = await getGuideGroups();
  const section = (key: GuideGroup) => {
    const { title, guides } = groups.find((group) => group.key === key)!;
    return { title, items: guides.map(guideItem) };
  };
  const [featured, ...comparisons] = section("compare").items;

  return [
    {
      label: "Product",
      featured: { label: "How Tab works", help: "Add, split and settle up, step by step", href: "/guides/how-tab-works", screen: true },
      sections: [
        {
          items: [
            { label: "Features", help: "Voice, charts and currencies", href: "/#features", icon: "features" },
            { label: "Import from Splitwise", help: "Bring a group over in 3 steps", href: "/guides/import-from-splitwise", icon: "import" },
            { label: "Use it with AI apps", help: "Claude, ChatGPT and more", href: "/mcp", icon: "ai" },
            { label: "Why it's free", help: "The story behind Tab", href: "/blog/why-tab", icon: "free" },
            { label: "Export your data", help: "Everything, whenever you like", href: "/guides/export-your-data", icon: "export" },
            { label: "API", help: "Build on Tab", href: "/docs/api", icon: "api" },
          ],
        },
      ],
    },
    { label: "Compare", featured, sections: [{ items: comparisons }] },
    {
      label: "Guides",
      // The Splitwise guides are on /guides and linked from the comparisons, so the menu stays about Tab.
      sections: [section("tabit"), section("splitting")],
      all: { label: "All guides", href: "/guides" },
    },
    {
      label: "Tools",
      sections: [
        {
          items: [
            ...allTools.map(({ name, short, path }, i) => ({ label: name, help: short, href: path, icon: toolIcons[i] })),
            ...section("splitting")
              .items.filter(({ href }) => href === `/${agreement}`)
              .map((item) => ({ ...item, icon: "document" as const })),
          ],
        },
      ],
      all: { label: "All tools", href: "/tools" },
    },
  ];
}

const linksTo = (menu: NavMenu, path: string) =>
  [menu.featured, ...menu.sections.flatMap(({ items }) => items)].some((item) => item?.href === path);

/** The menu a page belongs to. A page listed in two menus counts for the first. */
export const currentMenu = (menus: NavMenu[], path: string) =>
  menus.find((menu) => linksTo(menu, path)) ??
  menus.find(({ all }) => all && path === all.href) ??
  (path.startsWith("/docs/") ? menus[0] : undefined) ??
  (path.startsWith("/guides/") ? menus.find(({ all }) => all?.href === "/guides") : undefined);
