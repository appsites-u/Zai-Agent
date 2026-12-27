import { createFileRoute } from '@tanstack/react-router';
import { coreEndpoint } from '@/lib/zai-core/runtime.server';
export const Route = createFileRoute('/api/public/v1/health')({
  server: { handlers: { GET: ({ request }) => coreEndpoint(request, 'health') } },
});
