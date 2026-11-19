import { site } from "../content/site";
import { LegalBackLink, LegalPage, LegalSections } from "../components/legal/LegalPage";

export function TermsPage() {
  return (
    <LegalPage title={site.legal.terms.title}>
      <LegalSections sections={site.legal.terms.sections} />
      <LegalBackLink />
    </LegalPage>
  );
}
