import { createFileRoute } from "@tanstack/react-router";
import { openWorkQuery } from "@/queries/dashboard";
import { GithubOverview } from "@/components/GithubOverview";

export const Route = createFileRoute("/github/")({
  // Started, not awaited: a live GitHub sweep can take tens of seconds when
  // the server has no copy yet, and the view has its own placeholder.
  loader: ({ context }) => {
    void context.queryClient.prefetchQuery(openWorkQuery);
  },
  component: () => <GithubOverview filters={Route.useSearch()} />,
});
