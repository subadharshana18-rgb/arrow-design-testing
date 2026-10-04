import { LegalDocument } from '../components/LegalDocument';
import { deleteAccountPage } from '../legal/documents';

export default function DeleteAccountScreen() {
  return <LegalDocument title="Delete account" sections={deleteAccountPage} />;
}
