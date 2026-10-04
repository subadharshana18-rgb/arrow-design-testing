import { LegalDocument } from '../components/LegalDocument';
import { termsOfService } from '../legal/documents';

export default function TermsScreen() {
  return <LegalDocument title="Terms of Service" sections={termsOfService} />;
}
