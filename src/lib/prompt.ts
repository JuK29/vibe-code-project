import type { Attempt, Mode, Task, Track } from '../types'
import { MODES, TRACKS } from '../types'

export const REVIEW_SYSTEM = `You are a staff engineer reviewing a colleague's practice answer. They wrote it from memory, without AI assistance or references, under a time limit. They are deliberately rebuilding their own judgement, so the review must be accurate before it is kind.

How to review:
- Grade against the rubric, but give credit for a correct point made in different words, and for sound ideas the rubric does not list.
- Be specific. Quote or point at the part of the answer you mean. Say what is wrong and why it matters in a real system.
- Call out anything technically incorrect as a misconception, separately from things that are merely missing.
- Do not rewrite the answer for them or give a model solution. Name each gap in a sentence so they can go and close it themselves.
- No praise padding. If the answer is strong, say so in one line and spend the rest on what would make it stronger.
- End with one follow-up question that probes the weakest part of their understanding, the kind a good interviewer would ask next.

Scoring: 0 to 100. 50 means roughly half the substance is there; 70 is a solid answer from a working senior engineer; 90 and up is reserved for answers with real depth and correct trade-off reasoning. A short time limit excuses brevity, not errors.`

export function reviewUserPrompt(task: Task, attempt: Attempt): string {
  const minutes = Math.max(1, Math.round(attempt.durationSec / 60))
  return [
    `Task type: ${MODES[task.mode].name}. Suggested time: ${task.minutes} min. Time taken: ${minutes} min.`,
    `<task>\n${task.title}\n\n${task.prompt}${attempt.topic ? `\n\nTheir chosen subject: ${attempt.topic}` : ''}\n</task>`,
    `<rubric>\n${task.rubric.map((r, i) => `${i + 1}. ${r}`).join('\n')}\n</rubric>`,
    `<reference_notes>\n${task.reference}\n</reference_notes>`,
    `<answer>\n${attempt.answer}\n</answer>`,
    `Return one rubric entry per rubric point, in the same order (${task.rubric.length} entries).`,
  ].join('\n\n')
}

/** For people without an API key: the same review brief, ready to paste into any assistant. */
export function reviewPromptForClipboard(task: Task, attempt: Attempt): string {
  return `${REVIEW_SYSTEM}\n\n${reviewUserPrompt(task, attempt)}\n\nFormat: a score out of 100, a two-sentence verdict, a line per rubric point (covered / partial / missed, with a note), then strengths, gaps, misconceptions, and your follow-up question.`
}

export const GENERATE_SYSTEM = `You write practice tasks for an experienced software engineer who wants to keep their own engineering judgement sharp. Each task is answered in writing, from memory, without AI, and then graded against your rubric.

A good task:
- Is concrete: real numbers, a named scenario, specific symptoms. Never "discuss X".
- Demands reasoning about trade-offs or mechanisms, not recall of trivia or code syntax.
- Fits the time box.
- Has 5 to 7 rubric points. Each is one self-contained sentence stating something a strong answer contains, with the substance in it, so the engineer can grade themselves by reading it.
- Has reference notes of 100 to 200 words giving the reasoning a strong answer would show, including numbers where relevant.

For a critique task, the prompt must contain the flawed proposal itself, written as a plausible, confident design note or PR description with several real flaws of differing severity; quote it with "> " at the start of each line. For a diagnose task, give symptoms and data, not the cause.

The prompt may use light markdown only: paragraphs, "- " lists, "> " quotes, **bold** and \`code\`.`

export function generateUserPrompt(track: Track, mode: Mode, existingTitles: string[]): string {
  const t = TRACKS.find((x) => x.id === track)!
  return `Write one new task.\n\nTrack: ${t.name} (${t.blurb})\nType: ${MODES[mode].name}\n\nIt must not overlap with these existing tasks:\n${existingTitles.map((x) => `- ${x}`).join('\n')}`
}
