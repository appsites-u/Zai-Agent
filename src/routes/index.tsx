import { createFileRoute } from "@tanstack/react-router";
import { AuthPage } from "@/components/workspace/auth";
export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Zai Agent — App Sites workspace" },
      {
        name: "description",
        content:
          "App Sites internal AI agent command center. Sign in to manage your team, projects and tasks.",
      },
      { property: "og:title", content: "Zai Agent — App Sites workspace" },
      {
        property: "og:description",
        content: "The private command center for App Sites intelligence operations.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthPage,
});
