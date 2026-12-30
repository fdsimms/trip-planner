// Which address on the site each link that opens the app is.

/** The site's own pages, which are all in the part after the #: a trip, someone's own link, the group's and the one in a sign-in email. */
const PAGE = /^#\/(t|p|g|in)\/[\w-]+(\/[\w-]+)*\/?$/;

/** "https://wanderment.../#/p/abc" and "wanderment://p/abc" are both "/#/p/abc". Null for anything that isn't a page here, which opens the app where it was. */
export function pageOf(url: string | null | undefined, web: string): string | null {
  if (!url) return null;
  const at = url.startsWith("wanderment://") ? `#/${url.slice("wanderment://".length).replace(/^\/+/, "")}` : url.startsWith(`${web}/#`) ? url.slice(web.length + 1) : "";
  return PAGE.test(at) ? `/${at}` : null;
}
