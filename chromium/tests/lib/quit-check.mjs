// A quit after a passing case must exit with code 0, with one exception:
// Chromium's shortcuts database (the address bar's) asserts on any SQLite
// error in builds with debug checks and ignores it in release builds
// (DatabaseErrorCallback's DLOG(FATAL)). When a profile whose window closed
// opens again, its new backend can find the old one's file still locked as the
// browser quits, and the Prototype stops there (link-routing:79 on the Mac and
// Linux; Blanc Beta is an official build without that check). Accept only that
// line, and only as the log's single fatal one.
const LOCKED = /:FATAL:components\/omnibox\/browser\/shortcuts_database\.cc:\d+\] database is locked$/;
export function debugOnlyQuitStop(log) {
 const fatal = String(log).split(/\r?\n/).filter(line => /:FATAL:|Check failed|Received signal (?!6\b)/.test(line));
 return fatal.length === 1 && LOCKED.test(fatal[0].trim()) ? fatal[0].trim() : null;
}
