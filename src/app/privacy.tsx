import { LegalDocument } from '../components/LegalDocument';
import { privacyPolicy } from '../legal/documents';

export default function PrivacyScreen() {
  return <LegalDocument title="Privacy Policy" sections={privacyPolicy} />;
}
