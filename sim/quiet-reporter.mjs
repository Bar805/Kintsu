export default class { onTestRunEnd(_, errors) { for (const e of errors) console.error(e) } onTestCaseResult(t) { for (const e of t.result().errors || []) console.error(e.message) } }
