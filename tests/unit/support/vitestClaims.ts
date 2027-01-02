import { relative } from "node:path";
import { createVitest } from "vitest/node";

export type Claims = Map<string, string[]>;

export async function projectsClaimingTestFiles(root: string): Promise<Claims> {
  const vitest = await createVitest({ root, watch: false, reporters: [] });
  try {
    const claims: Claims = new Map();
    for (const specification of await vitest.globTestSpecifications()) {
      const file = relative(root, specification.moduleId).replaceAll("\\", "/");
      claims.set(file, [...(claims.get(file) ?? []), specification.project.name]);
    }
    return claims;
  } finally {
    await vitest.close();
  }
}
