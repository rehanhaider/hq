import { Fragment } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Link,
  useLocation,
  useMatches,
  type LinkProps,
} from "@tanstack/react-router";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import {
  pagePath,
  trailFromMatches,
  type Crumb,
} from "@/lib/breadcrumbs";
import { displayPageTitle } from "@/lib/content";
import { pagesQuery } from "@/queries/content";

/** The crumbs and sibling views for the current location. */
function useTrail() {
  const matches = useMatches();
  const { pathname } = useLocation();
  const trail = trailFromMatches(matches, pathname);
  // The selected Content page is a search parameter rather than a route, so its
  // own hierarchy is read from the page tree instead of the matched routes.
  const content = matches.find((match) => match.routeId === "/content/");
  const search = (content?.search ?? {}) as Record<string, unknown>;
  const pageId = search.page as string | undefined;
  const pages = useQuery({ ...pagesQuery(), enabled: Boolean(pageId) });
  const crumbs: Crumb[] = [...trail.crumbs];
  if (pageId)
    crumbs.push(
      ...pagePath(pages.data ?? [], pageId).map((page) => ({
        label: displayPageTitle(page.title),
        to: "/content",
        search: { ...search, page: page.id },
      })),
    );
  return { ...trail, crumbs };
}

function linkProps(target: { to: string; search?: Record<string, unknown> }) {
  return { to: target.to, search: target.search } as LinkProps;
}

export function Breadcrumbs() {
  const { crumbs, views, viewsAt } = useTrail();
  const moduleName = crumbs[viewsAt - 1]?.label;
  if (!moduleName) return <span className="section-title">Home</span>;
  const path = crumbs.slice(viewsAt);
  const wide = moduleName === "GitHub";

  return (
    <>
      <span className={`section-title shrink-0 sm:border-r sm:pr-4 ${wide ? "" : "hidden sm:block"}`}>
        {moduleName}
      </span>
      <nav
        aria-label={`${moduleName} views`}
        className={`flex items-stretch justify-between self-stretch text-xs font-medium sm:flex-none sm:gap-1 sm:text-[0.8125rem] ${wide ? "max-sm:order-last max-sm:w-full" : "min-w-0 flex-1"}`}
      >
        {views.map((view) => (
          <Link
            key={view.to}
            {...linkProps(view)}
            activeOptions={{ exact: true, includeSearch: false }}
            aria-current={view.active ? "page" : undefined}
            className="flex min-h-11 min-w-11 items-center justify-center whitespace-nowrap px-0.5 text-muted-foreground hover:text-foreground focus-visible:-outline-offset-2 aria-[current=page]:font-semibold aria-[current=page]:text-primary aria-[current=page]:shadow-[inset_0_-2px_currentColor] sm:px-2"
          >
            {view.label}
          </Link>
        ))}
      </nav>
      {path.length > 1 && (
        <Breadcrumb className="order-last min-w-0 basis-full overflow-x-auto lg:order-none lg:flex-1 lg:basis-0">
          <BreadcrumbList className="py-0.5">
            {path.map((item, index) => (
              <Fragment key={index}>
                {index > 0 && <BreadcrumbSeparator />}
                <BreadcrumbItem className="min-w-16">
                  {index === path.length - 1 ? (
                    <BreadcrumbPage className="max-w-48 truncate">{item.label}</BreadcrumbPage>
                  ) : (
                    <BreadcrumbLink
                      className="max-w-48 truncate"
                      render={<Link {...linkProps({ ...item, to: item.to! })} />}
                    >
                      {item.label}
                    </BreadcrumbLink>
                  )}
                </BreadcrumbItem>
              </Fragment>
            ))}
          </BreadcrumbList>
        </Breadcrumb>
      )}
    </>
  );
}
