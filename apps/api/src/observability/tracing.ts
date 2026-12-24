// 分布式追踪。必须是进程里第一个被 import 的模块：它要在 http / pg 加载之前打补丁。
// 默认关闭导出；OTEL_TRACES=console 打到标准输出，设 OTEL_EXPORTER_OTLP_ENDPOINT 则发给采集器。
import { HttpInstrumentation } from '@opentelemetry/instrumentation-http';
import { PgInstrumentation } from '@opentelemetry/instrumentation-pg';
import { NodeSDK } from '@opentelemetry/sdk-node';

const console_ = process.env.OTEL_TRACES === 'console';
const exporting = console_ || !!process.env.OTEL_EXPORTER_OTLP_ENDPOINT;
if (console_) process.env.OTEL_TRACES_EXPORTER = 'console';
process.env.OTEL_METRICS_EXPORTER ??= 'none';
process.env.OTEL_LOGS_EXPORTER ??= 'none';
// 不导出时也要挂一个空处理器，否则不会生成真正的 span，日志里的 traceId 全是 0
const discard = { onStart() {}, onEnd() {}, forceFlush: async () => {}, shutdown: async () => {} };

const sdk = new NodeSDK({
  serviceName: process.env.OTEL_SERVICE_NAME ?? 'mimic-api',
  ...(exporting ? {} : { spanProcessors: [discard] }),
  instrumentations: [
    new HttpInstrumentation({ ignoreIncomingRequestHook: (req) => req.url === '/health' }),
    new PgInstrumentation({ requireParentSpan: true }),
  ],
});
sdk.start();
process.once('beforeExit', () => void sdk.shutdown());
