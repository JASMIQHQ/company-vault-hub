import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, Compass, FileStack } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";

type Props = {
  tenderId: string;
  organizationId: string;
  companyId: string;
};

function scoreLabel(score: number | null) {
  if (score === null || !Number.isFinite(score)) return "Similarity not scored";
  const percentage = score <= 1 ? score * 100 : score;
  return `${Math.round(Math.max(0, Math.min(100, percentage)))}% similar`;
}

export function SimilarTenderIntelligence({ tenderId, organizationId, companyId }: Props) {
  const query = useQuery({
    queryKey: ["similar-tenders", organizationId, companyId, tenderId],
    enabled: Boolean(tenderId && organizationId && companyId),
    queryFn: async () => {
      const { data: similarityRows, error: similarityError } = await supabase
        .from("tender_similarity")
        .select("similar_tender_id, similarity_score")
        .eq("tender_id", tenderId)
        .order("similarity_score", { ascending: false, nullsFirst: false })
        .limit(10);
      if (similarityError) throw similarityError;

      const rows = similarityRows ?? [];
      const ids = [...new Set(rows.map((row) => row.similar_tender_id))].filter(
        (id) => id !== tenderId,
      );
      if (ids.length === 0) return [];

      const { data: tenders, error: tendersError } = await supabase
        .from("tenders")
        .select(
          "id, title, procuring_entity, reference_number, industry, submission_deadline, analysis_status",
        )
        .eq("organization_id", organizationId)
        .eq("company_id", companyId)
        .in("id", ids);
      if (tendersError) throw tendersError;

      const tenderById = new Map((tenders ?? []).map((tender) => [tender.id, tender]));
      return rows
        .map((row) => ({
          tender: tenderById.get(row.similar_tender_id),
          score: row.similarity_score,
        }))
        .filter((item): item is { tender: NonNullable<typeof item.tender>; score: number | null } =>
          Boolean(item.tender),
        );
    },
  });

  return (
    <section className="glass-panel mt-5 overflow-hidden rounded-2xl">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/50 p-5 sm:p-6">
        <div>
          <div className="flex items-center gap-2">
            <Compass className="size-5 text-primary" />
            <h2 className="text-lg font-semibold">Similar tender intelligence</h2>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Previously recorded tenders in this company workspace with stored similarity scores.
          </p>
        </div>
        <Badge variant="outline" className="rounded-full">
          Internal records
        </Badge>
      </div>

      {query.isPending ? (
        <div className="p-8 text-sm text-muted-foreground">Checking related tender records…</div>
      ) : query.error ? (
        <div className="p-8 text-sm text-destructive">
          Similar tenders could not be loaded: {(query.error as Error).message}
        </div>
      ) : query.data.length === 0 ? (
        <div className="p-8 text-center">
          <FileStack className="mx-auto size-7 text-muted-foreground" />
          <p className="mt-3 text-sm font-medium">No similar tender records found</p>
          <p className="mt-1 text-xs text-muted-foreground">
            This section appears when JASMIQ has stored a similarity relationship with another
            tender in this workspace.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-border/50">
          {query.data.map(({ tender, score }) => (
            <article
              key={tender.id}
              className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline" className="rounded-full">
                    {scoreLabel(score)}
                  </Badge>
                  {tender.industry ? (
                    <Badge variant="outline" className="rounded-full">
                      {tender.industry}
                    </Badge>
                  ) : null}
                  {tender.analysis_status ? (
                    <span className="text-xs capitalize text-muted-foreground">
                      {tender.analysis_status.replaceAll("_", " ")}
                    </span>
                  ) : null}
                </div>
                <h3 className="mt-2 text-sm font-semibold">{tender.title}</h3>
                <p className="mt-1 text-xs text-muted-foreground">
                  {[tender.procuring_entity, tender.reference_number].filter(Boolean).join(" · ") ||
                    "Procuring entity and reference not recorded"}
                </p>
                {tender.submission_deadline ? (
                  <p className="mt-1 text-xs text-muted-foreground">
                    Closing: {new Date(tender.submission_deadline).toLocaleString("en-NG")}
                  </p>
                ) : null}
              </div>
              <Button asChild variant="outline" size="sm" className="shrink-0 rounded-xl">
                <Link to="/tenders/$tenderId" params={{ tenderId: tender.id }}>
                  Open tender <ArrowUpRight className="ml-1.5 size-4" />
                </Link>
              </Button>
            </article>
          ))}
        </div>
      )}
      <div className="border-t border-border/50 bg-muted/10 px-5 py-3 text-xs text-muted-foreground">
        Similarity is a discovery aid, not an eligibility decision or a guarantee of qualification.
        Review each tender's original requirements and deadline.
      </div>
    </section>
  );
}
