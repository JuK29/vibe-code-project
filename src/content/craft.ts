import type { Task } from '../types'

/** Repeatable tasks where the subject comes from your own week. */
export const craft: Task[] = [
  {
    id: 'craft-teach-back',
    track: 'craft',
    mode: 'explain',
    level: 1,
    minutes: 20,
    freeTopic: 'A concept you met this week, e.g. "connection pooling"',
    title: 'Teach-back',
    prompt: `Pick one concept you ran into this week and only half understood, perhaps something an agent explained or used and you nodded along to.

Explain it from scratch, as if to a sharp colleague from another team. No looking anything up. When you reach the edge of what you know, do not paper over it: write down exactly what you are unsure of.`,
    rubric: [
      'States in plain words what the thing is, in a sentence or two, without leaning on jargon that itself needs explaining.',
      'Explains the problem it exists to solve: what you would have to do, or what would go wrong, without it.',
      'Explains the mechanism one level down: how it works, not only what it does.',
      'Gives a concrete example with specifics (numbers, a named scenario), not a restatement of the definition.',
      'Says where it breaks down, what it costs, or when you would not use it.',
      'Marks the edge of understanding honestly: lists specific open questions to look up afterwards.',
    ],
    reference: `There is no model answer for a topic you chose. Use this instead.

**The test of an explanation** is whether the reader could now predict something they could not before: what happens if the setting is doubled, why the failure shows up at night, which of two designs is slower.

**Signs you understood it.** You could give the example without the definition. You could say what it is not, and what people confuse it with. You could name its cost.

**Signs you did not.** Sentences that would be equally true of something else. A definition that reuses the term. "It handles", "it manages", "it ensures" with no mechanism. An example that is the definition with nouns filled in.

**Afterwards.** Look up each open question you listed, from a primary source if you can (the RFC, the paper, the documentation), and add a line to your takeaway. The gaps you wrote down are the most valuable output of the session.`,
  },
  {
    id: 'craft-defend-pr',
    track: 'craft',
    mode: 'critique',
    level: 2,
    minutes: 20,
    freeTopic: 'A change you approved, e.g. "the retry logic in the sync worker"',
    title: 'Defend what you approved',
    prompt: `Think of a change you approved or merged recently that was mostly written by an agent. From memory, without opening it:

- What does it do, and how?
- Why is this approach the right one? What is the strongest alternative, and why did it lose?
- What is the riskiest part?
- How would you find out in production that it is wrong?
- What did you not actually check before approving?`,
    rubric: [
      'Describes what the change does and how, at the level of mechanism, specifically enough that a teammate could find the relevant code.',
      'Gives a reason the approach is right that is tied to this system\'s constraints, not a generic virtue.',
      'Names a real alternative and a concrete reason it is worse here.',
      'Identifies the riskiest part: a failure mode, an assumption, or an input the change handles least well.',
      'States how a defect would show up in production and which signal (metric, log, alert, user report) would reveal it.',
      'Is honest about what was taken on trust, and lists what to go back and verify.',
    ],
    reference: `There is no model answer; the change is yours. What matters is the gap between what you could write and what you approved.

**If this was easy,** your review was real: you held a model of the change in your head and could reconstruct it.

**If it was hard,** notice where it got hard. Could you say what it does but not how? Then you reviewed the description, not the code. Could you say how but not why this way? Then no alternative was considered, by you or perhaps by anyone. Could you not name the riskiest part? Then the review did not include asking what could go wrong.

**The last question is the important one.** "What did I not check?" usually has a specific answer: the error path, the migration, behaviour under concurrency, the test that asserts the wrong thing. Go and check that now, while you remember.

**A habit worth taking from this.** Before approving, write two sentences in the review: what could go wrong, and how we would know. If you cannot, you are not ready to approve.`,
  },
  {
    id: 'craft-decision',
    track: 'craft',
    mode: 'decide',
    level: 2,
    minutes: 25,
    freeTopic: 'A decision in flight, e.g. "whether to split the billing service"',
    title: 'Write the decision down',
    prompt: `Pick a technical decision that is open, or was made recently, on your team: ideally one where the reasoning lives in a chat thread or in an agent's summary rather than in anyone's head.

Write the decision record yourself: the context and constraints, the options seriously considered, the decision, what gets worse because of it, and what evidence would make you change your mind.`,
    rubric: [
      'Sets out the context so that someone outside the team understands why a decision is needed now, including the constraints that actually bind (time, people, existing systems, money).',
      'Presents at least two options fairly, each with its real advantage, including the option of doing nothing.',
      'States the decision in one unambiguous sentence.',
      'Gives reasons that connect the decision to the stated constraints, not general best practice.',
      'Names the downsides being accepted: what becomes harder, slower or more expensive.',
      'Says what observable evidence would trigger revisiting it, and when it will be looked at again.',
    ],
    reference: `There is no model answer for your decision. Judge the record by whether it would survive a sceptical reader six months from now.

**A decision record is good when** a new team member can read it and not ask "why didn't you just...?", because the option they have in mind is there with the reason it lost; and when the downsides listed are ones that will really be felt.

**Warning signs.** Only one option is described in detail. The rejected options have no advantages. The reasons would apply to any team anywhere ("more scalable", "more maintainable", "industry standard"). No cost is admitted. There is no condition under which you would change course, which usually means the decision was not really examined.

**Doing nothing** is always an option and often the strongest competitor. If you cannot say what happens in six months if nothing changes, the context section is not finished.

**Afterwards.** If writing this exposed that the decision is shakier than the thread suggested, that is the session working. Take the open question back to the team.`,
  },
]
