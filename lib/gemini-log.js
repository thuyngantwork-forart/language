function isGeminiTimeout(error) {
  const code = error?.cause?.code || error?.code || '';
  return error?.name === 'TimeoutError'
    || error?.name === 'AbortError'
    || code === 'UND_ERR_CONNECT_TIMEOUT';
}

function logGeminiFailure({
  operation,
  model,
  startedAt,
  stage,
  error,
  status,
  providerStatus,
  retried,
}) {
  const code = error?.cause?.code || error?.code || '';
  console.error(JSON.stringify({
    event: 'gemini.request.failed',
    operation,
    model,
    stage,
    durationMs: Math.max(0, Date.now() - startedAt),
    ...(Number.isInteger(status) ? { httpStatus: status } : {}),
    ...(providerStatus ? { providerStatus } : {}),
    ...(retried ? { retried: true } : {}),
    ...(error ? {
      errorName: error.name || 'Error',
      ...(code ? { errorCode: code } : {}),
      ...(error.message ? { errorMessage: error.message } : {}),
    } : {}),
  }));
}

module.exports = { isGeminiTimeout, logGeminiFailure };
