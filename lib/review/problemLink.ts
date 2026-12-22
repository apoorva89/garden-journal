import type { CropEvent } from '../db'

export type ProblemForLink = CropEvent & { resolvedCropTypeId: string | null }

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
