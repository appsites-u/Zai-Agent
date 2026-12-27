import { AiError } from '@/lib/ai/errors';
import type { ChatProvider } from '@/lib/ai/provider';
import { CoreError, coreHeaders, credentialFrom, errorContract, inferenceSchema, MAX_BODY_BYTES, permittedModel } from './contracts';
import type { CoreStore, FinishRecord } from './database.server';

export interface CoreDependencies { store: () => CoreStore; provider: () => ChatProvider | null; timeoutMs?: number; idleMs?: number }
function safeError(e: unknown, timedOut = false): CoreError {
  if (timedOut) return new CoreError('timeout');
  if (e instanceof CoreError) return e;
  if (e instanceof AiError && e.code === 'timeout') return new CoreError('timeout');
  if (e instanceof AiError && e.code === 'rate_limited') return new CoreError('rate_limited', 60);
  if (e instanceof AiError && e.code === 'aborted') return new CoreError('aborted');
  return new CoreError('provider_error');
}
function failure(e: CoreError, id: string) {
  const contract = errorContract(e, id); const headers = coreHeaders(id);
  if (e.retryAfter) headers.set('Retry-After', String(e.retryAfter));
  return Response.json(contract.body, { status: contract.status, headers });
}
async function boundedJson(request: Request) {
  if (!request.headers.get('content-type')?.split(';')[0]?.trim().includes('application/json')) throw new CoreError('invalid_input');
  if (Number(request.headers.get('content-length') ?? '0') > MAX_BODY_BYTES) throw new CoreError('invalid_input');
  const reader = request.body?.getReader(); if (!reader) throw new CoreError('invalid_input');
  let size = 0; const chunks: Uint8Array[] = [];
  try { while (true) { const next = await reader.read(); if (next.done) break; size += next.value.byteLength; if (size > MAX_BODY_BYTES) { await reader.cancel(); throw new CoreError('invalid_input'); } chunks.push(next.value); } }
  finally { reader.releaseLock(); }
  const body = new Uint8Array(size); let offset = 0;
  for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.byteLength; }
  try { return JSON.parse(new TextDecoder().decode(body)) as unknown; } catch { throw new CoreError('invalid_input'); }
}
export async function handleCore(request: Request, action: 'health' | 'ready' | 'models' | 'inference', deps: CoreDependencies): Promise<Response> {
  const id = crypto.randomUUID(); const headers = coreHeaders(id);
  if (request.headers.has('origin')) return failure(new CoreError('forbidden'), id);
  if (action === 'health') return Response.json({ status: 'ok', service: 'ZAI CORE', version: 'v1', request_id: id }, { headers });
  try {
    const credential = credentialFrom(request); if (!credential) throw new CoreError('unauthorized');
    const store = deps.store();
    const identity = await store.authenticate(credential, action === 'inference' ? 'inference:write' : 'inference:read');
    if (action === 'models') return Response.json({ request_id: id, models: identity.allowed_models.filter(model => permittedModel(model, identity.allowed_models)) }, { headers });
    const provider = deps.provider(); if (!provider) throw new CoreError('not_configured');
    if (action === 'ready') return Response.json({ request_id: id, status: 'ready', provider_configured: true, database: 'ok' }, { headers });
    const parsed = inferenceSchema.safeParse(await boundedJson(request)); if (!parsed.success) throw new CoreError('invalid_input');
    const input = parsed.data;
    if (!permittedModel(input.model, identity.allowed_models)) throw new CoreError('model_denied');
    await store.begin(credential, id, input.model, input.stream, input.messages.reduce((n,m) => n+m.content.length,0));
    const started = Date.now(); const ctl = new AbortController(); let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; ctl.abort(); }, deps.timeoutMs ?? 60000);
    const onAbort = () => ctl.abort(); request.signal.addEventListener('abort', onAbort);
    if (request.signal.aborted) ctl.abort();
    const cleanup = () => { clearTimeout(timer); request.signal.removeEventListener('abort', onAbort); };
    const finish = async (r: Omit<FinishRecord, 'latencyMs'>) => store.finish(id, { ...r, latencyMs: Date.now()-started });
    const args = { model: input.model, messages: input.messages, temperature: input.temperature, maxTokens: input.max_tokens, timeoutMs: deps.timeoutMs ?? 60000, signal: ctl.signal };
    if (!input.stream) {
      try {
        const result = await provider.complete(args);
        if (timedOut) throw new CoreError('timeout');
        if (ctl.signal.aborted) throw new CoreError('aborted');
        await finish({ status: 'succeeded', errorCode: null, httpStatus: 200, outputChars: result.text.length });
        return Response.json({ request_id: id, model: input.model, output_text: result.text }, { headers });
      } catch (e) {
        const err = safeError(e,timedOut);
        await finish({ status: err.code === 'timeout' ? 'timed_out' : err.code === 'aborted' ? 'aborted' : 'failed', errorCode: err.code, httpStatus: errorContract(err,id).status, outputChars: 0 });
        return failure(err,id);
      } finally { cleanup(); }
    }
    let upstream: ReadableStream<string>;
    try { upstream = await provider.stream(args); }
    catch (e) { cleanup(); const err = safeError(e,timedOut); await finish({status:err.code==='timeout'?'timed_out':'failed',errorCode:err.code,httpStatus:errorContract(err,id).status,outputChars:0}); return failure(err,id); }
    const reader = upstream.getReader(); const encoder = new TextEncoder(); let outputChars = 0; let finalized = false;
    const finalize = async (r: Omit<FinishRecord,'latencyMs'>) => { if (finalized) return; finalized=true; cleanup(); await finish(r); };
    const frame = (event: string, body: object) => encoder.encode(`event: ${event}\ndata: ${JSON.stringify({ request_id:id,...body })}\n\n`);
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        controller.enqueue(frame('response.created',{model:input.model}));
        try {
          while (true) {
            let idleTimer: ReturnType<typeof setTimeout> | undefined;
            let abortRead: (()=>void) | undefined;
            const next = await Promise.race([
              reader.read(),
              new Promise<never>((_,reject) => { idleTimer=setTimeout(()=>{timedOut=true;ctl.abort();reject(new CoreError('timeout'));},deps.idleMs??15000); abortRead=()=>reject(new CoreError(timedOut?'timeout':'aborted'));ctl.signal.addEventListener('abort',abortRead,{once:true}); if(ctl.signal.aborted) abortRead(); }),
            ]).finally(()=>{clearTimeout(idleTimer);if(abortRead)ctl.signal.removeEventListener('abort',abortRead);});
            if (next.done) break;
            outputChars += next.value.length;
            if(outputChars>200000) throw new CoreError('provider_error');
            controller.enqueue(frame('response.output_text.delta',{delta:next.value}));
          }
          if (!outputChars) throw new CoreError('provider_error');
          await finalize({status:'succeeded',errorCode:null,httpStatus:200,outputChars});
          controller.enqueue(frame('response.completed',{model:input.model,output_chars:outputChars})); controller.close();
        } catch(e) {
          const err=safeError(e,timedOut);ctl.abort();await reader.cancel().catch(()=>{});
          try { await finalize({status:err.code==='timeout'?'timed_out':err.code==='aborted'?'aborted':'failed',errorCode:err.code,httpStatus:errorContract(err,id).status,outputChars}); }
          catch { /* Logging errors are signaled without exposing internals. */ }
          if(!request.signal.aborted) { try {controller.enqueue(frame('response.failed',{error:errorContract(err,id).body.error}));controller.close();} catch { /* Client closed the stream. */ } }
        } finally { cleanup(); reader.releaseLock(); }
      },
      async cancel() { ctl.abort(); await reader.cancel().catch(()=>{}); await finalize({status:'aborted',errorCode:'aborted',httpStatus:499,outputChars}); },
    });
    headers.set('Content-Type','text/event-stream; charset=utf-8');
    return new Response(stream,{headers});
  } catch(e) { return failure(safeError(e),id); }
}
