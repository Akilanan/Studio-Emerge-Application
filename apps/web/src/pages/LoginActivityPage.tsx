import { useQuery } from '@tanstack/react-query';
import { AuthApi } from '@/lib/api';
import {
  PageHeader,
  Card,
  CardContent,
  Table,
  Th,
  Td,
  Skeleton,
  EmptyState,
  StatusBadge,
} from '@/components/ui';

function fmt(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function LoginActivityPage() {
  const { data: events, isLoading } = useQuery({
    queryKey: ['login-events'],
    queryFn: () => AuthApi.loginEvents(200),
  });

  return (
    <div className="space-y-5">
      <PageHeader title="Sign-in Activity" subtitle="Who signed in, when, and from where (most recent first)." />
      <Card>
        <CardContent className="pt-5">
          {isLoading ? (
            <div className="space-y-2">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-10 w-full" />)}</div>
          ) : !events || events.length === 0 ? (
            <EmptyState title="No sign-ins recorded yet" hint="Each successful sign-in is recorded here." />
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>When</Th>
                  <Th>Person</Th>
                  <Th>Role</Th>
                  <Th>IP</Th>
                </tr>
              </thead>
              <tbody>
                {events.map((e) => (
                  <tr key={e.id} className="hover:bg-slate-50">
                    <Td className="whitespace-nowrap text-slate-500">{fmt(e.at)}</Td>
                    <Td>
                      <div className="font-medium text-slate-700">{e.displayName ?? <span className="text-slate-300">—</span>}</div>
                      {e.email && <div className="text-xs text-slate-400">{e.email}</div>}
                    </Td>
                    <Td><StatusBadge status={e.role} /></Td>
                    <Td className="text-slate-400">{e.ip ?? '—'}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
