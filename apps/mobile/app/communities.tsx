import { CommunitiesScreen } from '@lift2lift/app';
import { useLocalSearchParams } from 'expo-router';

export default function Page() {
  const q = useLocalSearchParams<{ code?: string }>();
  return <CommunitiesScreen key={q.code} code={q.code} />;
}
