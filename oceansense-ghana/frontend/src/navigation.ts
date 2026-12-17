export const TAB_TO_PATH: Record<string, string> = {
  dashboard: "/",
  locations: "/map",
  report: "/report",
  community: "/community",
  ourwork: "/our-work",
  analysis: "/analysis",
  education: "/learn",
  observations: "/observations",
  telemetry: "/telemetry",
  admin: "/admin",
  auth: "/signin",
};

const PATH_TO_TAB = Object.fromEntries(
  Object.entries(TAB_TO_PATH).map(([tab, path]) => [path, tab])
) as Record<string, string>;

export function getTabFromPath(pathname: string): string | null {
  const cleanPath = pathname.replace(/\/+$/, "") || "/";
  return PATH_TO_TAB[cleanPath] ?? null;
}
