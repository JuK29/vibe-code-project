# Momentum

A practice app for engineers who spend their days reviewing what agents produce and want to keep their own judgement in shape. It hands you a task, you solve it **without AI**, and then you get feedback.

The tasks are about the things that still need a human who understands them: system design, networking, distributed systems, data and storage, reliability. No code katas.

## How a session works

1. **You get a task.** One of six kinds:
   - **Design** a system from requirements to trade-offs
   - **Explain** a mechanism from scratch
   - **Critique** a confident, plausible proposal (often written in the voice of an agent) and find what is wrong with it
   - **Estimate** with back-of-the-envelope numbers
   - **Diagnose** an incident from its symptoms
   - **Decide** and write the decision record
2. **You write the answer yourself.** A timer, an empty page, pasting switched off.
3. **You commit to a gut feeling** about how it went, before seeing anything.
4. **You grade yourself** point by point against what a strong answer contains, then read the reference notes.
5. **Optionally, an AI reviewer gives a second opinion**: gaps, errors, and a follow-up question. It does not rewrite your answer.
6. **The task comes back**: in days if it went badly, in weeks if it went well.

Three tasks in the "Your own work" track are repeatable and take their subject from your week: teach back a concept you half understood, defend a change you approved, write down a decision.

## What it tracks

- **Momentum**: each session adds 5 to 15 points depending on how it went; the total halves for every week you stay away.
- **Weekly goal and streak**: sessions per week against a target you set.
- **Judgement check**: the gap between your gut feeling before the reveal and your score after it.
- **Ground covered**: per track, how much you have attempted and how well.
- **Journal**: everything you wrote, exportable as Markdown.

## Running it

```sh
npm install
npm run dev      # http://localhost:5173
npm test
npm run build    # static site in dist/
```

It is a static site with no backend. All data lives in the browser's local storage; use **Settings → Export backup** to keep a copy or move devices.

Pushing to `main` deploys to GitHub Pages through `.github/workflows/deploy.yml`, once Pages is enabled for the repository with "GitHub Actions" as the source.

## AI reviewer (optional)

Add an Anthropic API key in Settings to get reviews and to have new tasks written when you run out. The key is stored in your browser and sent directly to `api.anthropic.com`. Because any script running on the page's origin could read it, use a key with a spend limit.

Without a key, **Copy review prompt** puts the same review brief on your clipboard to paste into any assistant.

## Adding tasks

Tasks are plain objects in `src/content/`, one file per track. Each has a prompt, a rubric of five to seven points, and reference notes. `src/lib/schedule.ts` holds the logic for what comes next, review spacing and momentum, with tests beside it.
