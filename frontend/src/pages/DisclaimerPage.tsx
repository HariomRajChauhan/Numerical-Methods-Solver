import { LegalBackLink, LegalPage, LegalSections } from "../components/legal/LegalPage";
import { site } from "../content/site";

export function DisclaimerPage() {
  return (
    <LegalPage title={site.legal.disclaimer.title}>
      <LegalSections sections={site.legal.disclaimer.sections} />
      <LegalBackLink />
    </LegalPage>
  );
}
