import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/legal")({
  head: () => ({
    meta: [
      { title: "Legal information | JASMIQ Procurement AI" },
      {
        name: "description",
        content: "Draft terms, privacy information and procurement AI disclaimer for JASMIQ.",
      },
    ],
  }),
  component: LegalPage,
});

function LegalSection({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-24 border-b border-border/60 py-8 last:border-0">
      <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
      <div className="mt-4 space-y-3 text-sm leading-7 text-muted-foreground">{children}</div>
    </section>
  );
}

function LegalPage() {
  return (
    <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-14">
      <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm">
        <p className="font-semibold text-foreground">Draft for legal review — not yet effective</p>
        <p className="mt-1 text-muted-foreground">
          These documents are a working draft. The operator’s full legal name, registered address,
          privacy contact, retention schedule, service-provider disclosures and final liability
          terms must be completed and reviewed by qualified Nigerian counsel before these terms are
          published as binding documents or users are asked to accept them.
        </p>
      </div>

      <header className="mt-8">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">
          JASMIQ Procurement AI
        </p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight">Legal information</h1>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">
          These draft notices explain the proposed rules for using JASMIQ, how personal and company
          information should be handled, and the limits of procurement and AI-assisted outputs.
        </p>
      </header>

      <nav aria-label="Legal sections" className="mt-6 flex flex-wrap gap-2 text-sm">
        <a className="rounded-full border px-3 py-1.5 hover:bg-muted" href="#terms">
          Terms of Service
        </a>
        <a className="rounded-full border px-3 py-1.5 hover:bg-muted" href="#privacy">
          Privacy Notice
        </a>
        <a className="rounded-full border px-3 py-1.5 hover:bg-muted" href="#disclaimer">
          AI & Procurement Disclaimer
        </a>
      </nav>

      <LegalSection id="terms" title="Terms of Service">
        <p>
          <strong className="text-foreground">1. The service.</strong> JASMIQ provides digital tools
          for organizing company evidence, reviewing tender documents, tracking procurement work and
          supporting bid preparation. Features may change, be unavailable or be withdrawn as the
          service is developed.
        </p>
        <p>
          <strong className="text-foreground">2. Authorized use and account security.</strong> You
          must provide accurate account information, keep credentials confidential and promptly
          report suspected unauthorized access. You may use only workspaces and company records you
          are authorized to access. You are responsible for activity performed through your account,
          subject to applicable law.
        </p>
        <p>
          <strong className="text-foreground">3. Your content and authority.</strong> You retain
          your rights in documents and information you upload. You confirm that you have the
          necessary rights, permissions and lawful basis to upload, process and share that content,
          including personal data and confidential third-party information. Do not upload material
          unlawfully or beyond your authority.
        </p>
        <p>
          <strong className="text-foreground">4. Acceptable use.</strong> You must not misuse the
          service, attempt to access another organization’s data, interfere with security controls,
          upload malicious content, misrepresent evidence, or use JASMIQ to facilitate fraud,
          corruption, collusion or other unlawful conduct.
        </p>
        <p>
          <strong className="text-foreground">5. Your decisions and submissions.</strong> You remain
          responsible for reviewing source documents, confirming facts, obtaining professional
          advice, securing internal approvals and ensuring that every bid or submission is accurate,
          complete, authorized and delivered on time. JASMIQ does not submit a tender or bind your
          organization unless a separately documented feature expressly says so and you complete its
          required authorization steps.
        </p>
        <p>
          <strong className="text-foreground">6. Intellectual property.</strong> The service,
          software, interface, branding and associated materials are protected by applicable
          intellectual-property laws. These terms grant a limited, non-exclusive, revocable right to
          use the service for your authorized internal business purposes. They do not transfer
          ownership of the platform.
        </p>
        <p>
          <strong className="text-foreground">7. Suspension and termination.</strong> Access may be
          restricted where reasonably necessary to protect users, investigate suspected misuse,
          comply with law or address a material breach. Any suspension or termination process,
          data-export period and deletion schedule must be set out in the final published terms.
        </p>
        <p>
          <strong className="text-foreground">8. Warranties and liability.</strong> To the maximum
          extent permitted by applicable law, the service is provided subject to its documented
          availability and limitations. Nothing in these terms excludes liability that cannot
          lawfully be excluded, including applicable statutory rights, fraud or deliberate
          misconduct. Any liability cap, indemnity, exclusions for indirect loss and allocation of
          risk must be finalized by Nigerian counsel and stated clearly before acceptance.
        </p>
        <p>
          <strong className="text-foreground">9. Governing law.</strong> These draft terms are
          intended to be governed by the laws of the Federal Republic of Nigeria, with the
          appropriate courts in Nigeria having jurisdiction, subject to legal review and any
          mandatory applicable law.
        </p>
      </LegalSection>

      <LegalSection id="privacy" title="Privacy Notice">
        <p>
          <strong className="text-foreground">1. Data controller details must be completed.</strong>{" "}
          Before publication, this notice must identify the legal entity operating JASMIQ, its
          registered address, its privacy contact and, where applicable, its Data Protection
          Officer. Those details are intentionally not invented in this draft.
        </p>
        <p>
          <strong className="text-foreground">2. Information that may be processed.</strong>{" "}
          Depending on the features you use, JASMIQ may process account and contact details,
          organization and membership records, uploaded tender and company documents, extracted
          document text, verification and audit events, procurement tasks, bid outcomes, support
          requests, device and security logs, and information you provide in the service.
        </p>
        <p>
          <strong className="text-foreground">3. Purposes and lawful basis.</strong> Data may be
          used to provide and secure the service, manage company workspaces, process documents at
          your direction, maintain auditability, provide support, prevent misuse and meet legal
          obligations. The final notice must map each purpose to its applicable lawful basis under
          the Nigeria Data Protection Act 2023 and explain any consent-based processing.
        </p>
        <p>
          <strong className="text-foreground">4. Sharing and service providers.</strong> Information
          may be processed by hosting, database, storage, authentication, communications and support
          providers strictly as needed to operate the service. The final notice must name or
          appropriately describe relevant recipients, document processor arrangements, and explain
          any international transfers and safeguards.
        </p>
        <p>
          <strong className="text-foreground">5. Security and retention.</strong> Reasonable
          technical and organizational safeguards should protect information, including access
          controls, tenant separation, audit logging and secure transmission. No system can promise
          absolute security. A specific retention and deletion schedule, backup lifecycle and
          incident-notification process must be published before launch.
        </p>
        <p>
          <strong className="text-foreground">6. Your rights.</strong> Subject to applicable law,
          individuals may have rights to request access, correction, deletion, restriction,
          objection, portability or other remedies. Requests should be directed to the operator’s
          published privacy contact, which must be added before this notice becomes effective.
        </p>
        <p>
          <strong className="text-foreground">7. Your organization’s role.</strong> When an
          organization uploads employee, supplier, client or tender-related personal data, that
          organization may act as the data controller and JASMIQ’s operator may act as a processor,
          depending on the actual purposes and decisions made. The parties’ roles and instructions
          must be documented contractually; this notice does not determine them automatically.
        </p>
      </LegalSection>

      <LegalSection id="disclaimer" title="AI & Procurement Disclaimer">
        <p>
          <strong className="text-foreground">1. Decision-support only.</strong> JASMIQ is a
          productivity and decision-support tool. It is not a law firm, procurement authority,
          regulator, bank, auditor, certification body or government agency. Its outputs are not
          legal, tax, financial, accounting or professional procurement advice.
        </p>
        <p>
          <strong className="text-foreground">2. AI and extraction can be wrong.</strong> Automated
          extraction, classification, similarity scores, summaries, matching, readiness indicators
          and recommendations may be incomplete, inaccurate, outdated or misleading. Scanned files,
          poor-quality documents, amendments, addenda, tables and unusual formats may be missed or
          misread. AI-generated content may contain errors or unsupported statements.
        </p>
        <p>
          <strong className="text-foreground">3. No guarantee of eligibility or award.</strong> A
          match, score, checklist status or readiness percentage is not an official determination
          that a bidder is eligible, compliant, qualified or likely to win. JASMIQ does not
          guarantee tender success, contract award, regulatory acceptance, financing, bank-reference
          issuance or document validity.
        </p>
        <p>
          <strong className="text-foreground">4. Verify against authoritative sources.</strong>{" "}
          Always read the complete original solicitation, addenda and applicable laws; confirm every
          requirement, date, amount, form, signature, certificate and submission instruction with
          the issuing authority or qualified adviser. The procuring entity’s official documents and
          decisions prevail over JASMIQ output.
        </p>
        <p>
          <strong className="text-foreground">5. Human approval is mandatory.</strong> An authorized
          person in your organization must review and approve all evidence, declarations,
          affidavits, bank references, technical and financial proposals and final submissions.
          Never rely on an automated result as a substitute for required professional review, due
          diligence or sign-off.
        </p>
        <p>
          <strong className="text-foreground">6. Third-party information.</strong> Links, public
          notices, external data and third-party services may change or become unavailable. JASMIQ
          does not control third-party content and does not warrant its completeness or accuracy.
        </p>
        <p>
          <strong className="text-foreground">
            7. No absolute availability or security promise.
          </strong>{" "}
          The service may experience maintenance, outages, data-source interruptions or security
          incidents. Maintain your own appropriate copies of critical records and follow your
          organization’s continuity and security procedures.
        </p>
      </LegalSection>

      <div className="mt-8 rounded-2xl border border-border/60 bg-muted/20 p-4 text-xs leading-6 text-muted-foreground">
        <strong className="text-foreground">Publication gate:</strong> Do not mark these drafts
        effective or require user acceptance until the operator identity and contact details,
        data-processing arrangements, retention schedule, subprocessors, cross-border transfer
        position, liability provisions and dispute process have been reviewed and approved by
        qualified Nigerian counsel. A footer link by itself does not create a valid acceptance
        record.
      </div>
    </main>
  );
}
