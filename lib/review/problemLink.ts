import type { getOpenProblemsForLinking } from '../db'

export type ProblemForLink = Awaited<ReturnType<typeof getOpenProblemsForLinking>>[number]

export function orderProblemsForLink(
  problems: ProblemForLink[],
  selectedCropTypeId?: string | null,
): ProblemForLink[] {
  if (selectedCropTypeId == null) return [...problems]

  const matches: ProblemForLink[] = []
  const others: ProblemForLink[] = []
  for (const problem of problems) {
    if (problem.resolvedCropTypeId === selectedCropTypeId) matches.push(problem)
    else others.push(problem)
  }
  return matches.concat(others)
}
