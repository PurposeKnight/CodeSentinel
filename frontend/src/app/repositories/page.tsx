import RepositoryWorkspace from "@/components/RepositoryWorkspace";
import { serverApi } from "@/lib/server-api";
import type { Repository } from "@/lib/types";
export default async function RepositoriesPage() {
  return (
    <RepositoryWorkspace
      initialRepos={await serverApi<Repository[]>("/repositories")}
    />
  );
}
