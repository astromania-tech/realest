export function scoreEvalResults(results: boolean[]): {
  passed: number;
  total: number;
  score: number;
} {
  if (results.length === 0) {
    throw new Error("No login-resend eval cases were configured.");
  }

  const passed = results.filter(Boolean).length;
  return {
    passed,
    total: results.length,
    score: passed / results.length,
  };
}
