import type { NavIconName } from "./NavIcons";

export interface NavItem {
  label: string;
  href: string;
  icon: NavIconName;
  exact?: boolean;
}

export const STUDENT_NAV_ITEMS: readonly NavItem[] = [
  { label: "Home", href: "/home", icon: "home" },
  { label: "Notes", href: "/notes", icon: "notes" },
  { label: "Exams", href: "/exams", icon: "exams" },
  { label: "Marks", href: "/marks", icon: "marks" },
  { label: "Account", href: "/account", icon: "account" },
];

export const ADMIN_NAV_ITEMS: readonly NavItem[] = [
  { label: "Dashboard", href: "/admin", icon: "dashboard", exact: true },
  { label: "Students", href: "/admin/students", icon: "students" },
  { label: "Classes", href: "/admin/classes", icon: "classes" },
  { label: "Notes", href: "/admin/notes", icon: "notes" },
  { label: "Exams", href: "/admin/exams", icon: "exams" },
  { label: "Marks", href: "/admin/marks", icon: "marks" },
  { label: "Analytics", href: "/admin/analytics", icon: "analytics" },
  { label: "Activity", href: "/admin/activity", icon: "activity" },
];

export const ASSISTANT_NAV_ITEMS: readonly NavItem[] = [
  { label: "Notes", href: "/admin/notes", icon: "notes" },
  { label: "Exams", href: "/admin/exams", icon: "exams" },
  { label: "Marks", href: "/admin/marks", icon: "marks" },
];

export function isNavItemActive(pathname: string, item: NavItem): boolean {
  if (item.exact) {
    return pathname === item.href;
  }
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}
