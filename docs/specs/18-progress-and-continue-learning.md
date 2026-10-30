# Spec 18: Assigned lessons, progress and continue learning

When a lesson or learning path enters a child's plan, Rootnest creates that child's ordered **assignments**: one for a lesson, and one per lesson for a path, in the path's order. Progress belongs to each assignment, so marking something done for one child, plan or path never marks it done anywhere else.

## Behaviour

- **Creating assignments.** The database creates them when an entry is added, so they always exist and are always in order. Path assignments keep their step number and the exact lesson version they came from.
- **Mark done.** Records a completion (when, and with which lesson version). Undo is offered straight away and removes that completion.
- **Do it again.** Reopens a finished assignment without losing its history, which then reads "Done twice · last on 3 Nov".
- **Not a test.** Wording never says mastered, passed or scored: "Marking a lesson done records that you did it together. It isn't a test."
- **Next lesson.** In the active plan, the next lesson is the first assignment, in plan order then step order, that is not done and can still be opened. Unavailable lessons are skipped and labelled.
- **Progress.** The plan board shows each item's progress (for example "2 of 5 done") and per-lesson Mark done, Undo and Do it again.
- **Removing an item that has progress** asks first, because its progress is deleted with it.
- **Continue learning on the home page.** A signed-in parent with children sees a calm card per child: the next lesson with **Open lesson** and **Mark done**, progress in words, and a link to the plan. A child whose plan is empty or finished gets a gentle prompt to add something. Visitors and parents without children still go straight to Explore.
- **No streaks or pressure.** No streaks, badges, timers, scores or nudges.

## Privacy and permissions

- **Child data.** Assignments and completions are child data. Only the parent account can read them; reviewers cannot.
- **Who can change progress.** Completions can only be added or removed by the parent for their own children's assignments. Assignments themselves change only through database functions that check ownership.
- **Deletion and export.** Deleting an entry, plan, child or account deletes the matching assignments and completions. The account download includes them.
- **Counts.** The daily totals count "lesson marked done" with nothing else.

## Accessibility

Every action is a labelled button, and state changes are announced in a polite live region. "Done" uses text and an icon, not colour alone.

## Out of scope

Recommendations (Spec 27), sharing progress, child logins and reports.
