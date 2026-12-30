import { deployFactory } from "@/app/factory/actions";
import { pipelineStatusLabel } from "@/lib/factory/pipeline";
import type { BoardCard, BoardPullPipeline, FactoryColumn, PipelineStatus } from "@/lib/factory/types";

const COLUMNS: Array<{ id: FactoryColumn; title: string }> = [
  { id: "take", title: "Take" },
  { id: "in-progress", title: "In Progress" },
  { id: "review", title: "Review" },
  { id: "qa", title: "QA" },
  { id: "ready-to-deploy", title: "Ready to deploy" },
  { id: "done", title: "Done" },
];

const STATE_LABEL: Record<BoardCard["state"], string> = {
  take: "Take",
  "spec-writing": "Spec writing",
  "spec-review": "Spec review",
  coding: "Coding",
  "code-review": "Code review",
  "addressing-review": "Addressing review",
  qa: "QA",
  "qa-failed": "Fixing QA",
  "ready-to-deploy": "Ready to deploy",
  deployed: "Deployed",
};

const STATUS_CLASS: Record<PipelineStatus, string> = {
  running: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200",
  passed: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200",
  failed: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200",
};

function PipelineRow({ pull }: { pull: BoardPullPipeline }) {
  return (
    <div className="mt-3 rounded-lg border border-zinc-200 p-2 dark:border-zinc-800">
      <a className="text-xs font-medium hover:underline" href={pull.url} target="_blank" rel="noreferrer">
        {pull.label}
      </a>
      <dl className="mt-2 grid grid-cols-2 gap-2 text-xs">
        <div>
          <dt className="text-zinc-500">Lint</dt>
          <dd>
            <span className={`mt-1 inline-flex rounded-full px-2 py-0.5 ${STATUS_CLASS[pull.lint]}`}>
              {pipelineStatusLabel(pull.lint)}
            </span>
          </dd>
        </div>
        <div>
          <dt className="text-zinc-500">Unit tests</dt>
          <dd>
            <span
              className={`mt-1 inline-flex rounded-full px-2 py-0.5 ${STATUS_CLASS[pull.unitTests]}`}
            >
              {pipelineStatusLabel(pull.unitTests)}
            </span>
          </dd>
        </div>
      </dl>
    </div>
  );
}

function Card({ card }: { card: BoardCard }) {
  return (
    <article className="rounded-xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-950">
      <div className="flex items-start justify-between gap-3">
        <a className="font-medium hover:underline" href={card.url} target="_blank" rel="noreferrer">
          #{card.number} {card.title}
        </a>
      </div>
      <p className="mt-2 text-xs uppercase tracking-wide text-zinc-500">{STATE_LABEL[card.state]}</p>
      <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">{card.role}</p>
      {card.model ? (
        <p className="mt-1 text-xs text-zinc-500">Model: {card.model}</p>
      ) : null}
      <div className="mt-3 flex flex-wrap gap-2 text-xs">
        {card.agentUrl ? (
          <a className="rounded-full bg-zinc-100 px-2 py-1 dark:bg-zinc-900" href={card.agentUrl}>
            Agent
          </a>
        ) : null}
      </div>
      {card.specPr ? <PipelineRow pull={card.specPr} /> : null}
      {card.implPr ? <PipelineRow pull={card.implPr} /> : null}
      {card.state === "ready-to-deploy" ? (
        <form action={deployFactory} className="mt-4">
          <button
            className="w-full rounded-lg bg-zinc-950 px-3 py-2 text-sm font-medium text-white dark:bg-zinc-100 dark:text-zinc-950"
            type="submit"
          >
            Deploy to Vercel
          </button>
          <p className="mt-2 text-xs text-zinc-500">
            Starts the manual Deploy Vercel workflow. Production does not deploy on merge.
          </p>
        </form>
      ) : null}
    </article>
  );
}

export function FactoryBoard({
  cards,
  repo,
  error,
}: {
  cards: BoardCard[];
  repo: string;
  error?: string;
}) {
  return (
    <div className="flex min-h-full flex-col">
      <header className="border-b border-zinc-200 px-6 py-5 dark:border-zinc-800">
        <p className="text-xs uppercase tracking-[0.2em] text-zinc-500">Software factory</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">Task board</h1>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">{repo}</p>
        {error ? <p className="mt-3 text-sm text-amber-700 dark:text-amber-400">{error}</p> : null}
      </header>
      <div className="flex flex-1 gap-4 overflow-x-auto p-6">
        {COLUMNS.map((column) => {
          const columnCards = cards.filter((card) => card.column === column.id);
          return (
            <section
              key={column.id}
              className="flex w-72 shrink-0 flex-col rounded-2xl bg-zinc-100 p-3 dark:bg-zinc-900"
            >
              <div className="mb-3 flex items-center justify-between px-1">
                <h2 className="text-sm font-semibold">{column.title}</h2>
                <span className="text-xs text-zinc-500">{columnCards.length}</span>
              </div>
              <div className="flex flex-col gap-3">
                {columnCards.length === 0 ? (
                  <p className="px-1 text-sm text-zinc-500">No tasks</p>
                ) : (
                  columnCards.map((card) => <Card key={card.number} card={card} />)
                )}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
