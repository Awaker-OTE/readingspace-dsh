import type { LookupMarkRecord } from './types.ts'

export function isLookupMarkDue(mark: Pick<LookupMarkRecord, 'mastery' | 'nextReviewAt'>, now: number): boolean {
  if (typeof mark.nextReviewAt === 'number' && Number.isFinite(mark.nextReviewAt) && mark.nextReviewAt > 0) {
    return mark.nextReviewAt <= now
  }
  return mark.mastery !== 'mastered'
}
