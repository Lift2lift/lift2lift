import { JoinScreen } from '@lift2lift/app';
import { useLocalSearchParams } from 'expo-router';

/** Where an invite link or its QR code lands: /join?code=ABCDEFGHJ. Open signed in or out. */
export default function Page() {
  const q = useLocalSearchParams<{ code?: string }>();
  return <JoinScreen key={q.code} code={q.code} />;
}
