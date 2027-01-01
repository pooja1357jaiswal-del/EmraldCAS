"use client";

import { useState } from "react";
import { CheckCircle2, Circle } from "lucide-react";
import {
  toggleOnboardingTaskAction,
  updateOnboardingStageAction,
} from "@/app/(dashboard)/finance-actions";
import { Badge } from "@/components/ui/badge";
import { ONBOARDING_STAGES } from "@/lib/finance/types";

type ProjectRow = {
  id: string;
  name: string;
  client_id: string;
  current_stage: string;
  target_completion_date: string | null;
};

type TaskRow = {
  id: string;
  project_id: string;
  title: string;
  priority: string;
  status: string;
};

export function OnboardingWorkspace({
  projects,
  tasks,
}: {
  projects: ProjectRow[];
  tasks: TaskRow[];
}) {
  const [feedback, setFeedback] = useState<string | null>(null);

  if (projects.length === 0) {
    return (
      <div className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">
        No onboarding projects yet. Converting a Closed Won deal on /clients automatically seeds a business-unit checklist.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {feedback ? (
        <div className="rounded-lg border bg-card px-4 py-2 text-xs">{feedback}</div>
      ) : null}

      {projects.map((project) => {
        const projectTasks = tasks.filter((t) => t.project_id === project.id);
        const completedCount = projectTasks.filter((t) => t.status === "completed").length;
        const pct =
          projectTasks.length > 0
            ? Math.round((completedCount / projectTasks.length) * 100)
            : 0;

        return (
          <div key={project.id} className="space-y-3 rounded-xl border bg-card/80 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold">{project.name}</h2>
                <p className="text-xs text-muted-foreground">
                  {completedCount}/{projectTasks.length} tasks completed ({pct}%)
                </p>
              </div>
              <select
                value={project.current_stage}
                onChange={async (e) => {
                  const res = await updateOnboardingStageAction(project.id, e.target.value);
                  setFeedback(res.error ?? res.success ?? null);
                }}
                className="h-8 rounded-md border bg-background px-2 text-xs"
              >
                {ONBOARDING_STAGES.map((s) => (
                  <option key={s.value} value={s.value}>
                    Stage: {s.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid gap-2 sm:grid-cols-2">
              {projectTasks.map((task) => {
                const done = task.status === "completed";
                return (
                  <button
                    key={task.id}
                    type="button"
                    onClick={async () => {
                      const res = await toggleOnboardingTaskAction(
                        task.id,
                        done ? "todo" : "completed",
                      );
                      setFeedback(res.error ?? res.success ?? null);
                    }}
                    className="flex items-center justify-between rounded-lg border px-3 py-2 text-left text-xs hover:bg-muted/40"
                  >
                    <span className="flex items-center gap-2">
                      {done ? (
                        <CheckCircle2 className="h-4 w-4 text-primary" />
                      ) : (
                        <Circle className="h-4 w-4 text-muted-foreground" />
                      )}
                      <span className={done ? "line-through text-muted-foreground" : ""}>
                        {task.title}
                      </span>
                    </span>
                    <Badge variant="outline" className="text-[10px] capitalize">
                      {task.priority}
                    </Badge>
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
